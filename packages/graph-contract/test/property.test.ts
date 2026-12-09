/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument -- tests mutate untyped JSON on purpose to build invalid envelopes */
// Property-style tests with a seeded PRNG (deterministic, no extra dependency): for many random graphs,
// (1) valid graphs validate, (2) the canonical bytes do not depend on input order, (3) each kind of corruption is
// rejected with its reason, (4) ID encoding round-trips for arbitrary file names.
import { describe, expect, it } from 'vitest';
import { GraphEnvelopeSchema, makeNodeId, parseNodeId, pathProblem, serializeEnvelope, validateEnvelope, type GraphEnvelope } from '../src/index.ts';
import { randomEnvelope, randomRelPath, rng, type Rng } from './helpers.ts';

const SEEDS = Array.from({ length: 200 }, (_, i) => i + 1);

const shuffled = (r: Rng, env: GraphEnvelope): GraphEnvelope => ({
  ...env,
  files: r.shuffle(env.files),
  nodes: r.shuffle(env.nodes),
  edges: r.shuffle(env.edges),
  diagnostics: r.shuffle(env.diagnostics),
});

const codes = (v: unknown): string[] => {
  const r = validateEnvelope(v);
  return r.ok ? [] : r.issues.map((i) => i.code);
};

describe('property: random valid graphs', () => {
  it('validate and serialize to the same bytes regardless of input order', () => {
    for (const seed of SEEDS) {
      const r = rng(seed);
      const env = randomEnvelope(r);
      expect(codes(env), `seed ${seed}`).toEqual([]);
      const bytes = serializeEnvelope(env);
      const again = serializeEnvelope(GraphEnvelopeSchema.parse(shuffled(r, env)));
      expect(again, `seed ${seed}`).toBe(bytes);
      expect(codes(JSON.parse(bytes)), `seed ${seed}`).toEqual([]);
    }
  });
});

type Mutation = { name: string; code: string; apply: (r: Rng, env: any) => boolean };

const MUTATIONS: Mutation[] = [
  {
    name: 'retarget an edge to a missing node',
    code: 'dangling-edge',
    apply: (r, env) => {
      const resolved = env.edges.filter((e: any) => e.resolutionStatus === 'resolved');
      if (!resolved.length) return false;
      r.pick<any>(resolved).to = 'file:does/not/exist.ts';
      return true;
    },
  },
  {
    name: 'push an evidence line past the end of the file',
    code: 'line-out-of-range',
    apply: (r, env) => {
      const withEvidence = env.edges;
      if (!withEvidence.length) return false;
      const e = r.pick<any>(withEvidence);
      const f = env.files.find((x: any) => x.path === e.evidence[0].path);
      e.evidence[0].range = { startLine: f.lineCount + 1, endLine: f.lineCount + 1 + r.int(5) };
      return true;
    },
  },
  {
    name: 'insert a .. segment into a file path',
    code: 'path-traversal',
    apply: (r, env) => {
      const f = r.pick<any>(env.files);
      f.path = `${f.path.split('/')[0]}/../${f.path}`;
      return true;
    },
  },
  {
    name: 'make a file path absolute',
    code: 'absolute-path',
    apply: (r, env) => {
      const f = r.pick<any>(env.files);
      f.path = r.next() < 0.5 ? `/${f.path}` : `C:/${f.path}`;
      return true;
    },
  },
  {
    name: 'inject markup into a label',
    code: 'markup-in-text',
    apply: (r, env) => {
      r.pick<any>(env.nodes).label = r.pick(['<script>x</script>', 'a<b', '<img src=x onerror=y>', 'javascript:void(0)']);
      return true;
    },
  },
  {
    name: 'duplicate a node with different content',
    code: 'id-collision',
    apply: (r, env) => {
      const n = r.pick<any>(env.nodes);
      env.nodes.push({ ...structuredClone(n), label: `${n.label}-copy` });
      return true;
    },
  },
  {
    name: 'add layout coordinates',
    code: 'unknown-field',
    apply: (r, env) => {
      Object.assign(r.pick<any>(env.nodes), { position: { x: 1, y: 2 } });
      return true;
    },
  },
  {
    name: 'use an unknown kind',
    code: 'unknown-kind',
    apply: (r, env) => {
      r.pick<any>(env.nodes).kind = r.pick(['widget', 'File', 'html', '']);
      return true;
    },
  },
];

describe('property: corruptions are rejected with their reason', () => {
  for (const m of MUTATIONS) {
    it(m.name, () => {
      let applied = 0;
      for (const seed of SEEDS) {
        const r = rng(seed * 7919);
        const env = structuredClone(randomEnvelope(r)) as unknown as Record<string, unknown>;
        if (!m.apply(r, env)) continue;
        applied++;
        expect(codes(env), `seed ${seed}`).toContain(m.code);
      }
      expect(applied).toBeGreaterThan(SEEDS.length / 2);
    });
  }
});

describe('property: IDs', () => {
  it('round-trip through makeNodeId/parseNodeId for arbitrary valid paths', () => {
    for (const seed of SEEDS) {
      const r = rng(seed);
      const path = randomRelPath(r);
      expect(pathProblem(path), path).toBeNull();
      const qualifiedName = r.pick(['a', 'A.b', 'GET /x/:id', 'x#y|z%', '日本']);
      expect(parseNodeId(makeNodeId({ kind: 'file', path }))).toEqual({ kind: 'file', path });
      const space = r.pick(['value', 'type', 'namespace'] as const);
      expect(parseNodeId(makeNodeId({ kind: 'symbol', path, qualifiedName, space }))).toEqual({ kind: 'symbol', path, qualifiedName, space });
      expect(parseNodeId(makeNodeId({ kind: 'route', path, qualifiedName }))).toEqual({ kind: 'route', path, qualifiedName });
      expect(makeNodeId({ kind: 'file', path })).not.toMatch(/[\s|]/);
    }
  });
});
