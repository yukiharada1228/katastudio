// Compat fixture (E38-07): the TypeScript subset the repository relies on. Scripts and tests run as .ts files through
// Node's type stripping (no build step), so the pinned compiler must accept this and Node must run it unchanged.
export type Shape = { kind: 'circle'; r: number } | { kind: 'square'; side: number };

export const UNIT = { circle: 'r', square: 'side' } as const satisfies Record<Shape['kind'], string>;

export function area(s: Shape): number {
  switch (s.kind) {
    case 'circle':
      return Math.round(Math.PI * s.r * s.r * 100) / 100;
    case 'square':
      return s.side * s.side;
  }
}
