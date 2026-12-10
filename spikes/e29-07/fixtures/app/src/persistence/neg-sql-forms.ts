// Negative fixture: sql tag forms outside the ADR-019 allowlist (E09-03 "replaceable" and "hard" types).
import { sql } from 'drizzle-orm';
import type { Db } from '../composition/root.ts';
import { users } from '../db/schema/users.ts';

export function forms(db: Db, id: string, ids: string[], other: { a: number }) {
  return [
    sql`${users.id} = ${id}`, // expect: db-policy/sql-replaceable
    sql`${users.banExpires} IS NULL`, // expect: db-policy/sql-replaceable
    sql`(${sql`1`} AND ${sql`2`})`, // expect: db-policy/sql-replaceable
    sql<number>`${users.banned}`, // expect: db-policy/sql-replaceable
    sql`${users.id} IN (${ids})`, // expect: db-policy/sql-replaceable db-policy/sql-interpolation
    sql<number>`count(*)`, // expect: db-policy/sql-unsupported-function
    sql`changes() = 1`, // expect: db-policy/sql-unsupported-function
    sql`json_each(${users.payload})`, // expect: db-policy/sql-unsupported-function
    sql`value`, // expect: db-policy/sql-bare-identifier
    sql`julianday(${users.banExpires}) > julianday('now')`, // expect: db-policy/sql-db-clock
    sql`strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`, // expect: db-policy/sql-db-clock
    sql`x AS MATERIALIZED (${users.id})`, // expect: db-policy/sql-bare-identifier db-policy/sql-statement
    sql`coalesce(${users.banned}, 0); DROP TABLE users`, // expect: db-policy/sql-forbidden-token db-policy/sql-statement db-policy/sql-bare-identifier
    sql`coalesce(${users.banned}, 0) -- comment`, // expect: db-policy/sql-forbidden-token db-policy/sql-bare-identifier
    sql`coalesce("users"."banned", 0)`, // expect: db-policy/sql-forbidden-token db-policy/sql-bare-identifier
    sql<number>`(${db.select({ n: users.id }).from(users)})`, // expect: db-policy/sql-interpolation
    sql`coalesce(${other}, 0)`, // expect: db-policy/sql-interpolation
    sql`coalesce(${JSON.parse('1')}, 0)`, // expect: db-policy/unresolved
  ];
}
