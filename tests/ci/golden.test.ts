import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listWorkspaces } from '../../scripts/ci/workspaces.ts';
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
});
