// E13-01-AT03: an unresolved relation can be expressed as an edge with resolutionStatus "unresolved" (or as a
// diagnostic) and is distinguishable from a normal (resolved) edge. Also the E13-03 split: "unresolved" (does not
// exist) vs "unknown" (needs type information etc.), and external packages by the specifier's package name.
import { describe, expect, it } from 'vitest';
import { GraphEdgeSchema, isResolvedEdge, makeEdgeId, validateEnvelope, type GraphEdge, type GraphEnvelope } from '../src/index.ts';
import { fixture } from './helpers.ts';

const app = (): GraphEnvelope => {
  const r = validateEnvelope(fixture('complete-app.json'));
  if (!r.ok) throw new Error('fixture invalid');
  return r.envelope;
};

const MAIN = 'file:apps/web/src/main.tsx';

describe('resolutionStatus (AT03)', () => {
  it('represents a missing module as an unresolved edge without a target node', () => {
    const e = app().edges.find((x) => x.resolutionStatus === 'unresolved');
    expect(e).toMatchObject({
      kind: 'imports',
      from: MAIN,
      resolutionStatus: 'unresolved',
      to: null,
      target: { specifier: './missing' },
      reason: 'module-not-found',
    });
    expect(e && isResolvedEdge(e)).toBe(false);
    expect(e?.id).toBe('imports|file:apps/web/src/main.tsx|?unresolved:./missing#');
  });

  it('is distinguishable from resolved edges: only resolved edges have a node at `to`', () => {
    const edges = app().edges;
    const drawable = edges.filter(isResolvedEdge);
    expect(drawable.length).toBeGreaterThan(0);
    for (const e of drawable) expect(typeof e.to).toBe('string');
    for (const e of edges.filter((x) => !isResolvedEdge(x))) {
      expect(e.to).toBeNull();
      expect(e.id).toContain(`|?${e.resolutionStatus}:`);
    }
  });

  it('can also be referenced by a diagnostic', () => {
    const env = app();
    const unresolved = env.edges.find((x) => x.resolutionStatus === 'unresolved');
    const d = env.diagnostics.find((x) => x.relatedIds.includes(unresolved?.id ?? ''));
    expect(d?.code).toBe('TS2307');
  });

  it('separates "unknown" (needs type information) from "unresolved" (does not exist)', () => {
    const e = app().edges.find((x) => x.resolutionStatus === 'unknown');
    expect(e).toMatchObject({ kind: 'calls-procedure', to: null, reason: 'needs-type-information' });
    const asUnresolved = { ...e, resolutionStatus: 'unresolved' };
    expect(GraphEdgeSchema.safeParse(asUnresolved).success).toBe(false); // the reason belongs to "unknown"
  });

  it('keeps ambiguous candidates without drawing a single arrow', () => {
    const e = app().edges.find((x) => x.resolutionStatus === 'ambiguous');
    expect(e?.to).toBeNull();
    expect(e && 'candidates' in e ? e.candidates.length : 0).toBe(2);
  });

  it('names external packages by the specifier package name (react, not @types/react)', () => {
    const e = app().edges.find((x) => x.kind === 'imports' && x.attributes['specifier'] === 'react');
    expect(e).toMatchObject({ resolutionStatus: 'resolved', to: 'external:npm/react' });
  });

  it('represents an edge to a non-TS file (CSS) as a resolved edge to a file node', () => {
    const e = app().edges.find((x) => x.kind === 'imports' && x.attributes['specifier'] === './a.css');
    expect(e).toMatchObject({ resolutionStatus: 'resolved', to: 'file:apps/web/src/a.css' });
  });

  it('requires a target (specifier or symbol) for non-resolved edges', () => {
    const base = {
      kind: 'imports',
      from: MAIN,
      resolutionStatus: 'unresolved',
      to: null,
      reason: 'module-not-found',
      evidence: [{ path: 'apps/web/src/main.tsx', range: { startLine: 4, endLine: 4 }, kind: 'import-declaration' }],
      attributes: { specifier: './missing', typeOnly: false, dynamic: false },
    } as const;
    const ok: GraphEdge = GraphEdgeSchema.parse({ ...base, target: { specifier: './missing' }, id: makeEdgeId({ ...base, target: { specifier: './missing' } }) });
    expect(ok.resolutionStatus).toBe('unresolved');
    expect(GraphEdgeSchema.safeParse({ ...base, target: {}, id: 'x|y|z' }).success).toBe(false);
    expect(GraphEdgeSchema.safeParse({ ...base, id: 'x|y|z' }).success).toBe(false);
  });

  it('requires evidence on every edge (ADR-042)', () => {
    const e = app().edges[0];
    expect(GraphEdgeSchema.safeParse({ ...e, evidence: [] }).success).toBe(false);
  });
});
