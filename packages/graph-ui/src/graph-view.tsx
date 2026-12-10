// GraphView: validates an untrusted GraphEnvelope, lays it out deterministically and draws it read-only.
//   contract violation -> error message, nothing drawn
//   above the limits    -> degraded summary, no layout computed
//   0 nodes             -> "no nodes" message
//   otherwise           -> React Flow canvas, keyboard operation, detail panel, legend, analysis state
import { ReactFlowProvider } from "@xyflow/react";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { GraphCanvas, type NodeInteraction } from "./graph-canvas";
import type { LayerAssignment, Layout, LayoutInput, LayoutView } from "./layout";
import { createLayoutEngine, layoutKey, type LayoutEngine } from "./layout-engine";
import { DEFAULT_LIMITS, isOverLimit, loadGraph, type GraphLimits, type RenderModel } from "./model";
import { NAVIGATION_KEYS, nextNode, readingOrder, type NavigationKey } from "./navigation";
import { AnalysisState, ContractError, DegradedView, DetailPanel, Legend } from "./panels";

let sharedEngine: LayoutEngine | null = null;
/** The engine used when none is passed: one worker and one in-memory cache per page. */
export function sharedLayoutEngine(): LayoutEngine {
  sharedEngine ??= createLayoutEngine();
  return sharedEngine;
}

export interface GraphViewProps {
  /** A GraphEnvelope (graph-contract). Untrusted: validated before anything is drawn. */
  readonly graph: unknown;
  /** hierarchy (dagre) or concentric (the design view's rings; needs `layers`). Default hierarchy. */
  readonly view?: LayoutView;
  readonly layers?: LayerAssignment;
  readonly limits?: Partial<GraphLimits>;
  readonly layoutEngine?: LayoutEngine;
  /** Accessible name of the graph region. */
  readonly label?: string;
  readonly className?: string;
  readonly onSelectionChange?: (nodeId: string | null) => void;
}

export function layoutInputOf(model: RenderModel, view: LayoutView, layers?: LayerAssignment): LayoutInput {
  const nodes = model.nodes.map((n) => n.id);
  if (view === "concentric") return { view, nodes, layers: layers ?? { order: [], layerOf: {} } };
  return { view, nodes, edges: model.edges.map((e) => [e.id, e.from, e.to] as const) };
}

export function GraphView(props: GraphViewProps): ReactNode {
  const loaded = useMemo(() => loadGraph(props.graph), [props.graph]);
  const label = props.label ?? "Graph";
  return (
    <section className={["kgraph", props.className].filter(Boolean).join(" ")} aria-label={label}>
      {loaded.ok ? <LoadedGraph {...props} model={loaded.model} /> : <ContractError issues={loaded.issues} />}
    </section>
  );
}

type State = { key: string; layout: Layout } | { key: string; error: string } | null;

function LoadedGraph(props: GraphViewProps & { model: RenderModel }): ReactNode {
  const { model } = props;
  const limits: GraphLimits = { ...DEFAULT_LIMITS, ...props.limits };
  const over = isOverLimit(model, limits);
  const view = props.view ?? "hierarchy";
  const engine = props.layoutEngine ?? sharedLayoutEngine();
  const input = useMemo(() => layoutInputOf(model, view, props.layers), [model, view, props.layers]);
  const key = useMemo(() => layoutKey(model.revision, view, input), [model.revision, view, input]);
  const [state, setState] = useState<State>(null);

  useEffect(() => {
    if (over || model.nodes.length === 0) return;
    let live = true;
    engine.layout(key, input).then(
      (layout) => live && setState({ key, layout }),
      (e: unknown) => live && setState({ key, error: e instanceof Error ? e.message : "layout failed" }),
    );
    return () => {
      live = false;
    };
  }, [engine, key, input, over, model.nodes.length]);

  return (
    <>
      <AnalysisState model={model} />
      {over ? (
        <DegradedView model={model} limits={limits} />
      ) : model.nodes.length === 0 ? (
        <p className="kgraph-empty">No nodes in this graph.</p>
      ) : state?.key !== key ? (
        <p className="kgraph-pending" role="status">{`Laying out ${model.nodes.length} nodes…`}</p>
      ) : "error" in state ? (
        <p className="kgraph-error" role="alert">{`The layout could not be computed (${state.error}).`}</p>
      ) : (
        <Interactive model={model} layout={state.layout} onSelectionChange={props.onSelectionChange} />
      )}
      {!over && model.nodes.length > 0 ? <Legend model={model} /> : null}
    </>
  );
}

