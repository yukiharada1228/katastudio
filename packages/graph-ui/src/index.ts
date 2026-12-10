// @katastudio/graph-ui: the Studio's read-only graph view (E20-01). PolyForm Noncommercial (LICENSING.md, Studio).
export { GraphView, layoutInputOf, sharedLayoutEngine, type GraphViewProps } from "./graph-view";
export {
  DEFAULT_LIMITS,
  KIND_LABELS,
  isOverLimit,
  loadGraph,
  toRenderModel,
  type GraphLimits,
  type LoadResult,
  type RenderEdge,
  type RenderModel,
  type RenderNode,
} from "./model";
export { HIERARCHY_OPTIONS, NODE_HEIGHT, NODE_WIDTH, computeLayout, type LayerAssignment, type Layout, type LayoutInput, type LayoutView } from "./layout";
export { createLayoutEngine, defaultCreateWorker, fingerprint, layoutKey, type LayoutEngine, type LayoutEngineOptions } from "./layout-engine";
export { handleLayoutMessage, isLayoutRequest, type LayoutRequest, type LayoutResponse } from "./layout-protocol";
export { NAVIGATION_KEYS, nextNode, readingOrder, type NavigationKey } from "./navigation";
