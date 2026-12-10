import { drizzle } from 'drizzle-orm/d1';
import type { Env } from '../env.ts';

// composition root: binding injection only
export function createDb(env: Env) {
  return drizzle(env.DB);
}
export type Db = ReturnType<typeof createDb>;
