// Deterministic layout (E20-01-AT01 at the layout level): golden positions for every GraphEnvelope golden of the
// analyzer fixtures, the same positions for shuffled input, no overlapping boxes, the worker protocol and the
// in-memory cache. Update the goldens with UPDATE_GOLDEN=1 (review the diff: a change moves nodes on screen).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  NODE_HEIGHT,
  NODE_WIDTH,
  computeLayout,
  createLayoutEngine,
  handleLayoutMessage,
  layoutInputOf,
  layoutKey,
  loadGraph,
  type Layout,
  type LayoutInput,
  type RenderModel,
} from "../src/index";
import { architectureLayers, envelopeFixtures } from "./fixtures";
import { syntheticEnvelope } from "./synthetic";

const GOLDEN_DIR = join(import.meta.dirname, "golden");
const UPDATE = process.env.UPDATE_GOLDEN === "1";

function modelOf(envelope: unknown): RenderModel {
  const r = loadGraph(envelope);
  if (!r.ok) throw new Error(`fixture violates the contract: ${JSON.stringify(r.issues.slice(0, 3))}`);
  return r.model;
}

function checkGolden(file: string, actual: Layout): void {
  const path = join(GOLDEN_DIR, file);
  const text = `${JSON.stringify(actual, null, 2)}\n`;
  if (UPDATE || !existsSync(path)) {
    if (!UPDATE) throw new Error(`missing golden ${file} (run with UPDATE_GOLDEN=1)`);
    mkdirSync(GOLDEN_DIR, { recursive: true });
    writeFileSync(path, text);
  }
  expect(text).toBe(readFileSync(path, "utf8"));
}

/** A deterministic permutation (no Math.random in tests either). */
function shuffle<T>(xs: readonly T[], seed: number): T[] {
  const a = [...xs];
  let s = seed >>> 0;
  for (let i = a.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}

function shuffled(input: LayoutInput, seed: number): LayoutInput {
  return input.view === "hierarchy"
    ? { ...input, nodes: shuffle(input.nodes, seed), edges: shuffle(input.edges, seed + 1) }
    : { ...input, nodes: shuffle(input.nodes, seed) };
}

function expectNoOverlap(layout: Layout): void {
  const boxes = layout.positions;
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [, ax, ay] = boxes[i] as [string, number, number];
      const [, bx, by] = boxes[j] as [string, number, number];
      const overlap = ax < bx + NODE_WIDTH && bx < ax + NODE_WIDTH && ay < by + NODE_HEIGHT && by < ay + NODE_HEIGHT;
      expect(overlap, `${boxes[i]?.[0]} overlaps ${boxes[j]?.[0]}`).toBe(false);
    }
}

const fixtures = envelopeFixtures();

describe("fixture graphs", () => {
  it("finds the analyzer GraphEnvelope goldens and every one satisfies the contract", () => {
    expect(fixtures.length).toBeGreaterThanOrEqual(10);
    for (const f of fixtures) expect(loadGraph(f.envelope).ok, f.name).toBe(true);
  });

  it.each(fixtures.map((f) => [f.name, f.envelope] as const))("hierarchy layout of %s matches its golden and ignores input order", (name, envelope) => {
    const model = modelOf(envelope);
    const input = layoutInputOf(model, "hierarchy");
    const layout = computeLayout(input);
    checkGolden(`${name.replace("/", "__")}.hierarchy.json`, layout);
    expect(computeLayout(input)).toEqual(layout);
    for (const seed of [1, 2, 3]) expect(computeLayout(shuffled(input, seed))).toEqual(layout);
    expect(layout.positions.map((p) => p[0])).toEqual(model.nodes.map((n) => n.id));
    expectNoOverlap(layout);
  });

  const layered = fixtures.filter((f) => f.name.endsWith("/analyzer-ts.imports") && architectureLayers(f.name.split("/")[0] as string));
  it.each(layered.map((f) => [f.name, f.envelope] as const))("concentric (design) layout of %s from its architecture layers matches its golden", (name, envelope) => {
    const model = modelOf(envelope);
    const layers = architectureLayers(name.split("/")[0] as string);
    expect(layers).not.toBeNull();
    const input = layoutInputOf(model, "concentric", layers ?? undefined);
    const layout = computeLayout(input);
    checkGolden(`${name.replace("/", "__")}.concentric.json`, layout);
    for (const seed of [1, 2]) expect(computeLayout(shuffled(input, seed))).toEqual(layout);
    expectNoOverlap(layout);
  });
});

