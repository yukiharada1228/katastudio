// Messages between the main thread and the layout worker. Kept apart from the worker entry so that it can be tested
// without a Worker.
import { computeLayout, type Layout, type LayoutInput } from "./layout";

export interface LayoutRequest {
  readonly seq: number;
  readonly input: LayoutInput;
}

export type LayoutResponse =
  | { readonly seq: number; readonly ok: true; readonly layout: Layout }
  | { readonly seq: number; readonly ok: false; readonly message: string };

const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/** Checks the shape of a request (structured-cloned data from this package's own engine). */
export function isLayoutRequest(v: unknown): v is LayoutRequest {
  if (v === null || typeof v !== "object") return false;
  const { seq, input } = v as { seq?: unknown; input?: unknown };
  if (typeof seq !== "number" || input === null || typeof input !== "object") return false;
  const i = input as { view?: unknown; nodes?: unknown; edges?: unknown; layers?: unknown };
  if (!isStringArray(i.nodes)) return false;
  if (i.view === "hierarchy")
    return Array.isArray(i.edges) && i.edges.every((e) => Array.isArray(e) && e.length === 3 && isStringArray(e));
  if (i.view === "concentric") {
    const l = i.layers as { order?: unknown; layerOf?: unknown } | null | undefined;
    return (
      l !== null && typeof l === "object" && isStringArray(l.order) && l.layerOf !== null && typeof l.layerOf === "object" &&
      Object.values(l.layerOf).every((x) => typeof x === "string")
    );
  }
  return false;
}

export function handleLayoutMessage(data: unknown): LayoutResponse {
  const seq = data !== null && typeof data === "object" && typeof (data as { seq?: unknown }).seq === "number" ? (data as { seq: number }).seq : -1;
  if (!isLayoutRequest(data)) return { seq, ok: false, message: "malformed layout request" };
  try {
    return { seq, ok: true, layout: computeLayout(data.input) };
  } catch (err) {
    return { seq, ok: false, message: err instanceof Error ? err.message : "layout failed" };
  }
}
