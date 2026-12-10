// @vitest-environment jsdom
// GraphView in a DOM (jsdom + React Flow): E20-01-AT01 (same envelope drawn twice -> same node coordinates), AT02 (300
// nodes drawn within the budget; above the limit a degraded summary), AT03 (keyboard only: every node reachable, the
// detail panel opens), the test plan's edge/failure/security cases, and axe on each state.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axe from "axe-core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { GraphView, computeLayout, createLayoutEngine, layoutInputOf, loadGraph, type LayoutEngine } from "../src/index";
import { installReactFlowDomStubs } from "./dom";
import { envelopeFixtures } from "./fixtures";
import { syntheticEnvelope } from "./synthetic";

beforeAll(installReactFlowDomStubs);
afterEach(cleanup);

const fixtures = new Map(envelopeFixtures().map((f) => [f.name, f.envelope]));
const fixture = (name: string): Record<string, unknown> => {
  const f = fixtures.get(name);
  if (!f) throw new Error(`no fixture ${name}`);
  return structuredClone(f) as Record<string, unknown>;
};

const mainThread = (): LayoutEngine => createLayoutEngine({ createWorker: () => null });

/** Waits until the layout is done and React Flow has drawn every node (it commits nodes after its own effects). */
async function drawn(container: HTMLElement, expected: number): Promise<HTMLButtonElement[]> {
  await waitFor(() => {
    expect(container.querySelector(".kgraph-pending")).toBeNull();
    expect(container.querySelectorAll("button.kgraph-node")).toHaveLength(expected);
  }, { timeout: 15_000 });
  return [...container.querySelectorAll<HTMLButtonElement>("button.kgraph-node")];
}

const nodeCount = (env: Record<string, unknown>): number => (env.nodes as unknown[]).length;

/** Node id -> [x, y] of the translate() of its React Flow wrapper, as drawn. */
function drawnPositions(container: HTMLElement): Map<string, [number, number]> {
  const out = new Map<string, [number, number]>();
  for (const el of container.querySelectorAll<HTMLElement>(".react-flow__node")) {
    const id = el.getAttribute("data-id");
    const m = /^translate\((-?[\d.]+)px(?:,\s*(-?[\d.]+)px)?\)$/.exec(el.style.transform);
    if (id !== null && m) out.set(id, [Number(m[1]), Number(m[2] ?? 0)]);
  }
  return out;
}