function Interactive({ model, layout, onSelectionChange }: { model: RenderModel; layout: Layout; onSelectionChange: ((id: string | null) => void) | undefined }): ReactNode {
  const base = useId();
  const positions = useMemo(() => new Map(layout.positions.map(([id, x, y]) => [id, { x, y }])), [layout]);
  const order = useMemo(() => readingOrder(positions), [positions]);
  const indexOf = useMemo(() => new Map(model.nodes.map((n, i) => [n.id, i])), [model]);
  const domIdOf = useCallback((id: string) => `${base}-node-${indexOf.get(id) ?? "x"}`, [base, indexOf]);
  const panelId = `${base}-details`;

  const [activeId, setActiveId] = useState<string | null>(order[0] ?? null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusTarget, setFocusTarget] = useState<{ id: string; n: number } | null>(null);

  // a new graph: start again at the first node and close the panel
  useEffect(() => {
    setActiveId(order[0] ?? null);
    setSelectedId(null);
  }, [order]);

  // Move focus once per keyboard move (focusTarget.n). A re-render with an equal graph rebuilds domIdOf and re-runs
  // this effect; without the guard it would pull focus back from wherever the user has moved it since.
  const appliedFocus = useRef(0);
  useEffect(() => {
    if (!focusTarget || focusTarget.n === appliedFocus.current) return;
    const el = document.getElementById(domIdOf(focusTarget.id));
    if (!el) return; // not drawn yet: try again when the node ids change
    appliedFocus.current = focusTarget.n;
    el.focus();
  }, [focusTarget, domIdOf]);

  const select = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      onSelectionChange?.(id);
    },
    [onSelectionChange],
  );

  const interaction = useMemo<NodeInteraction>(
    () => ({
      activeId,
      selectedId,
      domIdOf,
      panelId,
      onFocus: (id) => setActiveId(id),
      onSelect: (id) => {
        setActiveId(id);
        select(selectedId === id ? null : id);
      },
      onKeyDown: (event: KeyboardEvent<HTMLButtonElement>, id) => {
        if (event.key === "Escape" && selectedId !== null) {
          event.preventDefault();
          select(null);
          return;
        }
        if (!(NAVIGATION_KEYS as readonly string[]).includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        const next = nextNode(id, event.key as NavigationKey, order, positions);
        if (next !== null) {
          setActiveId(next);
          setFocusTarget((f) => ({ id: next, n: (f?.n ?? 0) + 1 }));
        }
      },
    }),
    [activeId, selectedId, domIdOf, panelId, order, positions, select],
  );

  const selected = selectedId === null ? undefined : model.byId.get(selectedId);
  return (
    <div className="kgraph-body">
      <p className="kgraph-help" id={`${base}-help`}>
        Keyboard: Tab to the graph, arrow keys to move between nodes (Right/Left visit every node in reading order),
        Home/End for the first/last node, Enter or Space to open the details, Escape to close them.
      </p>
      <div className="kgraph-main">
      <div role="group" aria-describedby={`${base}-help`} aria-label={`${model.nodes.length} nodes`} className="kgraph-group">
        <ReactFlowProvider>
          <GraphCanvas model={model} layout={layout} interaction={interaction} revealId={focusTarget?.id ?? null} />
        </ReactFlowProvider>
      </div>
      {selected ? (
        <DetailPanel
          id={panelId}
          model={model}
          node={selected}
          onClose={() => {
            const back = selected.id;
            select(null);
            setFocusTarget((f) => ({ id: back, n: (f?.n ?? 0) + 1 }));
          }}
        />
      ) : null}
      </div>
    </div>
  );
}
