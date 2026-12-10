// Positive fixture: everything here must pass (no `expect:` markers).
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Db } from '../../../../apps/api/src/composition.ts';
import { receipts, users } from './schema.ts';

export async function findActive(db: Db, id: string, nowIso: string) {
  return db
    .select({
      id: users.id,
      banned: sql<number>`COALESCE(${users.banned}, 0)`, // E: function
      label: sql<string>`CASE WHEN ${users.banned} = 1 THEN 'banned' ELSE 'ok' END`, // E: CASE
      kind: sql<string>`'user'`, // K: literal constant
      nowBound: sql<string>`${nowIso}`, // K: bound primitive
    })
    .from(users)
    .where(and(eq(users.id, id), sql`julianday(${users.banExpires}) > julianday(${nowIso})`, isNull(users.payload)));
}

export async function compareAndSet(db: Db, id: string, expected: string, email: string, receiptId: string) {
  // D1 atomicity: receipt-gated db.batch (E09-03 section 4), no db.transaction
  return db.batch([
    db.insert(receipts).values({ id: receiptId, resourceId: id }),
    db
      .update(users)
      .set({ email, revision: sql`${users.revision} + 1` }) // E: arithmetic
      .where(and(eq(users.id, id), sql`CAST(${users.revision} AS TEXT) = ${expected}`)), // E: CAST
    db.delete(receipts).where(eq(receipts.id, receiptId)),
  ]);
}

export async function byJsonField(db: Db, value: string, role: string) {
  return db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        sql`json_extract(${users.payload}, '$.registrationId') = ${value}`, // E: json_extract
        sql`instr(',' || coalesce(${users.email}, '') || ',', ${`,${role},`}) > 0`, // E: instr + ||
      ),
    );
}

export async function count(db: Db) {
  return db.$count(users, eq(users.banned, 1));
}

// passing the database to a parameter typed as the database is fine
export const viaHelper = (db: Db) => count(db);

export const prepared =(db: Db) => db.select().from(users).where(eq(users.id, sql.placeholder('id'))).prepare();
