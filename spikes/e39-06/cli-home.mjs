// E39-06: what `@astryxdesign/cli` 0.7.20 writes outside the project (the per-user state file) and when it
// starts its detached background workers (update check, Core download), under CI=1, neither variable set,
// and NO_UPDATE_NOTIFIER=1. The "a day after the first run" case is made by writing `firstRunAt` two days in
// the past into the state file before the run. Two installs are measured:
//   local:  the project's own copy (node_modules/@astryxdesign/cli), the way an npm script runs it.
//   global: a copy installed with `npm install -g --prefix work/cli-home/prefix` (no project package.json
//           above it), the way a person who installed the CLI for the computer runs it. Run twice: inside the
//           project (it hands the command to the project's copy, after its own background steps) and in an
//           empty folder under the OS temp folder (outside every project; this spike folder is a project
//           too, since the CLI searches upward for one).
// The network guard is loaded through NODE_OPTIONS, so the detached workers (child Node processes) are guarded
// and logged too. Writes results/cli-home.json. Paths are replaced by <proj>, <home>, <prefix>, <spike>.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { mkdtempSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';

const ROOT = resolve(import.meta.dirname);
const WORK = join(ROOT, 'work', 'cli-home');
const PREFIX = join(WORK, 'prefix');
const VERSION = '0.7.20';
rmSync(WORK, { recursive: true, force: true });
mkdirSync(WORK, { recursive: true });

const MODES = { ci: { CI: '1' }, unset: {}, noUpdateNotifier: { NO_UPDATE_NOTIFIER: '1' } };
const sleepMs = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const files = (dir) => {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
};

// The global copy (fetched from the npm registry by npm itself, outside the guard; install scripts off).
const install = spawnSync('npm', ['install', '-g', '--prefix', PREFIX, '--ignore-scripts', '--no-audit', '--no-fund', `@astryxdesign/cli@${VERSION}`], { encoding: 'utf8' });
const GLOBAL_CLI = join(PREFIX, 'lib/node_modules/@astryxdesign/cli/clients/cli/bin/astryx.mjs');
const LOCAL_CLI = join(ROOT, 'node_modules/@astryxdesign/cli/clients/cli/bin/astryx.mjs');

function project(name) {
  const dir = join(WORK, name);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: `e39-06-${name}`, private: true, type: 'module', dependencies: { '@astryxdesign/core': VERSION, '@astryxdesign/theme-neutral': VERSION }, devDependencies: { '@astryxdesign/cli': VERSION } }, null, 1));
  symlinkSync(join(ROOT, 'node_modules'), join(dir, 'node_modules'));
  return dir;
}

function run(cli, cwd, home, env) {
  const netLog = join(WORK, `net-${Math.random().toString(36).slice(2)}.jsonl`);
  const r = spawnSync(process.execPath, [cli, 'component'], {
    cwd,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home, NODE_OPTIONS: `--import=${join(ROOT, 'net-guard.mjs')}`, NET_GUARD_LOG: netLog, ...env },
    timeout: 120000,
  });
  sleepMs(6000); // let detached workers run and log their network attempts
  const net = existsSync(netLog) ? readFileSync(netLog, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];
  return { exit: r.status, stderrHead: r.stderr.split('\n').filter(Boolean).slice(0, 2), network: net };
}

function scrub(text, map) {
  for (const [from, to] of map) text = text.split(from).join(to);
  return text;
}

const out = { cliVersion: VERSION, globalInstall: { exit: install.status }, cases: [] };
const OUTSIDE = realpathSync(mkdtempSync(join(tmpdir(), 'e39-06-outside-')));
for (const [copy, cli] of [['local', LOCAL_CLI], ['global-in-project', GLOBAL_CLI], ['global-outside', GLOBAL_CLI]]) {
  for (const [mode, env] of Object.entries(MODES)) {
    const name = `${copy}-${mode}`;
    const proj = project(`${name}-proj`);
    const cwd = copy === 'global-outside' ? join(OUTSIDE, mode) : proj;
    mkdirSync(cwd, { recursive: true });
    const home = join(WORK, `${name}-home`);
    mkdirSync(home, { recursive: true });
    const map = [[proj, '<proj>'], [cwd, '<cwd>'], [home, '<home>'], [PREFIX, '<prefix>'], [ROOT, '<spike>']];
    const stateFile = join(home, 'Library/Application Support/astryx/state.json');
    const readState = () => (existsSync(stateFile) ? readFileSync(stateFile, 'utf8') : null);
    const homeFiles = () => files(home).map((f) => relative(home, f));

    const first = run(cli, cwd, home, env);
    const firstState = readState();
    const firstHome = homeFiles();
    // A day later: move firstRunAt two days back (creating the state file when the first run wrote none).
    const seeded = { ...(firstState ? JSON.parse(firstState) : {}), firstRunAt: Date.now() - 2 * 24 * 3600 * 1000 };
    mkdirSync(join(stateFile, '..'), { recursive: true });
    writeFileSync(stateFile, JSON.stringify(seeded));
    const later = run(cli, cwd, home, env);
    const laterState = readState();
    out.cases.push({
      name,
      copy,
      env,
      first: { ...first, homeFiles: firstHome, state: firstState && JSON.parse(scrub(firstState, map)), stateHasAbsolutePath: firstState ? firstState.includes(cwd) || firstState.includes(proj) : false },
      dayLater: { ...later, homeFiles: homeFiles(), state: laterState && JSON.parse(scrub(laterState, map)), checkStarted: laterState ? 'checkedAt' in JSON.parse(laterState) : false },
    });
  }
}
rmSync(OUTSIDE, { recursive: true, force: true });
writeFileSync(join(ROOT, 'results', 'cli-home.json'), scrub(JSON.stringify(out, null, 1), [[PREFIX, '<prefix>'], [ROOT, '<spike>'], [OUTSIDE, '<tmp>']]) + '\n');
console.log('done');
