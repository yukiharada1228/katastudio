// Negative fixture: representative evasions (§9.1.1: alias, re-export, renamed import, computed access, wrapper).
import * as d from 'drizzle-orm';
import { sql as q } from 'drizzle-orm';
import { s2 } from './reexport.ts';
import type { Db } from '../../../../apps/api/src/composition.ts';
import type { Bindings as Env } from '../../../../apps/api/src/bindings.ts';

export async function evasions(db: Db, env: Env, key: string) {
  q`SELECT 1`; // expect: db-policy/sql-statement
  s2`DELETE FROM users`; // expect: db-policy/sql-statement db-policy/sql-bare-identifier
  d.sql`PRAGMA table_info(users)`; // expect: db-policy/sql-statement db-policy/sql-bare-identifier db-policy/sql-unsupported-function
  const tag = q; // expect: db-policy/sql-escape
  void tag;
  const wrap = (s: TemplateStringsArray, ...v: unknown[]) => q(s, ...v); // expect: db-policy/sql-escape
  void wrap;
  await db['transaction'](async () => {}); // expect: db-policy/db-forbidden-member
  await (db as any).transaction(async () => {}); // expect: db-policy/unresolved
  const m = db[key as 'select']; // expect: db-policy/unresolved
  void m;
  const { run, select } = db; // expect: db-policy/db-forbidden-member
  void run;
  void select;
  const fn = d[key as 'sql']; // expect: db-policy/unresolved
  void fn;
  const binding = env.DB;
  helper(binding); // expect: db-policy/d1-binding-escape
  helper(db); // expect: db-policy/unresolved
  Reflect.get(db, 'transaction'); // expect: db-policy/unresolved
  generic(db); // expect: db-policy/unresolved
  await import(key); // expect: db-policy/unresolved
  eval('1'); // expect: db-policy/unresolved
  return new d.SQL([]); // expect: db-policy/sql-escape
}

function helper(x: unknown): void {
  void x;
}

function generic<T>(x: T): T {
  return x;
}