async function expectNoAxeViolations(container: HTMLElement): Promise<void> {
  // color-contrast needs real layout and canvas; jsdom has neither (the rule would only report "incomplete")
  const result = await axe.run(container, { resultTypes: ["violations"], rules: { "color-contrast": { enabled: false } } });
  expect(result.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

describe("drawing fixture graphs", () => {
  it("draws every node of a fixture graph as a button with its kind and label", async () => {
    const env = fixture("type-only-import/analyzer-ts.imports");
    const { container } = render(<GraphView graph={env} layoutEngine={mainThread()} label="Imports" />);
    const nodes = await drawn(container, nodeCount(env));
    expect(nodes).toHaveLength((env.nodes as unknown[]).length);
    expect(screen.getByRole("button", { name: "File src/user.ts" })).toBeTruthy();
    expect(container.querySelectorAll(".react-flow__edge").length).toBe((env.edges as unknown[]).length);
    expect(container.querySelectorAll(".kgraph-edge-type-only").length).toBeGreaterThan(0);
    expect(within(screen.getByRole("region", { name: "Legend" })).getByText(/Dashed arrow: type-only import/)).toBeTruthy();
    await expectNoAxeViolations(container);
  });

  it("E20-01-AT01: the same GraphEnvelope drawn twice gets the same node coordinates (the deterministic layout's)", async () => {
    const env = fixture("composite-fk/analyzer-db.graph");
    const first = render(<GraphView graph={env} layoutEngine={mainThread()} />);
    await drawn(first.container, nodeCount(env));
    const a = drawnPositions(first.container);
    first.unmount();
    const second = render(<GraphView graph={structuredClone(env)} layoutEngine={mainThread()} />);
    await drawn(second.container, nodeCount(env));
    const b = drawnPositions(second.container);
    expect(a.size).toBe((env.nodes as unknown[]).length);
    expect(b).toEqual(a);
    const r = loadGraph(env);
    if (!r.ok) throw new Error("fixture invalid");
    for (const [id, x, y] of computeLayout(layoutInputOf(r.model, "hierarchy")).positions) expect(a.get(id)).toEqual([x, y]);
  });

  it("marks partial, stale and unverified results in words", async () => {
    const env = { ...fixture("huge-file/analyzer-ts.imports"), stale: true };
    const { container } = render(<GraphView graph={env} layoutEngine={mainThread()} />);
    await drawn(container, nodeCount(env));
    const state = container.querySelector(".kgraph-state") as HTMLElement;
    expect(within(state).getByText(/^Partial result: 1 of 2 files analyzed/)).toBeTruthy();
    expect(within(state).getByText(/^Stale: a newer revision exists/)).toBeTruthy();
    expect(within(state).getByText(/^Not verified/)).toBeTruthy();
    await expectNoAxeViolations(container);
  });

  it("shows unresolved / unknown / ambiguous relations as counts and details, never as arrows", async () => {
    const env = fixture("dynamic-import/analyzer-ts.imports");
    const r = loadGraph(env);
    if (!r.ok) throw new Error("fixture invalid");
    const { container } = render(<GraphView graph={env} layoutEngine={mainThread()} />);
    await drawn(container, nodeCount(env));
    expect(container.querySelectorAll(".react-flow__edge").length).toBe(r.model.edges.length);
    const withNotDrawn = r.model.nodes.find((n) => n.notDrawn.unresolved + n.notDrawn.unknown + n.notDrawn.ambiguous > 0);
    expect(withNotDrawn).toBeDefined();
    if (withNotDrawn) {
      const button = container.querySelector<HTMLButtonElement>(`[data-node-id="${CSS.escape(withNotDrawn.id)}"]`);
      expect(button?.textContent).toMatch(/\(not drawn: \d+ (unresolved|unknown|ambiguous)/);
      act(() => button?.click());
      expect(screen.getByRole("complementary").querySelector('[data-status]:not([data-status="resolved"])')).not.toBeNull();
    }
  });
});

describe("edge cases and failures", () => {
  it("shows 'no nodes' for an empty graph and computes no layout", async () => {
    const engine = mainThread();
    const spy = vi.spyOn(engine, "layout");
    render(<GraphView graph={fixture("python-optional/analyzer-python.graph")} layoutEngine={engine} />);
    expect(await screen.findByText("No nodes in this graph.")).toBeTruthy();
    expect(spy).not.toHaveBeenCalled();
  });

  it("draws isolated nodes (no relations)", async () => {
    const env = syntheticEnvelope(3, { isolated: 2 });
    const { container } = render(<GraphView graph={env} layoutEngine={mainThread()} />);
    expect(await drawn(container, 5)).toHaveLength(5);
  });

  it("does not draw data that violates the contract and shows an error instead", async () => {
    const env = fixture("import-cycle/analyzer-ts.imports");
    const nodes = env.nodes as Record<string, unknown>[];
    nodes[0] = { ...nodes[0], position: { x: 10, y: 20 } }; // layout coordinates are not part of the contract (ADR-014)
    const engine = mainThread();
    const spy = vi.spyOn(engine, "layout");
    const { container } = render(<GraphView graph={env} layoutEngine={engine} />);
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toMatch(/not drawn: the data does not satisfy the graph contract/);
    expect(alert.textContent).toMatch(/unknown-field at nodes\.0/);
    expect(container.querySelector(".react-flow")).toBeNull();
    expect(spy).not.toHaveBeenCalled();
    await expectNoAxeViolations(container);
  });

  it.each([null, "graph", 42, { schemaVersion: 99 }])("refuses %j", (input) => {
    render(<GraphView graph={input} layoutEngine={mainThread()} />);
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("shows a layout failure as an error", async () => {
    const engine: LayoutEngine = { layout: () => Promise.reject(new Error("worker gone")), size: 0, dispose() {} };
    render(<GraphView graph={fixture("import-cycle/analyzer-ts.imports")} layoutEngine={engine} />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/layout could not be computed \(worker gone\)/);
  });
});

describe("security", () => {
  const CANARY = "kata-canary-7f3e9c1d";

  it("does not echo input values of a rejected envelope (only issue codes and paths)", () => {
    const env = fixture("import-cycle/analyzer-ts.imports");
    (env.nodes as Record<string, unknown>[])[0] = { ...(env.nodes as Record<string, unknown>[])[0], label: `<img src=x onerror=alert(1)> ${CANARY}\u0000` };
    const { container } = render(<GraphView graph={env} layoutEngine={mainThread()} />);
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(container.innerHTML).not.toContain(CANARY);
    expect(container.querySelector("img")).toBeNull();
  });

  it("renders labels as text, writes nothing to browser storage and logs nothing", async () => {
    const env = fixture("import-cycle/analyzer-ts.imports");
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const log = vi.spyOn(console, "log");
    const warn = vi.spyOn(console, "warn");
    const error = vi.spyOn(console, "error");
    const { container } = render(<GraphView graph={env} layoutEngine={mainThread()} />);
    await drawn(container, nodeCount(env));
    act(() => container.querySelector<HTMLButtonElement>("button.kgraph-node")?.click());
    expect(setItem).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(container.querySelector("script, iframe, img")).toBeNull();
  });
});

describe("E20-01-AT02: a 300-node graph", () => {
  it("is drawn within the budget, and a graph above the limit gets the degraded summary", async () => {
    const env = syntheticEnvelope(290, { isolated: 10 });
    const t0 = performance.now();
    const { container, unmount } = render(<GraphView graph={env} layoutEngine={mainThread()} />);
    const nodes = await drawn(container, nodeCount(env));
    const ms = performance.now() - t0;
    console.info(`[E20-01-AT02] validate + layout + first render of ${nodes.length} nodes in jsdom: ${ms.toFixed(0)} ms`);
    expect(nodes).toHaveLength(300);
    expect(ms).toBeLessThan(10_000);
    expect(container.querySelector("[data-degraded]")).toBeNull();
    unmount();

    const engine = mainThread();
    const spy = vi.spyOn(engine, "layout");
    const big = render(<GraphView graph={syntheticEnvelope(501)} layoutEngine={engine} />);
    expect(big.container.querySelector("[data-degraded]")).not.toBeNull();
    expect(screen.getByRole("note").textContent).toMatch(/501 nodes .* above the drawing limit \(500 nodes, 2000 relations\)/);
    expect(big.container.querySelector(".react-flow")).toBeNull();
    expect(spy).not.toHaveBeenCalled();
    await expectNoAxeViolations(big.container);
    big.unmount();

    // the limit is configurable
    const small = render(<GraphView graph={env} limits={{ maxNodes: 100 }} layoutEngine={mainThread()} />);
    expect(small.container.querySelector("[data-degraded]")).not.toBeNull();
  });
});

describe("E20-01-AT03: keyboard only", () => {
  it("reaches every node and opens and closes the detail panel without a pointer", async () => {
    const env = fixture("reservation-domain/analyzer-ts.imports");
    const { container } = render(<GraphView graph={env} layoutEngine={mainThread()} />);
    const nodes = await drawn(container, nodeCount(env));
    // one tab stop for the whole graph
    const tabbable = nodes.filter((b) => b.tabIndex === 0);
    expect(tabbable).toHaveLength(1);
    act(() => tabbable[0]?.focus());
    const visited = new Set<string>();
    for (let i = 0; i < nodes.length + 2; i++) {
      const el = document.activeElement as HTMLElement;
      expect(el.classList.contains("kgraph-node")).toBe(true);
      visited.add(el.getAttribute("data-node-id") ?? "");
      expect(el.tabIndex).toBe(0);
      fireEvent.keyDown(el, { key: "ArrowRight" });
    }
    expect(visited.size).toBe(nodes.length);

    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "Home" });
    const first = document.activeElement as HTMLButtonElement;
    // Enter / Space on a button activates it (the browser turns them into a click)
    act(() => first.click());
    const panel = screen.getByRole("complementary");
    expect(first.getAttribute("aria-expanded")).toBe("true");
    expect(first.getAttribute("aria-controls")).toBe(panel.id);
    expect(within(panel).getByRole("heading", { level: 2 }).textContent).toBe(first.title);
    expect(document.activeElement).toBe(within(panel).getByRole("heading", { level: 2 }));
    expect(within(panel).getByText("Evidence")).toBeTruthy();
    await expectNoAxeViolations(container);

    fireEvent.keyDown(panel, { key: "Escape" });
    expect(screen.queryByRole("complementary")).toBeNull();
    expect(document.activeElement).toBe(first);
    expect(first.getAttribute("aria-expanded")).toBe("false");
  });

  it("does not pull focus back into the graph when it is re-rendered with an equal envelope", async () => {
    const env = fixture("reservation-domain/analyzer-ts.imports");
    const { container, rerender } = render(
      <>
        <GraphView graph={env} layoutEngine={mainThread()} />
        <input aria-label="outside" />
      </>,
    );
    const nodes = await drawn(container, nodeCount(env));
    act(() => nodes.find((b) => b.tabIndex === 0)?.focus());
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowRight" });
    expect((document.activeElement as HTMLElement).classList.contains("kgraph-node")).toBe(true);
    const outside = screen.getByLabelText("outside");
    act(() => outside.focus());
    expect(document.activeElement).toBe(outside);
    for (let i = 0; i < 2; i++) {
      rerender(
        <>
          <GraphView graph={structuredClone(env)} layoutEngine={mainThread()} />
          <input aria-label="outside" />
        </>,
      );
      await drawn(container, nodeCount(env));
      expect(document.activeElement).toBe(outside);
    }
    // keyboard moves inside the graph still move focus after the refresh
    const active = container.querySelector<HTMLButtonElement>("button.kgraph-node[tabindex='0']");
    act(() => active?.focus());
    const before = document.activeElement;
    fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowRight" });
    expect(document.activeElement).not.toBe(before);
    expect((document.activeElement as HTMLElement).classList.contains("kgraph-node")).toBe(true);
  });

  it("reaches all 300 nodes of the large graph", async () => {
    const { container } = render(<GraphView graph={syntheticEnvelope(290, { isolated: 10 })} layoutEngine={mainThread()} />);
    const nodes = await drawn(container, 300);
    act(() => nodes.find((b) => b.tabIndex === 0)?.focus());
    const visited = new Set<string>();
    for (let i = 0; i < nodes.length; i++) {
      visited.add((document.activeElement as HTMLElement).getAttribute("data-node-id") ?? "");
      fireEvent.keyDown(document.activeElement as HTMLElement, { key: "ArrowRight" });
    }
    expect(visited.size).toBe(300);
  });
});
