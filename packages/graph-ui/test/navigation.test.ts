// Keyboard navigation order (E20-01-AT03 at the logic level): every node is reachable with ArrowRight from the first
// node, for every fixture graph and the 300-node graph.
import { describe, expect, it } from "vitest";
import { computeLayout, layoutInputOf, loadGraph, nextNode, readingOrder, type NavigationKey } from "../src/index";
import { envelopeFixtures } from "./fixtures";
import { syntheticEnvelope } from "./synthetic";

function positionsOf(envelope: unknown): Map<string, { x: number; y: number }> {
  const r = loadGraph(envelope);
  if (!r.ok) throw new Error("invalid fixture");
  return new Map(computeLayout(layoutInputOf(r.model, "hierarchy")).positions.map(([id, x, y]) => [id, { x, y }]));
}

function walk(start: string | null, key: NavigationKey, order: string[], pos: Map<string, { x: number; y: number }>): string[] {
  const seen: string[] = [];
  let cur = start;
  for (let i = 0; i < order.length + 2; i++) {
    if (cur !== null && seen[seen.length - 1] !== cur) seen.push(cur);
    cur = nextNode(cur, key, order, pos);
  }
  return seen;
}

const graphs = [...envelopeFixtures().map((f) => [f.name, f.envelope] as const), ["synthetic-300", syntheticEnvelope(290, { isolated: 10 })] as const];

describe("keyboard navigation", () => {
  it.each(graphs)("reaches every node of %s with ArrowRight, and back with ArrowLeft", (_name, envelope) => {
    const pos = positionsOf(envelope);
    const order = readingOrder(pos);
    expect(new Set(order).size).toBe(pos.size);
    const forward = walk(nextNode(null, "Home", order, pos), "ArrowRight", order, pos);
    expect(forward).toEqual(order);
    const back = walk(nextNode(null, "End", order, pos), "ArrowLeft", order, pos);
    expect(back).toEqual([...order].reverse());
  });

  it("moves to the nearest node of the next row with ArrowDown / ArrowUp and stops at the edges", () => {
    const pos = new Map([
      ["a", { x: 0, y: 0 }],
      ["b", { x: 300, y: 0 }],
      ["c", { x: 280, y: 100 }],
      ["d", { x: -20, y: 100 }],
      ["e", { x: 0, y: 250 }],
    ]);
    const order = readingOrder(pos);
    expect(order).toEqual(["a", "b", "d", "c", "e"]);
    expect(nextNode("b", "ArrowDown", order, pos)).toBe("c");
    expect(nextNode("a", "ArrowDown", order, pos)).toBe("d");
    expect(nextNode("c", "ArrowDown", order, pos)).toBe("e");
    expect(nextNode("e", "ArrowDown", order, pos)).toBe("e");
    expect(nextNode("c", "ArrowUp", order, pos)).toBe("b");
    expect(nextNode("a", "ArrowUp", order, pos)).toBe("a");
    expect(nextNode(null, "ArrowDown", order, pos)).toBe("a");
    expect(nextNode("e", "Home", order, pos)).toBe("a");
    expect(nextNode("a", "End", order, pos)).toBe("e");
  });

  it("has nowhere to go in an empty graph", () => {
    expect(nextNode(null, "Home", [], new Map())).toBeNull();
  });
});
