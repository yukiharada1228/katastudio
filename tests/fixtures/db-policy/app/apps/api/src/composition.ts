// Positive fixture: the composition root passes the binding to drizzle() and nothing else.
import { drizzle } from 'drizzle-orm/d1';
import type { Bindings } from './bindings.ts';

export function createDb(env: Bindings) {
  return drizzle(env.DB);
}
export type Db = ReturnType<typeof createDb>;
