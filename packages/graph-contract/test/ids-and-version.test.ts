import { describe, expect, it } from 'vitest';
import {
  checkCombinable,
  encodeIdSegment,
  makeEdgeId,
  makeNodeId,
  parseAnalyzerVersion,
  parseNodeId,
  pathProblem,
  toContractPath,
} from '../src/index.ts';

describe('stable ID rules', () => {
  it('derives node IDs from kind, path and qualified name', () => {
    expect(makeNodeId({ kind: 'file', path: 'apps/web/src/main.tsx' })).toBe('file:apps/web/src/main.tsx');
    expect(makeNodeId({ kind: 'external', ecosystem: 'npm', packageName: '@trpc/client' })).toBe('external:npm/@trpc/client');
    expect(makeNodeId({ kind: 'trpc-procedure', path: 'a/todo.ts', qualifiedName: 'todoRouter.create' })).toBe('trpc-procedure:a/todo.ts#todoRouter.create');
  });

  it('percent-encodes the reserved characters so any file name is unambiguous', () => {
    expect(encodeIdSegment('a b#c|d%e\tf')).toBe('a%20b%23c%7Cd%25e%09f');
    expect(makeNodeId({ kind: 'route', path: 'src/x#y.ts', qualifiedName: 'GET /todos/:id' })).toBe('route:src/x%23y.ts#GET%20/todos/:id');
    expect(parseNodeId('route:src/x%23y.ts#GET%20/todos/:id')).toEqual({ kind: 'route', path: 'src/x#y.ts', qualifiedName: 'GET /todos/:id' });
    expect(parseNodeId('external:npm/@trpc/client')).toEqual({ kind: 'external', ecosystem: 'npm', packageName: '@trpc/client' });
    expect(parseNodeId('nope')).toBeNull();
    expect(parseNodeId('file:a%ZZ')).toBeNull();
  });

  it('derives edge IDs from kind, from and target, not from lines', () => {
    expect(makeEdgeId({ kind: 'imports', from: 'file:a.ts', resolutionStatus: 'resolved', to: 'file:b.ts' })).toBe('imports|file:a.ts|file:b.ts');
    expect(makeEdgeId({ kind: 'imports', from: 'file:a.ts', resolutionStatus: 'unknown', to: null, target: { symbol: 'import(x)' } })).toBe('imports|file:a.ts|?unknown:#import(x)');
  });
});

describe('paths', () => {
  it.each([
    ['/etc/passwd', 'absolute-path'],
    ['C:\\x\\y.ts', 'absolute-path'],
    ['c:/x.ts', 'absolute-path'],
    ['\\\\server\\share', 'absolute-path'],
    ['~/x.ts', 'absolute-path'],
    ['a/../b.ts', 'path-traversal'],
    ['..', 'path-traversal'],
    ['a\\..\\b.ts', 'path-traversal'],
    ['a\\b.ts', 'invalid-path'],
    ['a//b.ts', 'invalid-path'],
    ['./a.ts', 'invalid-path'],
    ['a/', 'invalid-path'],
    ['', 'invalid-path'],
    ['file:a.ts', 'invalid-path'],
    ['a\u0000.ts', 'control-character'],
    ['cafe\u0301.ts', 'invalid-path'], // NFD
  ])('rejects %j as %s', (p, code) => {
    expect(pathProblem(p)?.code).toBe(code);
  });

  it('accepts normalized relative paths, including spaces, # and non-ASCII', () => {
    for (const p of ['a.ts', 'apps/web/src/main.tsx', 'src/日本語 ファイル#1.ts', '.github/x.yml', 'a/[id]/page.tsx']) expect(pathProblem(p)).toBeNull();
  });

  it('normalizes tool output without accepting absolute or escaping paths', () => {
    expect(toContractPath('./apps\\web//src/./main.tsx')).toEqual({ ok: true, path: 'apps/web/src/main.tsx' });
    expect(toContractPath('cafe\u0301.ts')).toEqual({ ok: true, path: 'caf\u00e9.ts' });
    expect(toContractPath('/abs/x.ts').ok).toBe(false);
    expect(toContractPath('../x.ts').ok).toBe(false);
  });
});

describe('analyzerVersion and compatibility (ADR-014)', () => {
  const rev = (c: string) => `sha256:${c.repeat(64)}`;
  it('parses <name>@<semver>', () => {
    expect(parseAnalyzerVersion('@katastudio/analyzer-ts@0.1.0')).toEqual({ name: '@katastudio/analyzer-ts', version: '0.1.0' });
    expect(parseAnalyzerVersion('analyzer-db@1.2.3-rc.1')).toEqual({ name: 'analyzer-db', version: '1.2.3-rc.1' });
    expect(parseAnalyzerVersion('analyzer-db@1.2')).toBeNull();
    expect(parseAnalyzerVersion('analyzer-db')).toBeNull();
  });

  it('allows different analyzers for the same revision and schema version', () => {
    expect(
      checkCombinable([
        { schemaVersion: 1, analyzerVersion: '@katastudio/analyzer-ts@0.1.0', revision: rev('a') },
        { schemaVersion: 1, analyzerVersion: '@katastudio/analyzer-db@0.3.0', revision: rev('a') },
      ]),
    ).toEqual({ ok: true });
  });

  it('never mixes results of different versions of one analyzer (Studio vs CLI vs verification)', () => {
    const r = checkCombinable([
      { schemaVersion: 1, analyzerVersion: '@katastudio/analyzer-ts@0.1.0', revision: rev('a') },
      { schemaVersion: 1, analyzerVersion: '@katastudio/analyzer-ts@0.2.0', revision: rev('a') },
    ]);
    expect(r).toMatchObject({ ok: false, reason: 'analyzer-version-mismatch' });
  });

  it('never mixes revisions or schema versions', () => {
    const a = { schemaVersion: 1, analyzerVersion: 'x@1.0.0', revision: rev('a') };
    expect(checkCombinable([a, { ...a, revision: rev('b') }])).toMatchObject({ ok: false, reason: 'revision-mismatch' });
    expect(checkCombinable([a, { ...a, schemaVersion: 2 }])).toMatchObject({ ok: false, reason: 'schema-version-mismatch' });
    expect(checkCombinable([a, { ...a, analyzerVersion: 'x' }])).toMatchObject({ ok: false, reason: 'invalid-analyzer-version' });
    expect(checkCombinable([])).toEqual({ ok: true });
  });
});
