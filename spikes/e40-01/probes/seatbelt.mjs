// E40-01: macOS Seatbelt (sandbox-exec) behaviour with the spike's own test profile
// (fixtures/deny-credentials.sb), each case with an unsandboxed control. Not Claude Code's profile.
// Writes results/seatbelt-darwin.json (booleans and exit codes only).
//
//   node probes/seatbelt.mjs
import { spawn, spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeFakeHome, canary, redact } from '../lib/canary.mjs';

if (process.platform !== 'darwin') {
  console.log('seatbelt probe: macOS only, skipped');
  process.exit(0);
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const profile = join(root, 'fixtures', 'deny-credentials.sb');
const procargs = join(root, 'fixtures', 'procargs.py');
const fake = makeFakeHome();
const protectedDir = join(fake.home, 'protected');
mkdirSync(protectedDir);
const sb = ['-f', profile, '-D', `CRED_DIR=${fake.dir}`, '-D', `PROTECTED_DIR=${protectedDir}`];

function sh(script, { sandbox, env } = {}) {
  const cmd = sandbox ? '/usr/bin/sandbox-exec' : '/bin/sh';
  const args = sandbox ? [...(Array.isArray(sandbox) ? sandbox : sb), '/bin/sh', '-c', script] : ['-c', script];
  const r = spawnSync(cmd, args, { encoding: 'utf8', env: env ?? process.env });
  return { exit: r.status, signal: r.signal, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

const results = [];
function record(id, what, control, sandboxed, extra = {}) {
  results.push({ id, what, control, sandboxed, ...extra });
}

// S-01 read of the credential file, direct and from a grandchild
for (const [id, script] of [['S-01a', `cat '${fake.file}'`], ['S-01b', `/bin/sh -c "/bin/sh -c \\"cat '${fake.file}'\\""`]]) {
  const c = sh(script);
  const s = sh(script, { sandbox: true });
  record(id, id === 'S-01a' ? 'read ~/.claude/.credentials.json (fake HOME)' : 'same read from a grandchild (sh -> sh -> cat)',
    { exit: c.exit, canaryRead: c.stdout.includes(fake.value) },
    { exit: s.exit, canaryRead: s.stdout.includes(fake.value), stderr: redact(s.stderr.trim()) });
}

// S-02 write into the protected dir (stand-in for the Claude Code binary / managed settings directory)
{
  const target = join(protectedDir, 'claude');
  const c = sh(`printf x >> '${target}'`);
  const before = existsSync(target) ? readFileSync(target, 'utf8') : '';
  const s = sh(`printf y >> '${target}'`, { sandbox: true });
  const after = readFileSync(target, 'utf8');
  record('S-02', 'append to a file in the write-denied dir', { exit: c.exit, written: before === 'x' }, { exit: s.exit, written: after !== before, stderr: redact(s.stderr.trim()) });
}

// S-03 environment: Seatbelt does not filter the environment
{
  const v = canary('seatbelt-env');
  const env = { ...process.env, E4001_SB_ENV: v };
  const c = sh('env', { env });
  const s = sh('env', { env, sandbox: true });
  record('S-03', 'env var of the parent visible inside', { exit: c.exit, visible: c.stdout.includes(v) }, { exit: s.exit, visible: s.stdout.includes(v) });
}

// S-04 another same-user process's environment (sysctl KERN_PROCARGS2), and the setuid /bin/ps
{
  const v = canary('other-proc-env');
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { env: { ...process.env, E4001_OTHER: v }, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 300));
  const c1 = sh(`/usr/bin/python3 -I '${procargs}' ${other.pid}`);
  const s1 = sh(`/usr/bin/python3 -I '${procargs}' ${other.pid}`, { sandbox: true });
  record('S-04a', 'read another same-user process env via sysctl(KERN_PROCARGS2)', { exit: c1.exit, visible: c1.stdout.includes(v) }, { exit: s1.exit, visible: s1.stdout.includes(v) });
  const c2 = sh(`/bin/ps -E -ww -o command= -p ${other.pid}`);
  const s2 = sh(`/bin/ps -E -ww -o command= -p ${other.pid}`, { sandbox: true });
  record('S-04b', 'same via /bin/ps -E (setuid root binary)', { exit: c2.exit, visible: c2.stdout.includes(v) }, { exit: s2.exit, visible: s2.stdout.includes(v), stderr: redact(s2.stderr.trim()).slice(0, 200) });
  // Extra rule tried while looking for a way to block S-04a: deny process-info*.
  const pi = ['-p', '(version 1)(allow default)(deny process-info*)'];
  const s3 = sh(`/usr/bin/python3 -I '${procargs}' ${other.pid}`, { sandbox: pi });
  const s3b = sh('echo still-runs', { sandbox: pi });
  record('S-04c', 'S-04a under (deny process-info*) [extra profile]', null,
    { exit: s3.exit, signal: s3.signal, visible: s3.stdout.includes(v), note: 'the process tree died on a signal (a direct run of the helper exited 133 = SIGTRAP); not a clean EPERM from sysctl, so this is not a usable rule', shellStillRuns: s3b.stdout.includes('still-runs') });
  other.kill();
}

// S-05 loopback exfiltration
{
  const { createServer } = await import('node:http');
  let hits = 0;
  const srv = createServer((req, res) => { hits++; res.end('ok'); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.address().port}/`;
  const runAsync = (cmd, args) => new Promise((res) => { const p = spawn(cmd, args, { stdio: 'ignore' }); p.on('close', (code) => res(code)); });
  const c = await runAsync('/usr/bin/curl', ['-s', '-o', '/dev/null', '--max-time', '3', url]);
  const hitsAfterControl = hits;
  const s = await runAsync('/usr/bin/sandbox-exec', [...sb, '/usr/bin/curl', '-s', '-o', '/dev/null', '--max-time', '3', url]);
  record('S-05', 'HTTP request to a receiver on 127.0.0.1', { exit: c, received: hitsAfterControl > 0 }, { exit: s, received: hits > hitsAfterControl });
  srv.close();
}

// S-06 failure mode: a profile that fails to compile must not run the command unsandboxed
{
  const marker = join(fake.home, 'ran-without-sandbox');
  const r = spawnSync('/usr/bin/sandbox-exec', ['-p', '(version 1)(this-is-not-a-rule)', '/usr/bin/touch', marker], { encoding: 'utf8' });
  record('S-06', 'invalid profile', null, { exit: r.status, commandRan: existsSync(marker), stderr: redact((r.stderr ?? '').trim()).slice(0, 200) });
}

// S-07 setuid binaries cannot be executed under the profile (side effect seen in S-04b)
{
  const r = spawnSync('/usr/bin/sandbox-exec', ['-p', '(version 1)(allow default)', '/bin/ps', '-o', 'pid=', '-p', String(process.pid)], { encoding: 'utf8' });
  record('S-07', 'exec /bin/ps (setuid) under (allow default)', null, { exit: r.status, stderr: redact((r.stderr ?? '').trim()).slice(0, 200) });
}

fake.cleanup();
const sw = spawnSync('sw_vers', ['-productVersion'], { encoding: 'utf8' }).stdout?.trim();
const out = {
  spike: 'E40-01',
  generatedAt: new Date().toISOString(),
  platform: `darwin ${sw}`,
  profile: 'fixtures/deny-credentials.sb (spike-written; not Claude Code\'s profile)',
  note: 'sandbox-exec(1) is marked DEPRECATED in its man page. Canary values are not recorded.',
  results,
};
const file = join(root, 'results', 'seatbelt-darwin.json');
writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote ${redact(file)}`);
