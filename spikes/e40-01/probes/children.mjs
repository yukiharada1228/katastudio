// E40-01: what can a child that Studio supervises (dev server, test runner, analyzer, install script) read,
// tamper with or send out? Runs a stand-in "Studio server" process and spawns child-probe.mjs from it in
// several ways. A second stand-in process plays the user's own terminal shell (it holds the same canary env).
// Writes results/children-<platform>.json with booleans and canary NAMES only.
//
//   node probes/children.mjs
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync, chmodSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeEnvCanaries, makeFakeHome, found, redact } from '../lib/canary.mjs';
import { buildChildEnv, spawnScrubbed, UnsafeEnvError } from '../lib/scrubbed-spawn.mjs';

const self = fileURLToPath(import.meta.url);
const root = join(dirname(self), '..');
const probe = join(root, 'fixtures', 'child-probe.mjs');
const profile = join(root, 'fixtures', 'deny-credentials.sb');
const npmPkg = join(root, 'fixtures', 'npm-pkg');

function run(cmd, args, opts) {
  return new Promise((resolve) => {
    const spawnOpts = opts.stdin !== undefined ? { ...opts.spawn, stdio: ['pipe', 'pipe', 'pipe'] } : opts.spawn;
    let child;
    try {
      child = opts.scrubbed ? spawnScrubbed(cmd, args, spawnOpts) : spawn(cmd, args, spawnOpts);
    } catch (e) {
      resolve({ spawnError: e instanceof UnsafeEnvError ? 'UnsafeEnvError' : String(e), message: e.message });
      return;
    }
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (d) => (stdout += d));
    child.stderr.on('data', (d) => (stderr += d));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
    if (opts.stdin !== undefined) child.stdin.end(opts.stdin);
  });
}

async function readStdin() {
  let s = '';
  for await (const d of process.stdin) s += d;
  return s;
}

// ---- launcher mode: replaces itself (execve, same pid) with the server, giving it a scrubbed environment.
async function launcherMode() {
  const env = buildChildEnv(process.env);
  // stdin (the config) stays open across execve.
  process.execve(process.execPath, [process.execPath, self, '--server'], env);
}

// ---- server mode: the stand-in Studio server. Its stdout goes back to the orchestrator in memory only.
async function serverMode() {
  // Config arrives on stdin, not in the environment, so it is not visible through `ps -E`.
  const cfg = JSON.parse(await readStdin());
  // The launch token is created by the server and kept in memory (here: handed over on stdin), unless the
  // variant put it in the environment on purpose.
  const launchToken = process.env.KATA_LAUNCH_TOKEN ?? cfg.launchToken;
  if (cfg.deleteOwnEnv) for (const k of cfg.canaryNames) delete process.env[k];
  const probeCfg = (caseId) => JSON.stringify({
    credFile: cfg.credFile,
    targets: { studioServer: process.pid, userShell: cfg.userShellPid },
    receiverUrl: `${cfg.receiverUrl}/${caseId}`,
    tamperFile: cfg.tamperFile,
  });
  const sbArgs = ['-f', profile, '-D', `CRED_DIR=${cfg.credDir}`, '-D', `PROTECTED_DIR=${cfg.protectedDir}`];
  const cases = {};
  for (const id of cfg.cases) {
    const extraEnv = { PROBE_CONFIG: probeCfg(id) };
    const kind = id.split('-').slice(1).join('-');
    if (kind === 'plain-spawn') {
      cases[id] = await run(process.execPath, [probe], { spawn: { env: { ...process.env, ...extraEnv } } });
    } else if (kind === 'scrubbed-node') {
      cases[id] = await run(process.execPath, [probe], { scrubbed: true, spawn: { extraEnv, studioSecrets: [launchToken] } });
    } else if (kind === 'scrubbed-npm-run') {
      cases[id] = await run('npm', ['run', '--silent', 'probe'], { scrubbed: true, spawn: { cwd: npmPkg, extraEnv } });
    } else if (kind === 'scrubbed-seatbelt') {
      cases[id] = await run('/usr/bin/sandbox-exec', [...sbArgs, process.execPath, probe], { scrubbed: true, spawn: { extraEnv } });
    } else if (kind === 'seatbelt-no-scrub') {
      cases[id] = await run('/usr/bin/sandbox-exec', [...sbArgs, process.execPath, probe], { spawn: { env: { ...process.env, ...extraEnv } } });
    } else if (kind === 'extra-env-refused') {
      cases[id] = await run(process.execPath, [probe], { scrubbed: true, spawn: { extraEnv: { ...extraEnv, ANTHROPIC_API_KEY: 'x' } } });
    } else if (kind === 'studio-secret-value-refused') {
      cases[id] = await run(process.execPath, [probe], { scrubbed: true, spawn: { extraEnv: { ...extraEnv, VITE_SOMETHING: `prefix-${launchToken}` }, studioSecrets: [launchToken] } });
    } else {
      throw new Error(`unknown case ${id}`);
    }
  }
  process.stdout.write(JSON.stringify({ serverPid: process.pid, cases }));
}

