import { describe, expect, it } from 'vitest';
import { checkLockfile, checkNpmrc, checkRepository, lockfileOnlyChanges } from '../../scripts/ci/check-lockfile.ts';
import type { Lockfile } from '../../scripts/ci/lockfile.ts';
import { tmpRepo } from '../helpers/tmp-repo.ts';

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

  it('detects a lockfile change without a package.json change', () => {
    expect(lockfileOnlyChanges(['package-lock.json', 'README.md'])).toEqual(['package-lock.json']);
    expect(lockfileOnlyChanges(['package-lock.json', 'packages/skills/package.json'])).toEqual([]);
    expect(lockfileOnlyChanges(['spikes/x/package-lock.json', 'package.json'])).toEqual(['spikes/x/package-lock.json']);
    expect(lockfileOnlyChanges(['spikes/x/package-lock.json', 'spikes/x/package.json'])).toEqual([]);
    expect(lockfileOnlyChanges(['package.json'])).toEqual([]);
  });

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
