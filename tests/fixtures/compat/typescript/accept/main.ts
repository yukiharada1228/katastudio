import { area, UNIT } from './shape.ts';
import type { Shape } from './shape.ts';

const shapes: readonly Shape[] = [{ kind: 'circle', r: 1 }, { kind: 'square', side: 3 }];
const optional: { note?: string } = {};
console.log(JSON.stringify({ areas: shapes.map(area), units: UNIT, note: optional.note ?? null }));
