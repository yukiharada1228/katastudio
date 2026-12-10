// E39-06: what the pinned `@astryxdesign/cli` writes. Each case runs in a throwaway project under work/
// (node_modules is a symlink to this spike's) with HOME pointed at an empty folder, and the network blocked
// by net-guard.mjs. Writes results/cli.json. Paths in the results are relative to the case folder.
// Every case runs under three environments, because the CLI reads `CI` and `NO_UPDATE_NOTIFIER`
// (foundation/release/update-notice-env.mjs): CI=1, neither set (a normal local run), NO_UPDATE_NOTIFIER=1.
// The guard is loaded through NODE_OPTIONS so that child Node processes the CLI starts (its detached
// workers) are guarded and logged too.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync, lstatSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname);
const CLI = join(ROOT, 'node_modules/@astryxdesign/cli/clients/cli/bin/astryx.mjs');
const WORK_ROOT = join(ROOT, 'work', 'cli');
rmSync(WORK_ROOT, { recursive: true, force: true });
let WORK = WORK_ROOT;
let MODE_ENV = {};
export const MODES = { ci: { CI: '1' }, unset: {}, noUpdateNotifier: { NO_UPDATE_NOTIFIER: '1' } };

const CLAUDE_MD = '# Project instructions\n\nThis file is managed by the Studio (E39-06 fixture).\n';

function snapshot(dir) {
  const out = {};
  const walk = (d) => {
    if (!existsSync(d)) return;
    for (const e of readdirSync(d)) {
      const p = join(d, e);
      if (e === 'node_modules') continue;
      const st = lstatSync(p);
      if (st.isSymbolicLink()) out[relative(dir, p)] = 'symlink';
      else if (st.isDirectory()) walk(p);
      else out[relative(dir, p)] = createHash('sha256').update(readFileSync(p)).digest('hex').slice(0, 16);
    }
  };
  walk(dir);
  return out;
}
const diff = (a, b) => ({
  added: Object.keys(b).filter((k) => !(k in a)),
  changed: Object.keys(b).filter((k) => k in a && a[k] !== b[k]),
  removed: Object.keys(a).filter((k) => !(k in b)),
});

function project(name, files = {}) {
  const dir = join(WORK, name);
  const home = join(WORK, `${name}-home`);
  mkdirSync(dir, { recursive: true });
  mkdirSync(home, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: `e39-06-${name}`, private: true, type: 'module', dependencies: { '@astryxdesign/core': '0.7.20', '@astryxdesign/theme-neutral': '0.7.20' }, devDependencies: { '@astryxdesign/cli': '0.7.20' } }, null, 1));
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  for (const [f, c] of Object.entries(files)) {
    mkdirSync(join(dir, f, '..'), { recursive: true });
    writeFileSync(join(dir, f), c);
  }
  return { dir, home };
}

function run({ dir, home }, args) {
  const netLog = join(WORK, `net-${Math.random().toString(36).slice(2)}.jsonl`);
  const r = spawnSync(process.execPath, [CLI, ...args], {
    cwd: dir,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, NODE_OPTIONS: `--import=${join(ROOT, 'net-guard.mjs')}`, NET_GUARD_LOG: netLog, ...MODE_ENV },
    timeout: 120000,
  });
  const net = existsSync(netLog) ? readFileSync(netLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  const scrub = (s) => s.split(dir).join('<proj>').split(home).join('<home>').split(ROOT).join('<spike>');
  return { args, exit: r.status, stdoutHead: scrub(r.stdout).split('\n').slice(0, 8), stderrHead: scrub(r.stderr).split('\n').filter(Boolean).slice(0, 5), stdout: scrub(r.stdout), network: net };
}

function caseRun(name, files, steps) {
  const p = project(name, files);
  const res = { name, steps: [] };
  for (const args of steps) {
    const before = { proj: snapshot(p.dir), home: snapshot(p.home) };
    const r = run(p, args);
    const after = { proj: snapshot(p.dir), home: snapshot(p.home) };
    delete r.stdout;
    res.steps.push({ ...r, project: diff(before.proj, after.proj), home: diff(before.home, after.home) });
  }
  const claude = join(p.dir, 'CLAUDE.md');
  res.claudeMdAfter = existsSync(claude) ? readFileSync(claude, 'utf8').split('\n').slice(0, 6) : null;
  res.claudeMdRestored = existsSync(claude) ? readFileSync(claude, 'utf8') === CLAUDE_MD : null;
  return res;
}

