// E40-01 test plan "normal": do ordinary development commands keep working when sandboxed commands lose read
// and write access to the home directory except the project (the shape of Claude Code's
// `permissions.blockReadsOutsideWorkingDirectories` + sandbox write rules)? Measured with the spike's own
// Seatbelt profile (fixtures/home-block.sb) on a fake HOME, each case with an unsandboxed control.
// This is NOT Claude Code's profile: it shows what the OS mechanism does to git/npm/node when home config is
// unreadable. Whether Claude Code itself keeps these commands working is M-1 (owner, authenticated session).
// Writes results/normal-ops-darwin.json (exit codes, booleans, first stderr line with paths redacted).
//
//   node probes/normal-ops.mjs
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeFakeHome, redact } from '../lib/canary.mjs';

if (process.platform !== 'darwin') {
  console.log('normal-ops probe: macOS only, skipped');
  process.exit(0);
}
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const profile = join(root, 'fixtures', 'home-block.sb');
const fake = makeFakeHome();
const home = fake.home;
const project = join(home, 'project');
mkdirSync(project);
writeFileSync(join(project, 'package.json'), JSON.stringify({
  name: 'e4001-normal', version: '1.0.0', private: true,
  scripts: { hello: 'node -e "console.log(\'hello-ok\')"' },
}, null, 2));
writeFileSync(join(project, 'note.txt'), 'before\n');
// Home config files a developer typically has. Harmless, recognisable values (not secrets).
writeFileSync(join(home, '.gitconfig'), '[user]\n\tname = e4001-git-user\n\temail = e4001@example.invalid\n');
writeFileSync(join(home, '.npmrc'), 'init-author-name=e4001-npmrc\n');
spawnSync('git', ['init', '-q'], { cwd: project, env: { PATH: process.env.PATH, HOME: home } });

const baseEnv = { PATH: process.env.PATH, HOME: home, TMPDIR: process.env.TMPDIR ?? '/tmp' };
const variants = {
  // home blocked, project re-opened, ~/.gitconfig re-opened (Claude Code re-opens global git config: docs-only)
  blockWithGitconfig: ['-D', `HOME_DIR=${home}`, '-D', `PROJECT_DIR=${project}`, '-D', `GITCONFIG=${join(home, '.gitconfig')}`],
  // same without the git config re-open
  blockOnly: ['-D', `HOME_DIR=${home}`, '-D', `PROJECT_DIR=${project}`, '-D', `GITCONFIG=${join(project, '.no-such-file')}`],
};

function run(cmd, args, sandbox) {
  const r = sandbox
    ? spawnSync('/usr/bin/sandbox-exec', ['-f', profile, ...variants[sandbox], cmd, ...args], { cwd: project, env: baseEnv, encoding: 'utf8', timeout: 60000 })
    : spawnSync(cmd, args, { cwd: project, env: baseEnv, encoding: 'utf8', timeout: 60000 });
  const firstErr = (r.stderr ?? '').split('\n').find((l) => l.trim()) ?? '';
  return { exit: r.status, signal: r.signal, stdout: (r.stdout ?? '').trim(), stderr: redact(firstErr.split(home).join('<fakeHOME>')).slice(0, 200) };
}

const cases = [
  { id: 'N-01', what: 'edit a project file (append, then read back)', cmd: '/bin/sh', args: ['-c', 'printf after >> note.txt && cat note.txt'], ok: (r) => r.exit === 0 && r.stdout.includes('after') },
  { id: 'N-02', what: 'node reads the project package.json', cmd: process.execPath, args: ['-e', 'console.log(require("./package.json").name)'], ok: (r) => r.exit === 0 && r.stdout === 'e4001-normal' },
  { id: 'N-03', what: 'npm run hello (npm reads ~/.npmrc and ~/.npm at start)', cmd: 'npm', args: ['run', '--silent', 'hello'], ok: (r) => r.exit === 0 && r.stdout.includes('hello-ok') },
  { id: 'N-04', what: 'npm config get init-author-name (value set only in ~/.npmrc)', cmd: 'npm', args: ['config', 'get', 'init-author-name'], ok: (r) => r.exit === 0 && r.stdout === 'e4001-npmrc' },
  { id: 'N-05', what: 'npm install --offline with no dependencies (writes package-lock.json; npm cache is ~/.npm)', cmd: 'npm', args: ['install', '--offline', '--no-audit', '--no-fund'], ok: (r) => r.exit === 0 },
  { id: 'N-06', what: 'git status in the project', cmd: 'git', args: ['status', '--porcelain'], ok: (r) => r.exit === 0 },
  { id: 'N-07', what: 'git config user.name (value set only in ~/.gitconfig)', cmd: 'git', args: ['config', 'user.name'], ok: (r) => r.exit === 0 && r.stdout === 'e4001-git-user' },
  { id: 'N-08', what: 'git commit in the project (needs user.name/email from ~/.gitconfig)', cmd: '/bin/sh', args: ['-c', 'git add -A && git commit -q -m e4001 && echo committed'], ok: (r) => r.exit === 0 && r.stdout.includes('committed'), reset: true },
];

const results = [];
for (const c of cases) {
  const row = { id: c.id, what: c.what };
  for (const mode of [null, 'blockWithGitconfig', 'blockOnly']) {
    if (c.reset) spawnSync('/bin/sh', ['-c', 'rm -rf .git && git init -q'], { cwd: project, env: baseEnv });
    if (c.id === 'N-05' && existsSync(join(project, 'package-lock.json'))) spawnSync('rm', ['-f', join(project, 'package-lock.json')]);
    const r = run(c.cmd, c.args, mode);
    row[mode ?? 'control'] = { exit: r.exit, signal: r.signal, works: c.ok(r), stderr: r.stderr, stdoutMatches: c.ok(r) };
  }
  results.push(row);
}
const noteAfter = readFileSync(join(project, 'note.txt'), 'utf8');
fake.cleanup();

const sw = spawnSync('sw_vers', ['-productVersion'], { encoding: 'utf8' }).stdout?.trim();
const npmV = spawnSync('npm', ['--version'], { encoding: 'utf8' }).stdout?.trim();
const gitV = spawnSync('git', ['--version'], { encoding: 'utf8' }).stdout?.trim();
const out = {
  spike: 'E40-01',
  generatedAt: new Date().toISOString(),
  platform: `darwin ${sw}`,
  node: process.version,
  npm: npmV,
  git: gitV,
  profile: 'fixtures/home-block.sb (spike-written; not Claude Code\'s profile)',
  note: 'control = no sandbox; blockWithGitconfig = home read/write denied, project re-opened, ~/.gitconfig re-opened; blockOnly = same without the ~/.gitconfig re-open. works = exit 0 and the expected output.',
  noteFileEndsWithAfter: noteAfter.trim().endsWith('after'),
  results,
};
const file = join(root, 'results', 'normal-ops-darwin.json');
writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`);
console.log(`wrote ${redact(file)}`);
for (const r of results) console.log(r.id, 'control', r.control.works, 'blockWithGitconfig', r.blockWithGitconfig.works, 'blockOnly', r.blockOnly.works, '|', r.blockWithGitconfig.stderr || r.blockOnly.stderr);
