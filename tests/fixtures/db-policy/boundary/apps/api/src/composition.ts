// Composition root (positive): the only place that imports drizzle-orm/d1.
import { drizzle } from 'drizzle-orm/d1';
import type { Bindings } from './bindings.ts';

export function createDb(env: Bindings) {
  return drizzle(env.DB);
}
export type Db = ReturnType<typeof createDb>;
