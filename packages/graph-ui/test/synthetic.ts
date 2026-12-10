// A valid synthetic GraphEnvelope of n file nodes (for the size tests and the large-graph story). Each file i > 0
// imports file floor((i - 1) / 3) (a tree, 3 children per file) and every 7th file also imports its predecessor,
// so ranks, crossings and isolated parts are exercised. Built with the contract's ID helpers and canonical order.
import { canonicalizeEnvelope, makeEdgeId, makeNodeId, type GraphEdge, type GraphEnvelope, type GraphNode } from "@katastudio/graph-contract";

export const SYNTHETIC_REVISION = `sha256:${"ab".repeat(32)}`;

export function syntheticEnvelope(n: number, options: { isolated?: number } = {}): GraphEnvelope {
  const path = (i: number) => `src/m${String(i).padStart(4, "0")}.ts`;
  const isolated = options.isolated ?? 0;
  const total = n + isolated;
  const files = Array.from({ length: total }, (_, i) => ({ path: path(i), status: "analyzed" as const, lineCount: 3 }));
  const nodes: GraphNode[] = files.map((f) => ({
    id: makeNodeId({ kind: "file", path: f.path }),
    kind: "file",
    label: f.path,
    path: f.path,
    sources: [],
    attributes: { language: "typescript" },
  }));
  const edges: GraphEdge[] = [];
  const addImport = (from: number, to: number, line: number) => {
    const fromId = makeNodeId({ kind: "file", path: path(from) });
    const toId = makeNodeId({ kind: "file", path: path(to) });
    edges.push({
      id: makeEdgeId({ kind: "imports", from: fromId, resolutionStatus: "resolved", to: toId }),
      kind: "imports",
      from: fromId,
      to: toId,
      resolutionStatus: "resolved",
      evidence: [{ path: path(from), range: { startLine: line, endLine: line }, kind: "import-declaration" }],
      attributes: { specifier: `./m${String(to).padStart(4, "0")}.ts`, typeOnly: false, dynamic: false },
    });
  };
  for (let i = 1; i < n; i++) {
    addImport(i, Math.floor((i - 1) / 3), 1);
    if (i % 7 === 0 && i - 1 !== Math.floor((i - 1) / 3)) addImport(i, i - 1, 2);
  }
  return canonicalizeEnvelope({
    schemaVersion: 1,
    analyzerVersion: "@katastudio/analyzer-ts@0.0.0",
    revision: SYNTHETIC_REVISION,
    verifiedRevision: SYNTHETIC_REVISION,
    status: "complete",
    stale: false,
    coverage: { filesTotal: total, filesAnalyzed: total, filesFailed: 0, filesSkipped: 0 },
    files,
    nodes,
    edges,
    diagnostics: [],
  });
}
