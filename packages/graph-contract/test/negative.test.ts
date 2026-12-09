/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument -- tests mutate untyped JSON on purpose to build invalid envelopes */
// Negative cases (E13-01-AT02, Test Plan Failure/Security). Each case mutates a valid golden fixture and must be
// rejected with the given reason codes. The full issue lists are pinned in fixtures/invalid-issues.golden.json
// (regenerate with UPDATE_GOLDEN=1 after an intended change, and review the diff).
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { makeEdgeId, makeNodeId, validateEnvelope, type ContractIssue, type IssueCode } from '../src/index.ts';
import { FIXTURES, fixture } from './helpers.ts';

type Env = Record<string, any>;
const MAIN = 'file:apps/web/src/main.tsx';
const SIDE = 'file:apps/web/src/side.ts';
const APP = 'complete-app.json';
const nodeIndex = (env: Env, id: string): number => (env.nodes as { id: string }[]).findIndex((n) => n.id === id);
const edgeIndex = (env: Env, kind: string): number => (env.edges as { kind: string }[]).findIndex((e) => e.kind === kind);
/** The first resolved import of main.tsx (evidence in main.tsx, which has 12 lines). */
const imp = (env: Env): Env => (env.edges as Env[]).find((e) => e.kind === 'imports' && e.resolutionStatus === 'resolved' && e.from === MAIN) as Env;

interface Case {
  name: string;
  base?: string;
  mutate: (env: Env) => unknown;
  codes: IssueCode[];
}

