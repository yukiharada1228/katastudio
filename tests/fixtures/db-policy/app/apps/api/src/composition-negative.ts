// Negative fixture: a composition root that runs queries (configured as a composition root by the test).
import { drizzle } from 'drizzle-orm/d1';
import { eq } from 'drizzle-orm'; // expect: db-policy/composition-query
import type { Bindings } from './bindings.ts';
import { users } from '../../../packages/modules/users/adapters/schema.ts';

export async function queriesInTheRoot(env: Bindings) {
  const db = drizzle(env.DB);
  await db.select().from(users).where(eq(users.id, 'x')); // expect: db-policy/composition-query
  const { insert } = db; // expect: db-policy/composition-query
  void insert;
  await env.DB.prepare('SELECT 1').all(); // expect: db-policy/d1-binding-access
  return db;
}
