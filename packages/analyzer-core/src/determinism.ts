// Visit-order determinism checks, ported from spikes/e13-03/run-all.mjs (E13-03 §7): the same input is processed
// with the files visited in sorted, reversed and seeded-shuffled order, and every output must be byte-identical.
import { createHash } from 'node:crypto';
import { compareStrings } from '@katastudio/graph-contract';

/** Small deterministic PRNG (mulberry32), so shuffled orders are reproducible from the seed. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffled<T>(items: readonly T[], seed: number): T[] {
  const next = seededRandom(seed);
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

export type VisitOrder = 'sorted' | 'reverse' | `shuffle:${number}`;

/** The order of run `i` (as in run-all.mjs): sorted, reverse, shuffle:<i>, sorted, reverse, ... */
export function visitOrderOf(i: number): VisitOrder {
  return i % 3 === 0 ? 'sorted' : i % 3 === 1 ? 'reverse' : `shuffle:${i}`;
}

/** Arranges strings (file names or paths) in the given order. */
export function arrange(items: readonly string[], order: VisitOrder): string[] {
  const sorted = [...items].sort(compareStrings);
  if (order === 'sorted') return sorted;
  if (order === 'reverse') return sorted.reverse();
  return shuffled(sorted, Number(order.slice('shuffle:'.length)));
}

export interface DeterminismReport {
  runs: number;
  orders: VisitOrder[];
  /** sha256 hex of each run's output. */
  hashes: string[];
  identical: boolean;
  /** Output of the first run. */
  output: string;
}

/**
 * Runs `produce` `runs` times (default 10) with the visit orders of `visitOrderOf` and compares the outputs.
 * `produce` must do the whole analysis from scratch each time (no cache shared between runs).
 */
export function checkVisitOrderDeterminism(produce: (order: VisitOrder, run: number) => string, runs = 10): DeterminismReport {
  if (runs < 3) throw new Error('use at least 3 runs (sorted, reverse and one shuffle)');
  const orders: VisitOrder[] = [];
  const hashes: string[] = [];
  let output = '';
  for (let i = 0; i < runs; i++) {
    const order = visitOrderOf(i);
    const out = produce(order, i);
    if (i === 0) output = out;
    orders.push(order);
    hashes.push(createHash('sha256').update(out, 'utf8').digest('hex'));
  }
  return { runs, orders, hashes, identical: new Set(hashes).size === 1, output };
}