const cases: Case[] = [
  // --- the AT02 list -------------------------------------------------------------------------------------------
  {
    name: 'id collision: two different nodes with the same id',
    mutate: (env) => {
      const i = nodeIndex(env, SIDE);
      env.nodes.splice(i + 1, 0, { ...env.nodes[i], label: 'other.ts' });
    },
    codes: ['id-collision'],
  },
  {
    name: 'dangling edge: to is not a node',
    mutate: (env) => {
      const i = nodeIndex(env, SIDE);
      env.nodes.splice(i, 1);
    },
    codes: ['dangling-edge'],
  },
  {
    name: 'dangling edge: from is not a node',
    mutate: (env) => {
      env.nodes.splice(nodeIndex(env, MAIN), 1);
    },
    codes: ['dangling-edge', 'dangling-edge', 'dangling-edge', 'dangling-edge'],
  },
  {
    name: 'line out of range',
    mutate: (env) => {
      imp(env).evidence[0].range = { startLine: 12, endLine: 13 };
    },
    codes: ['line-out-of-range'],
  },
  {
    name: 'absolute POSIX path in evidence',
    mutate: (env) => {
      imp(env).evidence[0].path = '/Users/someone/app/apps/web/src/main.tsx';
    },
    codes: ['absolute-path'],
  },
  {
    name: 'absolute Windows path in a file entry',
    mutate: (env) => {
      env.files[0].path = 'C:/work/app/a.ts';
    },
    codes: ['absolute-path'],
  },
  {
    name: 'UNC path',
    mutate: (env) => {
      env.files[0].path = '\\\\server\\share\\a.ts';
    },
    codes: ['absolute-path'],
  },
  {
    name: 'path traversal',
    mutate: (env) => {
      env.nodes[nodeIndex(env, SIDE)].path = 'apps/web/../../../etc/passwd';
    },
    codes: ['path-traversal'],
  },
  {
    name: 'HTML in a label',
    mutate: (env) => {
      env.nodes[nodeIndex(env, SIDE)].label = '<img src=x onerror=alert(1)>';
    },
    codes: ['markup-in-text'],
  },
  {
    name: 'HTML in attributes (import specifier)',
    mutate: (env) => {
      imp(env).attributes.specifier = '<script>alert(1)</script>';
    },
    codes: ['schema', 'markup-in-text'],
  },
  {
    name: 'executable URL in attributes',
    mutate: (env) => {
      imp(env).attributes.specifier = 'javascript:alert(1)';
    },
    codes: ['markup-in-text'],
  },
  {
    name: 'arbitrary attribute (html/code field) on a node',
    mutate: (env) => {
      env.nodes[nodeIndex(env, SIDE)].attributes.html = '<b>x</b>';
    },
    codes: ['unknown-field'],
  },
  {
    name: 'executable code as an attribute value (function source)',
    mutate: (env) => {
      const i = (env.nodes as { kind: string }[]).findIndex((n) => n.kind === 'db-column');
      env.nodes[i].attributes.dataType = '() => Date.now()';
    },
    codes: ['schema'],
  },
  // --- Test Plan Failure: unknown kind ---------------------------------------------------------------------------
  {
    name: 'unknown node kind',
    mutate: (env) => {
      env.nodes[nodeIndex(env, SIDE)].kind = 'widget';
    },
    codes: ['unknown-kind'],
  },
  {
    name: 'unknown edge kind',
    mutate: (env) => {
      imp(env).kind = 'calls-anything';
    },
    codes: ['unknown-kind'],
  },
  {
    name: 'unknown evidence kind',
    mutate: (env) => {
      imp(env).evidence[0].kind = 'guess';
    },
    codes: ['unknown-kind'],
  },
  // --- other contract rules ----------------------------------------------------------------------------------------
  {
    name: 'layout coordinates are not part of the contract',
    mutate: (env) => {
      Object.assign(env.nodes[nodeIndex(env, SIDE)], { x: 10, y: 20 });
    },
    codes: ['unknown-field'],
  },
  {
    name: 'duplicate node',
    mutate: (env) => {
      const i = nodeIndex(env, SIDE);
      env.nodes.splice(i, 0, structuredClone(env.nodes[i]));
    },
    codes: ['duplicate-node'],
  },
  {
    name: 'duplicate edge',
    mutate: (env) => {
      const i = env.edges.indexOf(imp(env));
      env.edges.splice(i, 0, structuredClone(env.edges[i]));
    },
    codes: ['duplicate-edge'],
  },
  {
    name: 'duplicate evidence in one edge',
    mutate: (env) => {
      imp(env).evidence.push(structuredClone(imp(env).evidence[0]));
    },
    codes: ['duplicate-evidence'],
  },
  {
    name: 'node id not derived by the stable ID rules',
    mutate: (env) => {
      const i = nodeIndex(env, SIDE);
      env.nodes[i].id = 'file:apps/web/src/side-renamed.ts';
    },
    codes: ['id-mismatch', 'dangling-edge'],
  },
  {
    name: 'edge id not derived by the stable ID rules',
    mutate: (env) => {
      imp(env).id = 'edge-1';
    },
    codes: ['id-mismatch'],
  },
  {
    name: 'case-only collision of file paths',
    mutate: (env) => {
      env.files.push({ path: 'apps/web/src/Side.ts', status: 'analyzed', lineCount: 1 });
      env.coverage.filesTotal += 1;
      env.coverage.filesAnalyzed += 1;
    },
    codes: ['id-case-collision'],
  },
  {
    name: 'fixed edge direction: foreign-key from parent table to child column',
    mutate: (env) => {
      const i = edgeIndex(env, 'foreign-key');
      const e = env.edges[i];
      e.from = 'db-table:apps/api/src/db/schema.ts#todos';
      e.id = makeEdgeId(e);
    },
    codes: ['edge-direction'],
  },
  {
    name: 'fixed edge direction: imports into a symbol',
    mutate: (env) => {
      const e = imp(env);
      e.to = makeNodeId({ kind: 'trpc-procedure', path: 'apps/api/src/trpc/routers/todo.ts', qualifiedName: 'todoRouter.create' });
      e.id = makeEdgeId(e as any);
    },
    codes: ['edge-direction'],
  },
  {
    name: 'evidence in a file that is not in files',
    mutate: (env) => {
      imp(env).evidence[0].path = 'apps/web/src/elsewhere.ts';
    },
    codes: ['unknown-file'],
  },
  {
    name: 'coverage does not match files',
    mutate: (env) => {
      env.coverage.filesAnalyzed -= 1;
    },
    codes: ['coverage-mismatch'],
  },
  {
    name: 'complete status with a failed file',
    mutate: (env) => {
      env.files.find((f: { path: string }) => f.path === 'apps/web/src/side.ts').status = 'failed';
      env.coverage.filesAnalyzed -= 1;
      env.coverage.filesFailed += 1;
    },
    codes: ['status-inconsistent'],
  },
  {
    name: 'failed status with nodes',
    base: 'failed.json',
    mutate: (env) => {
      env.nodes.push({ id: 'file:src/index.ts', kind: 'file', label: 'index.ts', path: 'src/index.ts', sources: [], attributes: { language: 'typescript' } });
    },
    codes: ['status-inconsistent'],
  },
  {
    name: 'partial status without a diagnostic',
    base: 'partial-stale.json',
    mutate: (env) => {
      env.diagnostics = [];
    },
    codes: ['status-inconsistent'],
  },
  {
    name: 'unsupported schema version',
    mutate: (env) => {
      env.schemaVersion = 2;
    },
    codes: ['unsupported-schema-version'],
  },
  {
    name: 'analyzerVersion without semver',
    mutate: (env) => {
      env.analyzerVersion = 'analyzer-ts';
    },
    codes: ['schema'],
  },
  {
    name: 'not in canonical order',
    mutate: (env) => {
      env.nodes.reverse();
    },
    codes: ['not-sorted'],
  },
  {
    name: 'resolved edge with an unresolved reason',
    mutate: (env) => {
      imp(env).reason = 'module-not-found';
    },
    codes: ['unknown-field'],
  },
  {
    name: 'unresolved edge that still points at a node',
    mutate: (env) => {
      const e = env.edges.find((x: { resolutionStatus: string }) => x.resolutionStatus === 'unresolved');
      e.to = SIDE;
    },
    codes: ['resolution-inconsistent'],
  },
  {
    name: 'unknown edge with an unresolved-only reason',
    mutate: (env) => {
      const e = env.edges.find((x: { resolutionStatus: string }) => x.resolutionStatus === 'unknown');
      e.reason = 'module-not-found';
    },
    codes: ['resolution-inconsistent'],
  },
  {
    name: 'ambiguous edge with one candidate',
    mutate: (env) => {
      const e = env.edges.find((x: { resolutionStatus: string }) => x.resolutionStatus === 'ambiguous');
      e.candidates = e.candidates.slice(0, 1);
    },
    codes: ['resolution-inconsistent'],
  },
  {
    name: 'diagnostic refers to an element that does not exist',
    mutate: (env) => {
      env.diagnostics[0].relatedIds = ['file:nowhere.ts'];
    },
    codes: ['dangling-reference'],
  },
  {
    name: 'control character in a label',
    mutate: (env) => {
      env.nodes[nodeIndex(env, SIDE)].label = 'side\u0007.ts';
    },
    codes: ['control-character'],
  },
  {
    name: 'contains edge cannot be unresolved',
    mutate: (env) => {
      const i = edgeIndex(env, 'contains');
      Object.assign(env.edges[i], { resolutionStatus: 'unresolved', to: null, target: { symbol: 'x' }, reason: 'symbol-not-found' });
      env.edges[i].id = makeEdgeId(env.edges[i]);
    },
    codes: ['resolution-inconsistent'],
  },
];

const GOLDEN = join(FIXTURES, 'invalid-issues.golden.json');

function run(c: Case): ContractIssue[] {
  const env = fixture(c.base ?? APP);
  c.mutate(env);
  const r = validateEnvelope(env);
  return r.ok ? [] : r.issues;
}

describe('negative cases are rejected with reasons (AT02)', () => {
  const all: Record<string, ContractIssue[]> = {};
  for (const c of cases) {
    it(c.name, () => {
      const issues = run(c);
      all[c.name] = issues;
      expect(issues.map((i) => i.code)).toEqual(c.codes);
      for (const i of issues) expect(i.message.length).toBeGreaterThan(0);
    });
  }

  it('matches the pinned issue lists (paths and messages)', () => {
    const actual = Object.fromEntries(cases.map((c) => [c.name, run(c)]));
    if (process.env.UPDATE_GOLDEN === '1') writeFileSync(GOLDEN, `${JSON.stringify(actual, null, 2)}\n`);
    expect(actual).toEqual(JSON.parse(readFileSync(GOLDEN, 'utf8')));
  });

  it('rejects non-objects', () => {
    for (const v of [null, 1, 'x', [], undefined]) expect(validateEnvelope(v).ok).toBe(false);
  });
});
