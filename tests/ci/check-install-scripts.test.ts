import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkInstallScripts, checkInstallScriptsAcross, npmrcIgnoresScripts, skippedOwnScripts } from '../../scripts/ci/check-install-scripts.ts';
import { checkLockfile } from '../../scripts/ci/check-lockfile.ts';
import { loadPolicy, readLockfile, type Lockfile } from '../../scripts/ci/lockfile.ts';
import { listLockfileProjects } from '../../scripts/ci/workspaces.ts';
import { isolatedNpmEnv } from '../helpers/npm-env.ts';
import { tmpRepo } from '../helpers/tmp-repo.ts';

const repoRoot = process.cwd();

describe('install-script policy', () => {
  it('the repository .npmrc disables install scripts by default', () => {
    expect(npmrcIgnoresScripts(readFileSync(join(repoRoot, '.npmrc'), 'utf8'))).toBe(true);
    expect(npmrcIgnoresScripts('ignore-scripts=false\n# ignore-scripts=true\n')).toBe(false);
  });

  // npm uses the last top-level value; a later `false` must not hide behind an earlier `true`.
  const npmrcCases: [string, boolean][] = [
    ['ignore-scripts=true\n', true],
    ['ignore-scripts = true\r\nsave-exact=true\n', true],
    ['ignore-scripts=true\nignore-scripts=false\n', false],
    ['ignore-scripts=false\nignore-scripts=true\n', false],
    ['ignore-scripts=true\nignore-scripts="false"\n', false],
    ['ignore-scripts=true\nignore-scripts=0\n', false],
    ['ignore-scripts=true\n[x]\nignore-scripts=false\n', true],
    ['[x]\nignore-scripts=true\n', false],
    ['save-exact=true\n', false],
  ];
  it('requires every top-level ignore-scripts line to be true', () => {
    for (const [text, expected] of npmrcCases) expect(npmrcIgnoresScripts(text), JSON.stringify(text)).toBe(expected);
  });

  it('never passes an .npmrc for which npm itself does not resolve ignore-scripts to true', () => {
    const env = isolatedNpmEnv();
    for (const [text] of npmrcCases) {
      const dir = tmpRepo({ 'package.json': { name: 'x', version: '0.0.0', private: true }, '.npmrc': text });
      const r = spawnSync('npm', ['config', 'get', 'ignore-scripts'], { cwd: dir, env, encoding: 'utf8' });
      expect(r.status).toBe(0);
      if (npmrcIgnoresScripts(text)) expect(r.stdout.trim(), JSON.stringify(text)).toBe('true');
    }
  }, 60_000);

  it('reports packages with install scripts that are not allowlisted, and stale allowlist entries', () => {
    const lock: Lockfile = {
      name: 'x', lockfileVersion: 3, packages: {
        '': {},
        'node_modules/fsevents': { version: '2.3.3', hasInstallScript: true },
        'node_modules/evil': { version: '1.0.0', hasInstallScript: true },
        'node_modules/alias': { name: 'esbuild', version: '0.1.0', hasInstallScript: true },
        'node_modules/plain': { version: '1.0.0' },
      },
    };
    const report = checkInstallScripts(lock, {
      fsevents: { run: false, reason: 'prebuilt' },
      esbuild: { run: true, reason: 'binary' },
      gone: { run: false, reason: 'removed' },
    });
    expect(report.allowed.map((a) => `${a.path}=${a.name}`)).toEqual(['node_modules/fsevents=fsevents', 'node_modules/alias=esbuild']);
    expect(report.notAllowed).toEqual([{ name: 'evil', path: 'node_modules/evil' }]);
    expect(report.unusedAllowlist).toEqual(['gone']);
  });

  it('flags our own lifecycle and pre/post scripts, which ignore-scripts would skip', () => {
    expect(skippedOwnScripts([
      { dir: '.', manifest: { scripts: { check: 'x', precheck: 'y', prepare: 'z', preview: 'v', postinstall: 'w' } } },
      { dir: 'packages/a', manifest: { scripts: { test: 't', posttest: 'u' } } },
    ])).toEqual(['./package.json: "precheck"', './package.json: "prepare"', './package.json: "postinstall"', 'packages/a/package.json: "posttest"']);
  });

  it('checks the lockfiles of separate projects (packages/starter) with the same allowlist', () => {
    const rootLock: Lockfile = { lockfileVersion: 3, packages: { '': {}, 'node_modules/fsevents': { version: '2.3.3', hasInstallScript: true } } };
    const starterLock: Lockfile = { lockfileVersion: 3, packages: { '': {}, 'node_modules/workerd': { version: '1.0.0', hasInstallScript: true }, 'node_modules/x/node_modules/evil': { version: '1.0.0', hasInstallScript: true } } };
    const report = checkInstallScriptsAcross([{ dir: '.', lock: rootLock }, { dir: 'packages/starter', lock: starterLock }], {
      fsevents: { run: false, reason: 'prebuilt' },
      workerd: { run: false, reason: 'platform package' },
      gone: { run: false, reason: 'removed' },
    });
    expect(report.allowed.map((a) => a.path)).toEqual(['node_modules/fsevents', 'packages/starter/node_modules/workerd']);
    expect(report.notAllowed).toEqual([{ name: 'evil', path: 'packages/starter/node_modules/x/node_modules/evil' }]);
    // an entry used by only one of the lockfiles is not stale
    expect(report.unusedAllowlist).toEqual(['gone']);
  });

  it('the repository lockfiles (root and packages/starter) match the allowlist exactly', () => {
    const projects = listLockfileProjects(repoRoot);
    expect(projects.map((p) => p.dir)).toEqual(['.', 'packages/starter']);
    const report = checkInstallScriptsAcross(projects.map((p) => ({ dir: p.dir, lock: readLockfile(join(repoRoot, p.lockfile)) })), loadPolicy(repoRoot).installScripts);
    expect(report.notAllowed).toEqual([]);
    expect(report.unusedAllowlist).toEqual([]);
    // every project with its own lockfile has its own .npmrc with ignore-scripts=true (npm reads the project's one)
    for (const p of projects) expect(npmrcIgnoresScripts(readFileSync(join(repoRoot, p.dir, '.npmrc'), 'utf8')), p.dir).toBe(true);
  });

  // E03-04-AT02: a package with a postinstall that is not allowlisted is added; `npm ci` does not run the
  // script (because of the .npmrc), and the check reports it as outside the allowlist.
  it('npm ci with the repository .npmrc does not run a postinstall; the check reports it (E03-04-AT02)', () => {
    const root = tmpRepo({
      'evil/package.json': { name: 'evil-postinstall', version: '1.0.0', scripts: { postinstall: "node -e \"require('fs').writeFileSync(require('path').join(process.env.INIT_CWD,'POSTINSTALL_RAN'),'x')\"" } },
      'evil/index.js': 'module.exports = 1;\n',
      'app/package.json': { name: 'app', version: '0.0.0', private: true },
    });
    const env = isolatedNpmEnv();
    const npm = (cwd: string, ...args: string[]) => {
      const r = spawnSync('npm', args, { cwd, env, encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`npm ${args.join(' ')} failed: ${r.stderr}`);
      return r;
    };
    npm(join(root, 'evil'), 'pack', '--pack-destination', join(root, 'app'));
    copyFileSync(join(repoRoot, '.npmrc'), join(root, 'app', '.npmrc'));
    const app = join(root, 'app');
    const marker = join(app, 'POSTINSTALL_RAN');

    npm(app, 'install', './evil-postinstall-1.0.0.tgz');
    expect(existsSync(marker)).toBe(false);
    rmSync(join(app, 'node_modules'), { recursive: true, force: true });
    npm(app, 'ci');
    expect(existsSync(join(app, 'node_modules', 'evil-postinstall', 'index.js'))).toBe(true);
    expect(existsSync(marker)).toBe(false);

    const lock = readLockfile(join(app, 'package-lock.json'));
    const report = checkInstallScripts(lock, loadPolicy(repoRoot).installScripts);
    expect(report.notAllowed).toEqual([{ name: 'evil-postinstall', path: 'node_modules/evil-postinstall' }]);
    // the local tarball is also not from the official registry
    expect(checkLockfile('package-lock.json', lock).map((f) => f.package)).toEqual(['node_modules/evil-postinstall']);

    // control: the same install with scripts enabled does run it, so the assertion above is meaningful
    rmSync(join(app, 'node_modules'), { recursive: true, force: true });
    npm(app, 'ci', '--ignore-scripts=false');
    expect(existsSync(marker)).toBe(true);
  }, 120_000);
});