const result = { cliVersion: JSON.parse(readFileSync(join(ROOT, 'node_modules/@astryxdesign/cli/package.json'), 'utf8')).version, modes: {} };
for (const [mode, env] of Object.entries(MODES)) {
WORK = join(WORK_ROOT, mode);
mkdirSync(WORK, { recursive: true });
MODE_ENV = env;
const out = { env, cases: [] };
result.modes[mode] = out;

// Component list command (read only).
{
  const p = project('list');
  const r = run(p, ['component', '--json']);
  let count = null;
  try { const j = JSON.parse(r.stdout); count = Array.isArray(j.data) ? j.data.length : (j.data?.components?.length ?? null); } catch { /* text */ }
  const r2 = run(p, ['component']);
  const homeFiles = snapshot(p.home);
  const state = Object.keys(homeFiles).find((f) => f.endsWith('state.json'));
  const stateText = state ? readFileSync(join(p.home, state), 'utf8') : null;
  out.cases.push({ name: 'component-list', exitJson: r.exit, componentCountJson: count, exitText: r2.exit, textHead: r2.stdoutHead, stderrHead: r2.stderrHead, network: [...r.network, ...r2.network], projectAfter: Object.keys(snapshot(p.dir)), homeAfter: Object.keys(homeFiles), stateJson: stateText && JSON.parse(stateText.split(p.dir).join('<proj>')), stateHasProjectPath: stateText ? stateText.includes(p.dir) : false });
}

// init, default options, with a Studio-managed CLAUDE.md; then --remove.
out.cases.push(caseRun('init-default', { 'CLAUDE.md': CLAUDE_MD }, [['init'], ['init', '--remove']]));
// init default when GEMINI.md and AGENTS.md exist too.
out.cases.push(caseRun('init-default-all-files', { 'CLAUDE.md': CLAUDE_MD, 'AGENTS.md': '# Agents\n', 'GEMINI.md': '# Gemini\n' }, [['init'], ['init', '--remove']]));
// init into a folder only, saved nowhere.
out.cases.push(caseRun('init-to-folder-once', { 'CLAUDE.md': CLAUDE_MD }, [['init', '--to', './astryx-guide', '--once']]));
// init with --agent-docs-path to a non-managed file.
out.cases.push(caseRun('init-agent-docs-path', { 'CLAUDE.md': CLAUDE_MD }, [['init', '--agent-docs-path', 'docs/astryx-agent.md']]));
// init --to skills (project skill folders).
out.cases.push(caseRun('init-to-skills', { 'CLAUDE.md': CLAUDE_MD }, [['init', '--to', 'skills']]));

// template: stdout form and path form; does the copyright header survive?
{
  const p = project('template');
  const ids = ['login', 'blank', 'contact-form', 'dashboard'];
  const res = { name: 'template', templates: [] };
  for (const id of ids) {
    const printed = run(p, ['template', id]);
    const before = snapshot(p.dir);
    const target = `src/pages/${id}`;
    const written = run(p, ['template', id, target]);
    const added = diff(before, snapshot(p.dir)).added;
    const files = added.map((f) => {
      const text = readFileSync(join(p.dir, f), 'utf8');
      const lines = text.split('\n');
      return {
        file: f,
        firstLine: lines[0],
        headerLine: lines.findIndex((l) => l.includes('Copyright (c) Meta Platforms, Inc. and affiliates.')) + 1 || null,
        stylexCreate: /stylex\.create/.test(text),
      };
    });
    res.templates.push({
      id,
      printed: {
        exit: printed.exit,
        headerLines: (printed.stdout.match(/Copyright \(c\) Meta Platforms, Inc\. and affiliates\./g) ?? []).length,
        stylexCreate: /stylex\.create/.test(printed.stdout),
        head: printed.stdoutHead.slice(0, 4),
        network: printed.network,
      },
      written: { exit: written.exit, stderr: written.stderrHead, files, network: written.network },
    });
  }
  // Writing outside the project is refused?
  res.outside = run(p, ['template', 'login', '../escape']);
  delete res.outside.stdout;
  res.homeAfter = Object.keys(snapshot(p.home));
  out.cases.push(res);
}
}

writeFileSync(join(ROOT, 'results', 'cli.json'), JSON.stringify(result, null, 1) + '\n');
console.log('done');
