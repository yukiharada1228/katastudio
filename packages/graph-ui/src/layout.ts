// Deterministic layout. The graph contract has no coordinates (ADR-014); positions are computed here from the node
// and edge IDs only, so the same envelope always gets the same positions:
// - hierarchy: dagre (@dagrejs/dagre, MIT) with nodes and edges added in ID order (UTF-16 code units), fixed node
//   size, fixed options, no randomness (dagre 3.1.4 does not call Math.random). Runs in a Web Worker (layout.worker.ts).
// - concentric: the design tab's rings, computed directly from a layer classification (no dagre): ring i holds the
//   nodes of layer i in ID order, nodes without a layer go on an outer ring.
// Input and output are plain data so they can cross the worker boundary (structured clone).
import dagre from "@dagrejs/dagre";

export const NODE_WIDTH = 220;
export const NODE_HEIGHT = 56;

export type LayoutView = "hierarchy" | "concentric";

/** Layer classification of the design view: the layer order (inner first) and each node's layer. */
export interface LayerAssignment {
  readonly order: readonly string[];
  /** node id -> layer name. Nodes not listed (or with a layer not in `order`) go on the outer ring. */
  readonly layerOf: Readonly<Record<string, string>>;
}

export type LayoutInput =
  | { readonly view: "hierarchy"; readonly nodes: readonly string[]; readonly edges: readonly (readonly [id: string, from: string, to: string])[] }
  | { readonly view: "concentric"; readonly nodes: readonly string[]; readonly layers: LayerAssignment };

/** Top-left position of each node (React Flow's convention), sorted by node id. */
export interface Layout {
  readonly positions: readonly (readonly [id: string, x: number, y: number])[];
  readonly width: number;
  readonly height: number;
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/** Rounded to 1/100 px so that goldens stay readable; the computation itself is deterministic either way. */
const round = (n: number): number => Math.round(n * 100) / 100 + 0; // + 0 turns -0 into 0

export const HIERARCHY_OPTIONS = {
  rankdir: "TB",
  nodesep: 32,
  ranksep: 72,
  edgesep: 16,
  marginx: 0,
  marginy: 0,
  ranker: "network-simplex",
} as const;

export function computeLayout(input: LayoutInput): Layout {
  return input.view === "hierarchy" ? hierarchy(input.nodes, input.edges) : concentric(input.nodes, input.layers);
}

function finish(entries: [string, number, number][]): Layout {
  entries.sort((a, b) => cmp(a[0], b[0]));
  let width = 0, height = 0;
  for (const [, x, y] of entries) {
    width = Math.max(width, x + NODE_WIDTH);
    height = Math.max(height, y + NODE_HEIGHT);
  }
  return { positions: entries, width: round(width), height: round(height) };
}

function hierarchy(nodeIds: readonly string[], edges: readonly (readonly [string, string, string])[]): Layout {
  const nodes = [...new Set(nodeIds)].sort(cmp);
  if (nodes.length === 0) return { positions: [], width: 0, height: 0 };
  const known = new Set(nodes);
  const g = new dagre.graphlib.Graph({ multigraph: true, directed: true });
  g.setGraph({ ...HIERARCHY_OPTIONS });
  g.setDefaultEdgeLabel(() => ({}));
  for (const id of nodes) g.setNode(id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  const sorted = [...edges].sort((a, b) => cmp(a[0], b[0]));
  for (const [id, from, to] of sorted) {
    // self-loops do not change ranks; edges to unknown nodes are not drawn (the contract rejects them anyway)
    if (from === to || !known.has(from) || !known.has(to)) continue;
    g.setEdge(from, to, { minlen: 1, weight: 1 }, id);
  }
  dagre.layout(g);
  const entries: [string, number, number][] = nodes.map((id) => {
    const n = g.node(id) as { x: number; y: number };
    return [id, round(n.x - NODE_WIDTH / 2), round(n.y - NODE_HEIGHT / 2)];
  });
  // shift so that the top-left node box starts at (0, 0)
  return finish(toOrigin(entries));
}

/**
 * Minimum distance between node centres on the rings. It exceeds the node box's diagonal (about 227 px), so two boxes
 * whose centres are this far apart cannot overlap, whatever their angle: rings are this far apart, and on a ring the
 * chord between neighbours is at least this long.
 */
export const RING_GAP = 240;

function concentric(nodeIds: readonly string[], layers: LayerAssignment): Layout {
  const nodes = [...new Set(nodeIds)].sort(cmp);
  if (nodes.length === 0) return { positions: [], width: 0, height: 0 };
  const index = new Map(layers.order.map((name, i) => [name, i]));
  const rings: string[][] = layers.order.map(() => []);
  const outer: string[] = [];
  for (const id of nodes) {
    const layer = Object.hasOwn(layers.layerOf, id) ? layers.layerOf[id] : undefined;
    const i = layer === undefined ? undefined : index.get(layer);
    if (i === undefined) outer.push(id);
    else rings[i]?.push(id);
  }
  if (outer.length) rings.push(outer);
  const entries: [string, number, number][] = [];
  let radius = 0;
  let first = true;
  for (const ring of rings) {
    if (ring.length === 0) continue;
    // a single node in the innermost ring sits at the centre; otherwise the radius grows so that nodes do not overlap
    const fit = ring.length > 1 ? RING_GAP / 2 / Math.sin(Math.PI / ring.length) : 0;
    radius = first && ring.length === 1 ? 0 : Math.max(first ? RING_GAP : radius + RING_GAP, fit);
    first = false;
    ring.forEach((id, k) => {
      const angle = -Math.PI / 2 + (2 * Math.PI * k) / ring.length;
      entries.push([id, radius * Math.cos(angle) - NODE_WIDTH / 2, radius * Math.sin(angle) - NODE_HEIGHT / 2]);
    });
  }
  return finish(toOrigin(entries));
}

function toOrigin(entries: [string, number, number][]): [string, number, number][] {
  let minX = Infinity, minY = Infinity;
  for (const [, x, y] of entries) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
  }
  return entries.map(([id, x, y]) => [id, round(x - minX), round(y - minY)]);
}
