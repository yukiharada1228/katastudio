// Runs layouts in a Web Worker and keeps the results in memory only (never in storage), keyed by the envelope's
// revision, the view and a fingerprint of the drawn IDs. The fingerprint is needed because several analyzers report
// envelopes of the same revision (e.g. analyzer-ts imports and analyzer-db for one working tree), and the design view
// also depends on the layer classification. Without Worker support (tests, old runtimes) or when the worker fails,
// the same computeLayout runs on the main thread, so the result is identical either way.
import { computeLayout, type Layout, type LayoutInput, type LayoutView } from "./layout";
import type { LayoutRequest, LayoutResponse } from "./layout-protocol";

export interface LayoutEngine {
  layout(key: string, input: LayoutInput): Promise<Layout>;
  /** Number of cached layouts (for tests). */
  readonly size: number;
  dispose(): void;
}

export interface LayoutEngineOptions {
  /** Creates the worker; null runs layouts on the main thread. Default: the bundled layout.worker.ts if supported. */
  readonly createWorker?: () => Worker | null;
  /** Cached layouts kept (least recently used dropped first). Default 16. */
  readonly cacheSize?: number;
}

export function defaultCreateWorker(): Worker | null {
  if (typeof Worker === "undefined") return null;
  try {
    return new Worker(new URL("./layout.worker.ts", import.meta.url), { type: "module" });
  } catch {
    return null;
  }
}

/** FNV-1a (32-bit) over the strings, separated by a byte that IDs cannot contain. Not a security hash. */
export function fingerprint(parts: Iterable<string>): string {
  let h = 0x811c9dc5;
  for (const s of parts) {
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    h ^= 0x1f; // a control character, percent-encoded in contract IDs
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

export function layoutKey(revision: string, view: LayoutView, input: LayoutInput): string {
  const parts: string[] = [...input.nodes];
  if (input.view === "hierarchy") for (const e of input.edges) parts.push(e[0]);
  else {
    parts.push("\u0001", ...input.layers.order, "\u0001");
    for (const id of input.nodes) parts.push(input.layers.layerOf[id] ?? "");
  }
  return `${revision}|${view}|${input.nodes.length}|${fingerprint(parts)}`;
}

export function createLayoutEngine(options: LayoutEngineOptions = {}): LayoutEngine {
  const cacheSize = options.cacheSize ?? 16;
  const cache = new Map<string, Promise<Layout>>();
  const pending = new Map<number, { resolve: (l: Layout) => void; reject: (e: Error) => void; input: LayoutInput }>();
  let seq = 0;
  let worker: Worker | null | undefined;

  const failWorker = (): void => {
    // fall back to the main thread for this and every later request
    worker?.terminate();
    worker = null;
    for (const [, p] of pending) {
      try {
        p.resolve(computeLayout(p.input));
      } catch (e) {
        p.reject(e instanceof Error ? e : new Error("layout failed"));
      }
    }
    pending.clear();
  };

  const getWorker = (): Worker | null => {
    if (worker !== undefined) return worker;
    worker = (options.createWorker ?? defaultCreateWorker)();
    if (worker) {
      worker.onmessage = (event: MessageEvent<LayoutResponse>) => {
        const r = event.data;
        const p = pending.get(r.seq);
        if (!p) return;
        pending.delete(r.seq);
        if (r.ok) p.resolve(r.layout);
        else p.reject(new Error(r.message));
      };
      worker.onerror = (event) => {
        event.preventDefault();
        failWorker();
      };
    }
    return worker;
  };

  const run = (input: LayoutInput): Promise<Layout> => {
    const w = getWorker();
    if (!w) return Promise.resolve().then(() => computeLayout(input));
    return new Promise<Layout>((resolve, reject) => {
      const n = ++seq;
      pending.set(n, { resolve, reject, input });
      const request: LayoutRequest = { seq: n, input };
      w.postMessage(request);
    });
  };

  return {
    layout(key, input) {
      const hit = cache.get(key);
      if (hit) {
        cache.delete(key);
        cache.set(key, hit);
        return hit;
      }
      const p = run(input);
      cache.set(key, p);
      p.catch(() => cache.delete(key));
      while (cache.size > cacheSize) {
        const oldest = cache.keys().next().value;
        if (oldest === undefined) break;
        cache.delete(oldest);
      }
      return p;
    },
    get size() {
      return cache.size;
    },
    dispose() {
      worker?.terminate();
      worker = null;
      cache.clear();
      for (const [, p] of pending) p.reject(new Error("layout engine disposed"));
      pending.clear();
    },
  };
}
