/* eslint-disable @typescript-eslint/no-explicit-any -- tests mutate untyped JSON on purpose to build invalid envelopes */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GraphEnvelopeSchema, SYMBOL_DECLARATION_SPACE, canonicalizeEnvelope, makeEdgeId, makeNodeId, type GraphEnvelope } from '../src/index.ts';

export const FIXTURES = join(import.meta.dirname, 'fixtures');

export function loadValidFixtures(): { name: string; text: string; json: unknown }[] {
  const dir = join(FIXTURES, 'valid');
  return readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((name) => {
      const text = readFileSync(join(dir, name), 'utf8');
      return { name, text, json: JSON.parse(text) as unknown };
    });
}

/** A deep, mutable copy of a fixture for building negative cases. */
export function fixture(name: string): Record<string, any> {
  return JSON.parse(readFileSync(join(FIXTURES, 'valid', name), 'utf8')) as Record<string, any>;
}

/** Small deterministic PRNG (mulberry32) for property-style tests without extra dependencies. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number) => Math.floor(next() * n);
  const pick = <T>(xs: readonly T[]): T => xs[int(xs.length)] as T;
  const shuffle = <T>(xs: readonly T[]): T[] => {
    const out = [...xs];
    for (let i = out.length - 1; i > 0; i--) {
      const j = int(i + 1);
      [out[i], out[j]] = [out[j] as T, out[i] as T];
    }
    return out;
  };
  return { next, int, pick, shuffle };
}
export type Rng = ReturnType<typeof rng>;

const SEGMENT_CHARS = ['a', 'b', 'Z', '0', '_', '-', '.', ' ', '#', '%', '|', '日', 'ä', '@', '+', '(', ')', '[', ']'];

export function randomSegment(r: Rng): string {
  for (;;) {
    let s = '';
    const len = 1 + r.int(8);
    for (let i = 0; i < len; i++) s += r.pick(SEGMENT_CHARS);
    s = s.trim();
    if (s && s !== '.' && s !== '..' && !s.startsWith('~')) return s;
  }
}

export function randomRelPath(r: Rng): string {
  const depth = 1 + r.int(4);
  return Array.from({ length: depth }, () => randomSegment(r)).join('/');
}

/** A random valid envelope (canonical order) with files, file/symbol nodes and resolved/unresolved edges. */
export function randomEnvelope(r: Rng): GraphEnvelope {
  const paths = new Set<string>();
  const lower = new Set<string>();
  const want = 1 + r.int(12);
  while (paths.size < want) {
    const p = `${randomRelPath(r)}.ts`;
    if (!lower.has(p.toLowerCase())) {
      paths.add(p);
      lower.add(p.toLowerCase());
    }
  }
  const files = [...paths].map((path) => ({ path, status: 'analyzed' as const, lineCount: 5 + r.int(50) }));
  const nodes: unknown[] = [];
  const edges = new Map<string, unknown>();
  const ev = (path: string, line: number, kind = 'declaration') => ({ path, range: { startLine: line, endLine: line }, kind });
  for (const f of files) {
    const fileId = makeNodeId({ kind: 'file', path: f.path });
    nodes.push({ id: fileId, kind: 'file', label: f.path.split('/').pop()?.trim() || 'file', path: f.path, sources: [], attributes: { language: 'typescript' } });
    // Same names in different declaration spaces (const Todo + type Todo) and names that differ only by case
    // (User / user) are valid TypeScript and must validate (ADR-014).
    const symbols = r.int(5);
    const taken = new Set<string>();
    for (let i = 0; i < symbols; i++) {
      const qualifiedName = r.pick(['Todo', 'todo', 'User', 'user', `fn${i}`]);
      const symbolKind = r.pick(Object.keys(SYMBOL_DECLARATION_SPACE) as (keyof typeof SYMBOL_DECLARATION_SPACE)[]);
      const space = SYMBOL_DECLARATION_SPACE[symbolKind];
      if (taken.has(`${qualifiedName}#${space}`)) continue;
      taken.add(`${qualifiedName}#${space}`);
      const id = makeNodeId({ kind: 'symbol', path: f.path, qualifiedName, space });
      const line = 1 + r.int(f.lineCount);
      nodes.push({ id, kind: 'symbol', label: qualifiedName, path: f.path, qualifiedName, sources: [ev(f.path, line)], attributes: { symbolKind, exported: r.next() < 0.5 } });
      const e = { kind: 'contains', from: fileId, resolutionStatus: 'resolved', to: id, evidence: [ev(f.path, line)], attributes: {} };
      edges.set(makeEdgeId(e), { ...e, id: makeEdgeId(e) });
    }
  }
  const importCount = r.int(files.length * 2);
  for (let i = 0; i < importCount; i++) {
    const a = r.pick(files);
    const line = 1 + r.int(a.lineCount);
    const from = makeNodeId({ kind: 'file', path: a.path });
    const e =
      r.next() < 0.75
        ? { kind: 'imports', from, resolutionStatus: 'resolved', to: makeNodeId({ kind: 'file', path: r.pick(files).path }), evidence: [ev(a.path, line, 'import-declaration')], attributes: { specifier: './x', typeOnly: false, dynamic: false } }
        : {
            kind: 'imports',
            from,
            resolutionStatus: 'unresolved',
            to: null,
            target: { specifier: `./missing-${r.int(5)}` },
            reason: 'module-not-found',
            evidence: [ev(a.path, line, 'import-declaration')],
            attributes: { specifier: './missing', typeOnly: null, dynamic: false },
          };
    const id = makeEdgeId(e);
    if (!edges.has(id)) edges.set(id, { ...e, id });
  }
  const env = {
    schemaVersion: 1,
    analyzerVersion: '@katastudio/analyzer-ts@0.1.0',
    revision: `sha256:${'0123456789abcdef'.repeat(4)}`,
    verifiedRevision: null,
    status: 'complete',
    stale: false,
    coverage: { filesTotal: files.length, filesAnalyzed: files.length, filesFailed: 0, filesSkipped: 0 },
    files,
    nodes,
    edges: [...edges.values()],
    diagnostics: [],
  };
  return canonicalizeEnvelope(GraphEnvelopeSchema.parse(env));
}
