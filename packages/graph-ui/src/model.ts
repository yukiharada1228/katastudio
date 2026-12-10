// GraphEnvelope -> render model (read-only). The envelope is untrusted input: it is validated with the contract's
// validator (graph-contract) and nothing is drawn when it violates the contract. Only resolved edges become arrows
// (ADR-042); unresolved/unknown/ambiguous edges are kept as per-node counts and listed in the detail panel, never
// guessed into an arrow. The model carries no layout coordinates (ADR-014): positions are computed by layout.ts.
import {
  compareStrings,
  validateEnvelope,
  type ContractIssue,
  type Diagnostic,
  type Evidence,
  type GraphEdge,
  type GraphEnvelope,
  type GraphNode,
  type NodeKind,
  type ResolutionStatus,
} from "@katastudio/graph-contract";

/** Drawing limits. Above either one the view shows a summary instead of the diagram (degraded view). */
export interface GraphLimits {
  readonly maxNodes: number;
  readonly maxEdges: number;
}

export const DEFAULT_LIMITS: GraphLimits = { maxNodes: 500, maxEdges: 2000 };

export type NotDrawnStatus = Exclude<ResolutionStatus, "resolved">;

export interface RenderNode {
  readonly id: string;
  readonly kind: NodeKind;
  readonly label: string;
  readonly node: GraphNode;
  /** Outgoing edges that are not drawn, per status (unresolved, unknown, ambiguous). */
  readonly notDrawn: Readonly<Record<NotDrawnStatus, number>>;
}

/** A resolved edge, drawn as an arrow. */
export interface RenderEdge {
  readonly id: string;
  readonly kind: GraphEdge["kind"];
  readonly from: string;
  readonly to: string;
  /** imports / re-exports whose every occurrence is type-only (drawn dashed). */
  readonly typeOnly: boolean;
  readonly evidence: readonly Evidence[];
}

export interface RenderModel {
  readonly revision: string;
  readonly analyzerVersion: string;
  readonly status: GraphEnvelope["status"];
  readonly stale: boolean;
  /** verifiedRevision equals revision (§29.10: otherwise shown apart from the verified result). */
  readonly verified: boolean;
  readonly coverage: GraphEnvelope["coverage"];
  /** Sorted by id (UTF-16 code units). */
  readonly nodes: readonly RenderNode[];
  /** Resolved edges only, sorted by id. */
  readonly edges: readonly RenderEdge[];
  /** Every edge of the envelope (for the detail panel), sorted by id. */
  readonly allEdges: readonly GraphEdge[];
  readonly diagnostics: readonly Diagnostic[];
  readonly byId: ReadonlyMap<string, RenderNode>;
}

export type LoadResult = { readonly ok: true; readonly model: RenderModel } | { readonly ok: false; readonly issues: readonly ContractIssue[] };

const byId = <T extends { id: string }>(a: T, b: T): number => compareStrings(a.id, b.id);

/** Validates an untrusted value against the graph contract and converts it. A violation returns the issues only. */
export function loadGraph(input: unknown): LoadResult {
  const v = validateEnvelope(input);
  if (!v.ok) return { ok: false, issues: v.issues };
  return { ok: true, model: toRenderModel(v.envelope) };
}

/** Converts a validated envelope. Does not mutate it. */
export function toRenderModel(env: GraphEnvelope): RenderModel {
  const counts = new Map<string, Record<NotDrawnStatus, number>>();
  const edges: RenderEdge[] = [];
  const allEdges = [...env.edges].sort(byId);
  for (const e of allEdges) {
    if (e.resolutionStatus === "resolved") {
      const typeOnly = (e.kind === "imports" || e.kind === "re-exports") && (e.attributes as { typeOnly?: unknown }).typeOnly === true;
      edges.push({ id: e.id, kind: e.kind, from: e.from, to: e.to, typeOnly, evidence: e.evidence });
    } else {
      const c = counts.get(e.from) ?? { unresolved: 0, unknown: 0, ambiguous: 0 };
      c[e.resolutionStatus] += 1;
      counts.set(e.from, c);
    }
  }
  const nodes: RenderNode[] = [...env.nodes].sort(byId).map((n) => ({
    id: n.id,
    kind: n.kind,
    label: n.label,
    node: n,
    notDrawn: counts.get(n.id) ?? { unresolved: 0, unknown: 0, ambiguous: 0 },
  }));
  return {
    revision: env.revision,
    analyzerVersion: env.analyzerVersion,
    status: env.status,
    stale: env.stale,
    verified: env.verifiedRevision === env.revision,
    coverage: env.coverage,
    nodes,
    edges,
    allEdges,
    diagnostics: env.diagnostics,
    byId: new Map(nodes.map((n) => [n.id, n])),
  };
}

export function isOverLimit(model: Pick<RenderModel, "nodes" | "edges">, limits: GraphLimits): boolean {
  return model.nodes.length > limits.maxNodes || model.edges.length > limits.maxEdges;
}

/** Human-readable kind names (also used so that kinds are not told apart by colour alone). */
export const KIND_LABELS: Readonly<Record<NodeKind, string>> = {
  file: "File",
  external: "Package",
  symbol: "Symbol",
  component: "Component",
  "trpc-procedure": "Procedure",
  route: "Route",
  "db-table": "Table",
  "db-column": "Column",
};
