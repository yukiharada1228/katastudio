// Canonical order and serialization. The same graph always serializes to the same bytes, independent of the order in
// which an analyzer visited files (determinism, §10). Strings are compared by UTF-16 code units, not by locale.
import type { Diagnostic, Evidence, FileEntry, GraphEdge, GraphEnvelope, GraphNode } from './schema.ts';

export const compareStrings = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const compareNumbers = (a: number | undefined, b: number | undefined): number => (a ?? 0) - (b ?? 0);

export function evidenceKey(e: Evidence): string {
  const pad = (n: number | undefined) => String(n ?? 0).padStart(8, '0');
  return [e.path, pad(e.range.startLine), pad(e.range.startColumn), pad(e.range.endLine), pad(e.range.endColumn), e.kind, e.symbol ?? ''].join('\u0000');
}

export function compareEvidence(a: Evidence, b: Evidence): number {
  return (
    compareStrings(a.path, b.path) ||
    compareNumbers(a.range.startLine, b.range.startLine) ||
    compareNumbers(a.range.startColumn, b.range.startColumn) ||
    compareNumbers(a.range.endLine, b.range.endLine) ||
    compareNumbers(a.range.endColumn, b.range.endColumn) ||
    compareStrings(a.kind, b.kind) ||
    compareStrings(a.symbol ?? '', b.symbol ?? '')
  );
}

export function diagnosticKey(d: Diagnostic): string {
  const first = d.evidence[0];
  return [first ? evidenceKey(first) : '', d.code, d.severity, d.message, d.relatedIds.join(' ')].join('\u0001');
}

const sortEvidence = (list: readonly Evidence[]): Evidence[] => [...list].sort(compareEvidence);

/** Returns a copy with every array in canonical order. It does not remove duplicates (the validator reports them). */
export function canonicalizeEnvelope(env: GraphEnvelope): GraphEnvelope {
  const files: FileEntry[] = [...env.files].sort((a, b) => compareStrings(a.path, b.path));
  const nodes: GraphNode[] = env.nodes
    .map((n) => ({ ...n, sources: sortEvidence(n.sources) }))
    .sort((a, b) => compareStrings(a.id, b.id));
  const edges: GraphEdge[] = env.edges
    .map((e) => {
      const copy = { ...e, evidence: sortEvidence(e.evidence) };
      if (copy.resolutionStatus === 'ambiguous') copy.candidates = [...copy.candidates].sort(compareStrings);
      return copy;
    })
    .sort((a, b) => compareStrings(a.id, b.id));
  const diagnostics: Diagnostic[] = env.diagnostics
    .map((d) => ({ ...d, evidence: sortEvidence(d.evidence), relatedIds: [...d.relatedIds].sort(compareStrings) }))
    .sort((a, b) => compareStrings(diagnosticKey(a), diagnosticKey(b)));
  return { ...env, files, nodes, edges, diagnostics };
}

const TOP_LEVEL_ORDER = ['schemaVersion', 'analyzerVersion', 'revision', 'verifiedRevision', 'status', 'stale', 'coverage', 'files', 'nodes', 'edges', 'diagnostics'];

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value).sort(compareStrings)) {
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = sortKeys(v);
    }
    return out;
  }
  return value;
}

/** Canonical JSON: canonical array order, `schemaVersion` first, other keys sorted, 2-space indent, final newline. */
export function serializeEnvelope(env: GraphEnvelope): string {
  const c = canonicalizeEnvelope(env) as unknown as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of TOP_LEVEL_ORDER) if (c[k] !== undefined) out[k] = sortKeys(c[k]);
  return `${JSON.stringify(out, null, 2)}\n`;
}
