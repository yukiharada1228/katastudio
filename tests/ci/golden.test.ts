import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { inDependencyOrder, plan } from '../../scripts/ci/run-workspaces.ts';
import { listLockfileProjects, listSeparateProjects, listWorkspaces } from '../../scripts/ci/workspaces.ts';
import { matchGolden } from '../helpers/golden.ts';
import { tmpRepo } from '../helpers/tmp-repo.ts';

describe('golden helper', () => {
  it('passes on equal content (CRLF-insensitive) and reports the first differing line', () => {
    const root = tmpRepo({ 'g.txt': 'a\nb\n' });
    const g = join(root, 'g.txt');
    expect(() => matchGolden('a\r\nb\r\n', g, false)).not.toThrow();
    expect(() => matchGolden('a\nc\n', g, false)).toThrow(/line 2[\s\S]*"b"[\s\S]*"c"/);
  });

  it('fails when the golden file is missing unless updating', () => {
    const root = tmpRepo({});
    const g = join(root, 'new/g.txt');
    expect(() => matchGolden('x', g, false)).toThrow(/golden file missing/);
    matchGolden('x', g, true);
    expect(readFileSync(g, 'utf8')).toBe('x');
  });
});

describe('workspaces', () => {
  it('lists apps/* and packages/* that have a package.json and rejects other patterns', () => {
    const root = tmpRepo({ 'package.json': { workspaces: ['apps/*', 'packages/*'] }, 'apps/a/package.json': { name: 'a' }, 'packages/b/x.txt': '' });
    expect(listWorkspaces(root).map((w) => w.dir)).toEqual(['apps/a']);
    const bad = tmpRepo({ 'package.json': { workspaces: ['packages/**'] } });
    expect(() => listWorkspaces(bad)).toThrow(/unsupported workspace pattern/);
  });

  it('leaves out a directory negated after its pattern (packages/starter is a template with its own lockfile)', () => {
    const files = { 'packages/a/package.json': { name: 'a' }, 'packages/starter/package.json': { name: 'kata-starter' } };
    const root = tmpRepo({ 'package.json': { workspaces: ['packages/*', '!packages/starter'] }, ...files });
    expect(listWorkspaces(root).map((w) => w.dir)).toEqual(['packages/a']);
    // npm applies a negation only to what an earlier pattern matched; other forms stay unsupported
    for (const workspaces of [['!packages/starter', 'packages/*'], ['packages/*', '!packages/*'], ['packages/*', '!apps/x'], ['packages/*', '!packages/a/b']])
      expect(() => listWorkspaces(tmpRepo({ 'package.json': { workspaces }, ...files })), workspaces.join(' ')).toThrow(/unsupported workspace pattern/);
  });

  it('lists a negated directory as a separate project with its own lockfile, for the supply-chain and license checks', () => {
    const files = { 'package-lock.json': '{}', 'packages/a/package.json': { name: 'a' }, 'packages/starter/package.json': { name: 'kata-starter' }, 'packages/starter/package-lock.json': '{}' };
    const root = tmpRepo({ 'package.json': { workspaces: ['packages/*', '!packages/starter'] }, ...files });
    expect(listSeparateProjects(root).map((p) => `${p.dir} ${p.lockfile ?? '-'}`)).toEqual(['packages/starter packages/starter/package-lock.json']);
    expect(listLockfileProjects(root)).toEqual([{ dir: '.', lockfile: 'package-lock.json' }, { dir: 'packages/starter', lockfile: 'packages/starter/package-lock.json' }]);
    // its own workspaces would not be covered by any check
    const nested = tmpRepo({ 'package.json': { workspaces: ['packages/*', '!packages/starter'] }, 'packages/starter/package.json': { name: 'kata-starter', workspaces: ['x/*'] } });
    expect(() => listSeparateProjects(nested)).toThrow(/must not declare workspaces/);
  });

  it('matches what npm itself treats as workspaces in this repository', () => {
    const dirs = listWorkspaces(process.cwd()).map((w) => w.dir);
    expect(dirs).not.toContain('packages/starter');
    expect(dirs).toContain('packages/analyzer-core');
  });
});

describe('run-workspaces', () => {
  it('runs a workspace after the workspaces it depends on and rejects cycles', () => {
    const root = tmpRepo({
      'package.json': { workspaces: ['packages/*'] },
      'packages/a-core/package.json': { name: '@k/a-core', dependencies: { '@k/z-contract': '0.0.0', zod: '4.6.7' } },
      'packages/b/package.json': { name: '@k/b', devDependencies: { '@k/a-core': '0.0.0' } },
      'packages/z-contract/package.json': { name: '@k/z-contract' },
    });
    expect(inDependencyOrder(listWorkspaces(root)).map((w) => w.dir)).toEqual(['packages/z-contract', 'packages/a-core', 'packages/b']);
    const cyclic = tmpRepo({
      'package.json': { workspaces: ['packages/*'] },
      'packages/a/package.json': { name: 'a', dependencies: { b: '0.0.0' } },
      'packages/b/package.json': { name: 'b', dependencies: { a: '0.0.0' } },
    });
    expect(() => inDependencyOrder(listWorkspaces(cyclic))).toThrow(/cycle: packages\/a -> packages\/b -> packages\/a/);
  });

  it('fails for a package without a standard script unless it opts out with a reason', () => {
    const root = tmpRepo({
      'package.json': { workspaces: ['packages/*'] },
      'packages/a/package.json': { name: 'a', scripts: { test: 'vitest run' } },
      'packages/b/package.json': { name: 'b' },
      'packages/c/package.json': { name: 'c', kata: { skipScripts: { test: 'templates only, covered by E30-05' } } },
      'packages/d/package.json': { name: 'd', kata: { skipScripts: { test: ' ' } } },
    });
    const r = plan(listWorkspaces(root), 'test');
    expect(r.run.map((w) => w.dir)).toEqual(['packages/a']);
    expect(r.skipped).toEqual(['packages/c (templates only, covered by E30-05)']);
    expect(r.errors).toEqual([
      'packages/b: no "test" script and no "kata.skipScripts.test" reason in package.json',
      'packages/d: no "test" script and no "kata.skipScripts.test" reason in package.json',
    ]);
  });
});
