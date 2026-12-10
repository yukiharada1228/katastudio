// Negative fixture: forbidden APIs. Each `expect:` marker names the ruleId(s) reported on that line.
import { sql } from 'drizzle-orm';
import type { Db } from '../../../../apps/api/src/composition.ts';
import type { Bindings as Env } from '../../../../apps/api/src/bindings.ts';
import { users } from './schema.ts';

export async function forbidden(db: Db, env: Env, name: string) {
  await env.DB.prepare('DELETE FROM users').run(); // expect: db-policy/d1-binding-access
  await env.DB.exec('DROP TABLE users'); // expect: db-policy/d1-binding-access
  await env.DB.batch([]); // expect: db-policy/d1-binding-access
  await db.transaction(async () => {}); // expect: db-policy/db-forbidden-member
  await db.run(sql`DELETE FROM ${users}`); // expect: db-policy/db-forbidden-member db-policy/sql-statement db-policy/sql-interpolation
  await db.all('SELECT * FROM users'); // expect: db-policy/db-forbidden-member
  await db.get(sql`SELECT 1`); // expect: db-policy/db-forbidden-member db-policy/sql-statement
  await db.values(sql`SELECT 1`); // expect: db-policy/db-forbidden-member db-policy/sql-statement
  const client = db.$client; // expect: db-policy/db-forbidden-member
  void client;
  const raw = sql.raw(`name = '${name}'`); // expect: db-policy/sql-helper
  const ident = sql.identifier(name); // expect: db-policy/sql-helper
  void raw;
  void ident;
}
