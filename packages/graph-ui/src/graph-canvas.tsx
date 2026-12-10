// The React Flow canvas. Read-only: nodes cannot be dragged, connected or deleted, so the drawn positions are always
// the deterministic layout's. React Flow's own node focus and keyboard handling are off; each node is a button with
// a roving tabindex (one tab stop for the whole graph) driven by navigation.ts.
import {
  Handle,
  MarkerType,
  Position,
  ReactFlow,
  useReactFlow,
  type Edge,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import { createContext, memo, useContext, useEffect, useMemo, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import type { Layout } from "./layout";
import { NODE_HEIGHT, NODE_WIDTH } from "./layout";
import { KIND_LABELS, type RenderModel, type RenderNode } from "./model";

export interface NodeInteraction {
  readonly activeId: string | null;
  readonly selectedId: string | null;
  readonly domIdOf: (id: string) => string;
  readonly panelId: string;
  readonly onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, id: string) => void;
  readonly onSelect: (id: string) => void;
  readonly onFocus: (id: string) => void;
}

const InteractionContext = createContext<NodeInteraction | null>(null);

type GraphNodeData = { readonly node: RenderNode };
type GraphFlowNode = Node<GraphNodeData, "kata">;

function notDrawnText(n: RenderNode): string | null {
  const parts: string[] = [];
  if (n.notDrawn.unresolved) parts.push(`${n.notDrawn.unresolved} unresolved`);
  if (n.notDrawn.unknown) parts.push(`${n.notDrawn.unknown} unknown`);
  if (n.notDrawn.ambiguous) parts.push(`${n.notDrawn.ambiguous} ambiguous`);
  return parts.length ? parts.join(", ") : null;
}

const GraphNodeView = memo(function GraphNodeView({ data }: NodeProps<GraphFlowNode>): ReactNode {
  const ctx = useContext(InteractionContext);
  if (!ctx) return null;
  const n = data.node;
  const kind = KIND_LABELS[n.kind];
  const notDrawn = notDrawnText(n);
  const selected = ctx.selectedId === n.id;
  return (
    <>
      <Handle type="target" position={Position.Top} isConnectable={false} className="kgraph-handle" />
      <button
        type="button"
        id={ctx.domIdOf(n.id)}
        className="kgraph-node nodrag nopan"
        data-kind={n.kind}
        data-node-id={n.id}
        data-selected={selected ? "true" : undefined}
        tabIndex={ctx.activeId === n.id ? 0 : -1}
        aria-expanded={selected}
        aria-controls={selected ? ctx.panelId : undefined}
        title={n.label}
        style={{ width: NODE_WIDTH, height: NODE_HEIGHT }}
        onClick={() => ctx.onSelect(n.id)}
        onFocus={() => ctx.onFocus(n.id)}
        onKeyDown={(e) => ctx.onKeyDown(e, n.id)}
      >
        {/* the accessible name is the visible text ("File src/a.ts"), plus the not-drawn counts in words */}
        <span className="kgraph-node-kind">{kind}</span>{" "}
        <span className="kgraph-node-label">{n.label}</span>
        {notDrawn ? (
          <>
            <span className="kgraph-node-badge" aria-hidden="true">
              {`! ${n.notDrawn.unresolved + n.notDrawn.unknown + n.notDrawn.ambiguous}`}
            </span>
            <span className="kgraph-sr-only">{` (not drawn: ${notDrawn})`}</span>
          </>
        ) : null}
      </button>
      <Handle type="source" position={Position.Bottom} isConnectable={false} className="kgraph-handle" />
    </>
  );
});

const NODE_TYPES = { kata: GraphNodeView };

export interface GraphCanvasProps {
  readonly model: RenderModel;
  readonly layout: Layout;
  readonly interaction: NodeInteraction;
  /** Node to bring into view (the keyboard-focused one). */
  readonly revealId: string | null;
}

function Reveal({ id, layout, container }: { id: string | null; layout: Layout; container: RefObject<HTMLDivElement | null> }): null {
  const flow = useReactFlow();
  const positions = useMemo(() => new Map(layout.positions.map(([nid, x, y]) => [nid, { x, y }])), [layout]);
  useEffect(() => {
    if (id === null) return;
    const p = positions.get(id);
    if (!p) return;
    const { x, y, zoom } = flow.getViewport();
    const w = container.current?.clientWidth ?? 0, h = container.current?.clientHeight ?? 0;
    const left = p.x * zoom + x, top = p.y * zoom + y;
    const inside = left >= 0 && top >= 0 && left + NODE_WIDTH * zoom <= w && top + NODE_HEIGHT * zoom <= h;
    if (!inside && w > 0 && h > 0) void flow.setCenter(p.x + NODE_WIDTH / 2, p.y + NODE_HEIGHT / 2, { zoom, duration: 0 });
  }, [id, positions, flow, container]);
  return null;
}

export function GraphCanvas({ model, layout, interaction, revealId }: GraphCanvasProps): ReactNode {
  const nodes = useMemo<GraphFlowNode[]>(() => {
    const pos = new Map(layout.positions.map(([id, x, y]) => [id, { x, y }]));
    return model.nodes.map((n) => ({
      id: n.id,
      type: "kata",
      position: pos.get(n.id) ?? { x: 0, y: 0 },
      data: { node: n },
      width: NODE_WIDTH,
      height: NODE_HEIGHT,
      draggable: false,
      connectable: false,
      selectable: false,
      deletable: false,
      focusable: false,
    }));
  }, [model, layout]);
  const edges = useMemo<Edge[]>(
    () =>
      model.edges.map((e) => ({
        id: e.id,
        source: e.from,
        target: e.to,
        type: "default",
        className: e.typeOnly ? "kgraph-edge kgraph-edge-type-only" : "kgraph-edge",
        markerEnd: { type: MarkerType.ArrowClosed },
        selectable: false,
        deletable: false,
        focusable: false,
      })),
    [model],
  );
  const wrapper = useRef<HTMLDivElement>(null);
  return (
    <InteractionContext.Provider value={interaction}>
      <div className="kgraph-canvas" ref={wrapper}>
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={NODE_TYPES}
          nodesDraggable={false}
          nodesConnectable={false}
          nodesFocusable={false}
          edgesFocusable={false}
          elementsSelectable={false}
          disableKeyboardA11y
          deleteKeyCode={null}
          selectionKeyCode={null}
          multiSelectionKeyCode={null}
          panActivationKeyCode={null}
          zoomOnDoubleClick={false}
          minZoom={0.05}
          fitView
          fitViewOptions={{ padding: 0.1 }}
        >
          <Reveal id={revealId} layout={layout} container={wrapper} />
        </ReactFlow>
      </div>
    </InteractionContext.Provider>
  );
}