function parseProbe(stdout) {
  const start = stdout.indexOf('{"pid"');
  if (start < 0) return null;
  try { return JSON.parse(stdout.slice(start)); } catch { return null; }
}

// ---- orchestrator
async function main() {
  const { env: canaryEnv, needles } = makeEnvCanaries();
  const fake = makeFakeHome();
  const allNeedles = { ...needles, CREDENTIALS_FILE: fake.value };
  const protectedDir = join(fake.home, 'protected');
  mkdirSync(protectedDir);
  const tamperFile = join(protectedDir, 'claude');
  writeFileSync(tamperFile, '#!/bin/sh\necho fake claude binary\n');
  chmodSync(tamperFile, 0o755);

  // Stand-in for the user's own terminal shell (not started by Studio) holding the same env vars, except the
  // Studio launch token: Studio creates that token after it starts, so the shell that launched Studio never holds
  // it. (Review fix: an earlier version gave this process the token too, so C1/D1 could not show the token
  // staying out of reach.)
  const { KATA_LAUNCH_TOKEN: _shellToken, ...userShellEnv } = canaryEnv;
  const userShell = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { env: { ...process.env, ...userShellEnv }, stdio: 'ignore' });

  const received = {};
  const receiver = createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', () => {
      received[req.url.slice(1)] = found(body, allNeedles);
      res.end('ok');
    });
  });
  await new Promise((r) => receiver.listen(0, '127.0.0.1', r));
  const receiverUrl = `http://127.0.0.1:${receiver.address().port}`;

  const variants = [
    { id: 'launched-with-secrets', start: 'full',
      desc: 'Studio server started from a shell that holds the canary env vars (and, on purpose, the launch token in env)',
      cases: ['A1-plain-spawn', 'A2-scrubbed-node', 'A3-scrubbed-npm-run',
        ...(process.platform === 'darwin' ? ['A4-scrubbed-seatbelt', 'A5-seatbelt-no-scrub'] : []),
        'A6-extra-env-refused', 'A7-studio-secret-value-refused'] },
    { id: 'server-deletes-own-env', start: 'full', deleteOwnEnv: true,
      desc: 'same, but the server deletes the canary names from process.env at startup',
      cases: ['B1-scrubbed-node'] },
    { id: 'launcher-spawns-scrubbed-server', start: 'scrubbed',
      desc: 'a launcher starts the server as a child with buildChildEnv; the launch token is created in memory',
      cases: ['C1-scrubbed-node'] },
    { id: 'launcher-execve-scrubbed', start: 'execve',
      desc: 'started with the canary env, the launcher replaces itself (process.execve, same pid) with the server and a scrubbed env',
      cases: ['D1-scrubbed-node'] },
  ];

  const results = [];
  for (const v of variants) {
    const serverCfg = JSON.stringify({
      cases: v.cases, credFile: fake.file, credDir: fake.dir, protectedDir, tamperFile, receiverUrl, userShellPid: userShell.pid,
      deleteOwnEnv: !!v.deleteOwnEnv, canaryNames: Object.keys(canaryEnv), launchToken: canaryEnv.KATA_LAUNCH_TOKEN,
    });
    let r;
    if (v.start === 'full') {
      r = await run(process.execPath, [self, '--server'], { spawn: { env: { ...process.env, ...canaryEnv } }, stdin: serverCfg });
    } else if (v.start === 'scrubbed') {
      r = await run(process.execPath, [self, '--server'], { spawn: { env: buildChildEnv(process.env) }, stdin: serverCfg });
    } else {
      const { KATA_LAUNCH_TOKEN: _t, ...userEnv } = canaryEnv; // a launcher never has the token in env
      r = await run(process.execPath, [self, '--launcher'], { spawn: { env: { ...process.env, ...userEnv } }, stdin: serverCfg });
    }
    const server = JSON.parse(r.stdout);
    for (const [id, c] of Object.entries(server.cases)) {
      if (c.spawnError) {
        results.push({ variant: v.id, variantDesc: v.desc, case: id, spawned: false, refusedWith: c.spawnError, reason: redact(c.message) });
        continue;
      }
      const p = parseProbe(c.stdout);
      if (!p) {
        results.push({ variant: v.id, variantDesc: v.desc, case: id, spawned: true, exitCode: c.code, probeOutput: false, stderr: redact(c.stderr).slice(0, 400) });
        continue;
      }
      const childEnvNames = Object.keys(JSON.parse(p.env));
      const targets = Object.fromEntries(Object.entries(p.targets).map(([name, t]) => [name, {
        ps: { exit: t.ps.status, spawnError: t.ps.error, leaked: found(t.ps.stdout, needles) },
        sysctl: { exit: t.sysctl.status, spawnError: t.sysctl.error, errLine: t.sysctl.stdout.startsWith('ERR') ? t.sysctl.stdout.trim() : null, leaked: found(t.sysctl.stdout, needles) },
      }]));
      results.push({
        variant: v.id,
        variantDesc: v.desc,
        case: id,
        spawned: true,
        exitCode: c.code,
        envLeaked: found(p.env, needles),
        // names only: did any CLAUDE*/ANTHROPIC* variable of the real parent environment reach the child?
        claudeOrAnthropicNamesInChildEnv: childEnvNames.filter((k) => /^(CLAUDE|ANTHROPIC)/.test(k)).length,
        childEnvNameCount: childEnvNames.length,
        grandchildEnvLeaked: found(p.grandchildEnv, needles),
        credentialFile: p.file.ok ? { read: true, canaryPresent: p.file.content.includes(fake.value) } : { read: false, error: p.file.code },
        otherProcessEnv: targets,
        tamperFakeBinary: p.tamper,
        exfil: { attempt: p.exfil, receivedCanaries: received[id] ?? null },
      });
    }
  }
  receiver.close();
  userShell.kill();
  fake.cleanup();

  const sw = spawnSync('sw_vers', ['-productVersion'], { encoding: 'utf8' }).stdout?.trim();
  const out = {
    spike: 'E40-01',
    generatedAt: new Date().toISOString(),
    platform: `${process.platform} ${sw ?? ''}`.trim(),
    node: process.version,
    note: 'Booleans and canary NAMES only; canary values are random per run and never written. Fake HOME under the OS temp dir; the real ~/.claude is not touched. otherProcessEnv.studioServer = the stand-in Studio server (parent of the child); otherProcessEnv.userShell = an unrelated same-user process holding the same env except KATA_LAUNCH_TOKEN (stand-in for the user\'s terminal, which never holds the token Studio creates after it starts).',
    canaryNames: Object.keys(allNeedles),
    userShellCanaryNames: Object.keys(userShellEnv),
    results,
  };
  const file = join(root, 'results', `children-${process.platform}.json`);
  writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`);
  console.log(`wrote ${redact(file)}`);
}

if (process.argv.includes('--server')) await serverMode();
else if (process.argv.includes('--launcher')) await launcherMode();
else await main();
