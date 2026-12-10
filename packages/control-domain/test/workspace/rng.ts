// Seeded PRNG (mulberry32) for property tests: deterministic, no extra dependency. A failure message carries the
// seed, so a failing sequence is reproduced by running that seed alone.
export interface Rng {
  next(): number;
  int(maxExclusive: number): number;
  pick<T>(items: readonly T[]): T;
  chance(p: number): boolean;
}

export function rng(seed: number): Rng {
  let a = seed >>> 0;
  const next = (): number => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number): number => Math.floor(next() * n);
  return {
    next,
    int,
    pick: <T>(items: readonly T[]): T => {
      const v = items[int(items.length)];
      if (v === undefined) throw new Error('pick from empty list');
      return v;
    },
    chance: (p: number) => next() < p,
  };
}
