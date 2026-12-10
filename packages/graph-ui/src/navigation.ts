// Keyboard navigation over laid-out nodes (pure functions; the view wires them to key events).
//   ArrowRight / ArrowLeft: next / previous node in reading order (rows top to bottom, left to right). Repeating
//                           ArrowRight from the first node visits every node, so every node is reachable.
//   ArrowDown / ArrowUp:    the nearest node in the next row below / above (smallest horizontal distance).
//   Home / End:             first / last node in reading order.
// Positions are the deterministic layout's, so the order is deterministic too.

export type NavigationKey = "ArrowRight" | "ArrowLeft" | "ArrowDown" | "ArrowUp" | "Home" | "End";
export const NAVIGATION_KEYS: readonly NavigationKey[] = ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"];

export type Point = { readonly x: number; readonly y: number };

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Node ids in reading order: by y, then x, then id. */
export function readingOrder(positions: ReadonlyMap<string, Point>): string[] {
  return [...positions.entries()]
    .sort(([ia, a], [ib, b]) => a.y - b.y || a.x - b.x || cmp(ia, ib))
    .map(([id]) => id);
}

/** The node to move to, or the current one when there is nowhere to go. With no current node: the first node. */
export function nextNode(current: string | null, key: NavigationKey, order: readonly string[], positions: ReadonlyMap<string, Point>): string | null {
  if (order.length === 0) return null;
  const first = order[0] ?? null;
  const last = order[order.length - 1] ?? null;
  if (key === "Home") return first;
  if (key === "End") return last;
  const i = current === null ? -1 : order.indexOf(current);
  if (i < 0) return first;
  if (key === "ArrowRight") return order[Math.min(i + 1, order.length - 1)] ?? current;
  if (key === "ArrowLeft") return order[Math.max(i - 1, 0)] ?? current;
  const here = positions.get(current as string);
  if (!here) return current;
  const down = key === "ArrowDown";
  let rowY: number | null = null;
  for (const p of positions.values()) {
    if (down ? p.y > here.y : p.y < here.y) {
      if (rowY === null || (down ? p.y < rowY : p.y > rowY)) rowY = p.y;
    }
  }
  if (rowY === null) return current;
  let best: string | null = null;
  let bestDx = Infinity;
  for (const id of order) {
    const p = positions.get(id);
    if (!p || p.y !== rowY) continue;
    const dx = Math.abs(p.x - here.x);
    if (dx < bestDx) {
      bestDx = dx;
      best = id;
    }
  }
  return best ?? current;
}
