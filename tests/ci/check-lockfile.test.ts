import { describe, expect, it } from 'vitest';
import { execFileSync, spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkLockfile, checkNpmrc, checkRepository, dependencyFieldsChanged, installedEntriesChanged, lockfileOnlyChanges } from '../../scripts/ci/check-lockfile.ts';
import type { Lockfile } from '../../scripts/ci/lockfile.ts';
import { tmpRepo } from '../helpers/tmp-repo.ts';

const repoRoot = process.cwd();

const sha = 'sha512-' + 'A'.repeat(86) + '==';
const reg = (name: string, v: string) => ({ version: v, resolved: `https://registry.npmjs.org/${name}/-/${name.split('/').pop()}-${v}.tgz`, integrity: sha });

function lock(packages: Lockfile['packages']): Lockfile {
  return { name: 'x', lockfileVersion: 3, packages: { '': { name: 'x' }, ...packages } };
}

describe('lockfile check (E03-04-AT01)', () => {
  it('accepts official registry packages, workspace directories and links', () => {
    expect(checkLockfile('package-lock.json', lock({
      'node_modules/a': reg('a', '1.0.0'),
      'node_modules/@s/b': reg('@s/b', '2.0.0'),
      'node_modules/@katastudio/skills': { resolved: 'packages/skills', link: true },
      'packages/skills': { name: '@katastudio/skills', version: '0.0.0' },
    }))).toEqual([]);
  });

  it('fails on a resolved URL outside the official registry and reports the package', () => {
    const findings = checkLockfile('package-lock.json', lock({
      'node_modules/a': { ...reg('a', '1.0.0'), resolved: 'https://registry.evil.example/a/-/a-1.0.0.tgz' },
      'node_modules/b': { ...reg('b', '1.0.0'), resolved: 'http://registry.npmjs.org/b/-/b-1.0.0.tgz' },
      'node_modules/c': { version: '1.0.0', resolved: 'git+ssh://git@github.com/x/c.git#abc' },
      'node_modules/d': { version: '1.0.0', resolved: 'file:d-1.0.0.tgz', integrity: sha },
      'node_modules/e': { version: '1.0.0' },
      'node_modules/f': { version: '1.0.0', resolved: 'https://registry.npmjs.org/f/-/f-1.0.0.tgz' },
      'node_modules/g': { resolved: '../outside', link: true },
      'node_modules/a/node_modules/h': { version: '1.0.0', inBundle: true },
    }));
    expect(findings.map((f) => [f.package, f.problem.split(':')[0]])).toEqual([
      ['node_modules/a', 'resolved outside https'],
      ['node_modules/b', 'resolved outside https'],
      ['node_modules/c', 'resolved outside https'],
      ['node_modules/d', 'resolved outside https'],
      ['node_modules/e', 'no resolved URL (source unknown)'],
      ['node_modules/f', 'missing sha512 integrity'],
      ['node_modules/g', 'workspace link points outside apps/ or packages/'],
    ]);
    expect(findings[0]?.problem).toContain('registry.evil.example');
  });

  it('rejects registry overrides in .npmrc but accepts the official one', () => {
    expect(checkNpmrc('.npmrc', 'save-exact=true\nregistry=https://registry.npmjs.org\n')).toEqual([]);
    expect(checkNpmrc('.npmrc', '# registry=https://x\n@acme:registry=https://npm.acme.example/\nregistry = https://mirror.example/\n').map((f) => f.package))
      .toEqual(['@acme:registry', 'registry']);
  });

  it('detects a lockfile change without a change to its own manifests', () => {
    const ws = { workspaces: (dir: string) => (dir === '.' ? ['apps/*', 'packages/*'] : []) };
    expect(lockfileOnlyChanges(['package-lock.json', 'README.md'], ws)).toEqual(['package-lock.json']);
    expect(lockfileOnlyChanges(['package-lock.json', 'package.json'], ws)).toEqual([]);
    expect(lockfileOnlyChanges(['package-lock.json', 'packages/skills/package.json'], ws)).toEqual([]);
    expect(lockfileOnlyChanges(['package-lock.json', 'apps/studio/package.json'], ws)).toEqual([]);
    expect(lockfileOnlyChanges(['spikes/x/package-lock.json', 'package.json'], ws)).toEqual(['spikes/x/package-lock.json']);
    expect(lockfileOnlyChanges(['spikes/x/package-lock.json', 'spikes/x/package.json'], ws)).toEqual([]);
    expect(lockfileOnlyChanges(['package.json'], ws)).toEqual([]);
  });

  it('does not let an unrelated package.json excuse a root lockfile change (review finding)', () => {
    const ws = { workspaces: (dir: string) => (dir === '.' ? ['apps/*', 'packages/*'] : []) };
    for (const unrelated of ['spikes/e26-04/package.json', 'tests/fixtures/x/package.json', 'packages/a/sub/package.json', 'docs/package.json'])
      expect(lockfileOnlyChanges(['package-lock.json', unrelated], ws), unrelated).toEqual(['package-lock.json']);
    // without declared workspaces only the package.json next to the lockfile counts
    expect(lockfileOnlyChanges(['package-lock.json', 'packages/a/package.json'])).toEqual(['package-lock.json']);
    expect(() => lockfileOnlyChanges(['package-lock.json', 'x/package.json'], { workspaces: () => ['x/**'] })).toThrow(/unsupported workspace pattern/);
  });

  it('treats a negated workspace directory as a project of its own (packages/starter)', () => {
    const ws = { workspaces: (dir: string) => (dir === '.' ? ['apps/*', 'packages/*', '!packages/starter'] : []) };
    expect(lockfileOnlyChanges(['package-lock.json', 'packages/starter/package.json'], ws)).toEqual(['package-lock.json']);
    expect(lockfileOnlyChanges(['package-lock.json', 'packages/skills/package.json'], ws)).toEqual([]);
    expect(lockfileOnlyChanges(['packages/starter/package-lock.json', 'packages/starter/package.json'], ws)).toEqual([]);
    expect(lockfileOnlyChanges(['packages/starter/package-lock.json', 'package.json'], ws)).toEqual(['packages/starter/package-lock.json']);
  });

  it('does not count a manifest edit that leaves the dependency fields unchanged', () => {
    const before = JSON.stringify({ name: 'r', scripts: { a: 'x' }, devDependencies: { vitest: '5.1.2' } });
    expect(dependencyFieldsChanged(before, JSON.stringify({ name: 'r', scripts: { a: 'y' }, devDependencies: { vitest: '5.1.2' } }))).toBe(false);
    expect(dependencyFieldsChanged(before, JSON.stringify({ name: 'r', scripts: { a: 'x' }, devDependencies: { vitest: '5.1.3' } }))).toBe(true);
    expect(dependencyFieldsChanged(before, JSON.stringify({ name: 'r', scripts: { a: 'x' }, devDependencies: { vitest: '5.1.2' }, overrides: { a: '1' } }))).toBe(true);
    expect(dependencyFieldsChanged(undefined, before)).toBe(true);
    expect(dependencyFieldsChanged(before, '{')).toBe(true);
    expect(lockfileOnlyChanges(['package-lock.json', 'package.json'], { dependencyChanged: () => false })).toEqual(['package-lock.json']);
    expect(lockfileOnlyChanges(['package-lock.json', 'package.json'], { dependencyChanged: () => true })).toEqual([]);
  });

  it('does not count a lockfile change limited to workspace and root entries', () => {
    const base = { 'node_modules/a': reg('a', '1.0.0'), 'node_modules/p': { resolved: 'packages/p', link: true }, 'packages/p': { name: 'p', version: '0.0.0' } };
    const before = JSON.stringify(lock(base));
    // a new bin of a workspace: npm copies it into the workspace entry only
    expect(installedEntriesChanged(before, JSON.stringify(lock({ ...base, 'packages/p': { name: 'p', version: '0.0.0', bin: { p: 'dist/bin.js' } } })))).toBe(false);
    expect(installedEntriesChanged(before, JSON.stringify(lock({ ...base, 'node_modules/a': reg('a', '1.0.1') })))).toBe(true);
    expect(installedEntriesChanged(before, JSON.stringify(lock({ ...base, 'node_modules/b': reg('b', '1.0.0') })))).toBe(true);
    expect(installedEntriesChanged(before, JSON.stringify(lock({ ...base, 'node_modules/p': { resolved: 'packages/q', link: true } })))).toBe(true);
    expect(installedEntriesChanged(undefined, before)).toBe(true);
    expect(installedEntriesChanged(before, '{')).toBe(true);
    expect(lockfileOnlyChanges(['package-lock.json', 'README.md'], { installedChanged: () => false })).toEqual([]);
    expect(lockfileOnlyChanges(['package-lock.json', 'README.md'], { installedChanged: () => true })).toEqual(['package-lock.json']);
  });

  it('applies the rule against a git base in the CLI', () => {
    const root = tmpRepo({
      'package.json': { name: 'r', private: true, workspaces: ['packages/*'], scripts: { a: 'x' }, devDependencies: { a: '1.0.0' } },
      'packages/p/package.json': { name: 'p', version: '0.0.0' },
      'spikes/s/package.json': { name: 's', private: true },
      'package-lock.json': lock({ 'node_modules/a': reg('a', '1.0.0') }),
    });
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@invalid', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8' });
    const run = (env: Record<string, string> = {}) => spawnSync(process.execPath, [join(repoRoot, 'scripts/ci/check-lockfile.ts'), '--base', 'base'], { cwd: root, encoding: 'utf8', env: { ...process.env, KATA_ALLOW_LOCKFILE_ONLY: '', ...env } });
    git('init', '-q');
    git('add', '-A');
    git('commit', '-qm', 'base');
    git('branch', 'base');
    const swapLock = (v: string) => writeFileSync(join(root, 'package-lock.json'), JSON.stringify(lock({ 'node_modules/a': reg('a', '1.0.0'), 'node_modules/b': reg('b', v) })));
    const edit = (file: string, body: object) => writeFileSync(join(root, file), JSON.stringify(body));
    const commit = () => { git('add', '-A'); git('commit', '-qm', 'c'); };

    // a workspace gains a bin: only its workspace entry in the lockfile changes, no installed entry
    edit('packages/p/package.json', { name: 'p', version: '0.0.0', bin: { p: 'dist/bin.js' } });
    writeFileSync(join(root, 'package-lock.json'), JSON.stringify(lock({ 'node_modules/a': reg('a', '1.0.0'), 'packages/p': { name: 'p', version: '0.0.0', bin: { p: 'dist/bin.js' } } })));
    commit();
    expect(run().status).toBe(0);
    edit('packages/p/package.json', { name: 'p', version: '0.0.0' });

    swapLock('1.0.0');
    edit('spikes/s/package.json', { name: 's', private: true, dependencies: { b: '1.0.0' } });
    commit();
    expect(run().status).toBe(1); // unrelated manifest
    edit('package.json', { name: 'r', private: true, workspaces: ['packages/*'], scripts: { a: 'y' }, devDependencies: { a: '1.0.0' } });
    commit();
    expect(run().status).toBe(1); // root manifest changed, but not a dependency field
    expect(run({ KATA_ALLOW_LOCKFILE_ONLY: '1' }).status).toBe(0);
    edit('packages/p/package.json', { name: 'p', version: '0.0.0', dependencies: { b: '1.0.0' } });
    commit();
    const ok = run();
    expect(ok.stderr).toBe('');
    expect(ok.status).toBe(0); // a workspace manifest changed a dependency
  }, 60_000);

  it('scans every tracked lockfile and rejects other package managers', () => {
    const root = tmpRepo({
      'package-lock.json': lock({ 'node_modules/a': reg('a', '1.0.0') }),
      'spikes/x/package-lock.json': lock({ 'node_modules/z': { ...reg('z', '1.0.0'), resolved: 'https://codeload.github.com/x/z/tar.gz/abc' } }),
      'apps/web/yarn.lock': '',
      'tests/fixtures/bad/package-lock.json': lock({ 'node_modules/q': { version: '1.0.0' } }),
    });
    const files = ['apps/web/yarn.lock', 'package-lock.json', 'spikes/x/package-lock.json', 'tests/fixtures/bad/package-lock.json'];
    expect(checkRepository(root, files).map((f) => `${f.file} ${f.package}`)).toEqual(['apps/web/yarn.lock -', 'spikes/x/package-lock.json node_modules/z']);
  });

  it('passes on the repository itself', () => {
    const root = process.cwd();
    expect(checkRepository(root, ['.npmrc', 'package-lock.json'])).toEqual([]);
  });
});