describe("edge cases", () => {
  it("lays out 0 nodes as an empty drawing", () => {
    expect(computeLayout({ view: "hierarchy", nodes: [], edges: [] })).toEqual({ positions: [], width: 0, height: 0 });
    expect(computeLayout({ view: "concentric", nodes: [], layers: { order: [], layerOf: {} } })).toEqual({ positions: [], width: 0, height: 0 });
  });

  it("places isolated nodes, self-loops and duplicate IDs without overlap", () => {
    const layout = computeLayout({ view: "hierarchy", nodes: ["c", "a", "b", "a"], edges: [["e1", "a", "a"], ["e2", "b", "x"]] });
    expect(layout.positions.map((p) => p[0])).toEqual(["a", "b", "c"]);
    expectNoOverlap(layout);
  });

  it("puts nodes without a known layer on the outer ring of the concentric view", () => {
    const layout = computeLayout({ view: "concentric", nodes: ["a", "b", "c", "d"], layers: { order: ["core", "app"], layerOf: { a: "core", b: "app", c: "app", d: "nope" } } });
    const pos = new Map(layout.positions.map(([id, x, y]) => [id, { x: x + NODE_WIDTH / 2, y: y + NODE_HEIGHT / 2 }]));
    const centre = pos.get("a") as { x: number; y: number };
    const r = (id: string) => Math.hypot((pos.get(id)?.x ?? 0) - centre.x, (pos.get(id)?.y ?? 0) - centre.y);
    expect(r("b")).toBeCloseTo(r("c"), 1);
    expect(r("d")).toBeGreaterThan(r("b"));
    expectNoOverlap(layout);
  });
});

describe("300-node graph (E20-01-AT02, layout part)", () => {
  it("lays out 300 nodes deterministically, without overlap, within the time budget", () => {
    const model = modelOf(syntheticEnvelope(290, { isolated: 10 }));
    expect(model.nodes.length).toBe(300);
    const input = layoutInputOf(model, "hierarchy");
    const t0 = performance.now();
    const layout = computeLayout(input);
    const ms = performance.now() - t0;
    console.log(`[E20-01-AT02] dagre layout of ${model.nodes.length} nodes / ${model.edges.length} edges: ${ms.toFixed(1)} ms`);
    expect(ms).toBeLessThan(5000);
    expect(computeLayout(shuffled(input, 7))).toEqual(layout);
    expectNoOverlap(layout);
  });
});

describe("worker protocol and engine", () => {
  const model = modelOf(syntheticEnvelope(20));
  const input = layoutInputOf(model, "hierarchy");

  it("answers a request with the same layout as the main thread and refuses malformed requests", () => {
    expect(handleLayoutMessage({ seq: 3, input })).toEqual({ seq: 3, ok: true, layout: computeLayout(input) });
    expect(handleLayoutMessage({ seq: 4, input: { view: "hierarchy", nodes: [1], edges: [] } })).toEqual({ seq: 4, ok: false, message: "malformed layout request" });
    expect(handleLayoutMessage({ seq: 5, input: { view: "eval", nodes: [] } }).ok).toBe(false);
    expect(handleLayoutMessage("x")).toEqual({ seq: -1, ok: false, message: "malformed layout request" });
  });

  it("runs layouts in the worker and caches them by revision, view and drawn IDs", async () => {
    const posted: unknown[] = [];
    const fake = {
      onmessage: null as ((e: MessageEvent) => void) | null,
      onerror: null as ((e: Event) => void) | null,
      postMessage(data: unknown) {
        posted.push(data);
        // structured clone, as across a real worker boundary
        const reply = handleLayoutMessage(structuredClone(data));
        queueMicrotask(() => this.onmessage?.({ data: structuredClone(reply) } as MessageEvent));
      },
      terminate() {},
    };
    const engine = createLayoutEngine({ createWorker: () => fake as unknown as Worker });
    const key = layoutKey(model.revision, "hierarchy", input);
    const a = await engine.layout(key, input);
    const b = await engine.layout(key, input);
    expect(a).toEqual(computeLayout(input));
    expect(b).toBe(a);
    expect(posted).toHaveLength(1);
    // same revision, other nodes (another analyzer's envelope of the same working tree): another key
    const other = layoutInputOf(modelOf(syntheticEnvelope(21)), "hierarchy");
    expect(layoutKey(model.revision, "hierarchy", other)).not.toBe(key);
    expect(layoutKey(model.revision, "concentric", layoutInputOf(model, "concentric"))).not.toBe(key);
    engine.dispose();
  });

  it("falls back to the main thread when the worker fails", async () => {
    const fake = {
      onmessage: null as ((e: MessageEvent) => void) | null,
      onerror: null as ((e: Event) => void) | null,
      postMessage() {
        queueMicrotask(() => this.onerror?.({ preventDefault() {} } as Event));
      },
      terminate() {},
    };
    const engine = createLayoutEngine({ createWorker: () => fake as unknown as Worker });
    await expect(engine.layout("k", input)).resolves.toEqual(computeLayout(input));
    await expect(engine.layout("k2", input)).resolves.toEqual(computeLayout(input));
    engine.dispose();
  });

  it("keeps at most cacheSize layouts in memory", async () => {
    const engine = createLayoutEngine({ createWorker: () => null, cacheSize: 2 });
    for (const k of ["a", "b", "c"]) await engine.layout(k, input);
    expect(engine.size).toBe(2);
    engine.dispose();
    expect(engine.size).toBe(0);
  });
});
