// NEW (KataStudio, E09-03). AT03 probes: multi-statement atomicity on D1 without interactive
// transactions, executed inside workerd (the Worker's own D1 binding, not the Node-side proxy).
// The receipt-gated cases reproduce the VideoQ D1 pattern (snapshot -> batch whose first statement
// inserts a `mutation_receipts` guard only when the precondition holds, later statements gated on
// the guard, guard deleted at the end) with the extracted helpers `insertSelectValues` / `runD1Batch`.
import { and, count, eq, exists, inArray, like, sql } from "drizzle-orm";
import { createD1Connection } from "../db/d1/connection";
import { insertSelectValues, runD1Batch, withMaterialized } from "../db/d1/query-builders";
import { mutationReceipts as receipts, session, users } from "../db/schema/sqlite";

type Probe = { name: string; ok: boolean; result?: unknown; error?: string; after?: unknown };

const errText = (e: unknown) => {
  const parts: string[] = [];
  for (let c: unknown = e; c instanceof Error; c = c.cause) parts.push(`${c.constructor.name}: ${c.message}`);
  return parts.join(" <- cause: ");
};

export async function runAtomicityProbes(database: D1Database) {
  const db = createD1Connection(database);
  const run = crypto.randomUUID().slice(0, 8);
  const id = (s: string) => `${run}-${s}`;
  const email = (s: string) => `${run}-${s}@example.test`;
  const out: Probe[] = [];
  async function probe(name: string, fn: () => Promise<unknown>, after?: () => Promise<unknown>) {
    const p: Probe = { name, ok: false };
    try { p.result = await fn(); p.ok = true; } catch (e) { p.error = errText(e); }
    if (after) p.after = await after();
    out.push(p);
  }
  const user = (s: string) => ({ id: id(s), email: email(s), name: "initial" });
  const nameOf = async (s: string) =>
    (await db.select({ name: users.name }).from(users).where(eq(users.id, id(s))))[0]?.name ?? null;
  const exists_ = async (s: string) =>
    (await db.select({ n: count() }).from(users).where(eq(users.id, id(s))))[0]!.n;
  const receiptCount = async () => (await db.select({ n: count() }).from(receipts))[0]!.n;

  await db.insert(users).values([user("base"), user("cas"), user("gate")]);

  // 1. Interactive transaction: D1 rejects BEGIN.
  await probe("db.transaction(): insert", () =>
    db.transaction(async (tx) => { await tx.insert(users).values(user("tx")); }), async () => ({ txUserRows: await exists_("tx") }));

  // 2. Batch: valid insert followed by a UNIQUE violation.
  await probe("db.batch(): insert + UNIQUE violation", () =>
    db.batch([db.insert(users).values(user("u1")), db.insert(users).values({ ...user("u2"), email: email("base") })]),
    async () => ({ u1Rows: await exists_("u1") }));

  // 3. Batch: update followed by a FOREIGN KEY violation.
  await probe("db.batch(): update + FOREIGN KEY violation", () =>
    db.batch([
      db.update(users).set({ name: "changed-by-fk-batch" }).where(eq(users.id, id("base"))),
      db.insert(session).values({ id: id("s1"), token: id("t1"), userId: id("missing"), expiresAt: new Date(Date.now() + 60_000) }),
    ]), async () => ({ baseName: await nameOf("base") }));

  // 4. Batch: update followed by a runtime error in a read statement (malformed JSON).
  await probe("db.batch(): update + runtime error in SELECT", () =>
    db.batch([
      db.update(users).set({ name: "changed-by-json-batch" }).where(eq(users.id, id("base"))),
      db.select({ v: sql`json('{bad')` }).from(users).limit(1),
    ]), async () => ({ baseName: await nameOf("base") }));

  // 5. Batch: later statements observe earlier writes (sequential execution in one transaction).
  await probe("db.batch(): insert, update, select see each other", async () => {
    const [, , rows] = await db.batch([
      db.insert(users).values(user("seq")),
      db.update(users).set({ name: "updated-in-batch" }).where(eq(users.id, id("seq"))),
      db.select({ name: users.name }).from(users).where(eq(users.id, id("seq"))),
    ]);
    return rows;
  });

  // 6. Conditional DML (compare-and-set): two concurrent writers with the same expected value.
  await probe("conditional UPDATE (CAS) x2 concurrently", async () => {
    const cas = (to: string) => db.update(users).set({ name: to })
      .where(and(eq(users.id, id("cas")), eq(users.name, "initial"))).returning({ id: users.id });
    const [a, b] = await Promise.all([cas("writer-a"), cas("writer-b")]);
    return { aRows: a.length, bRows: b.length };
  }, async () => ({ casName: await nameOf("cas") }));

  // 7/8. Receipt-gated batch (VideoQ pattern), precondition true and false.
  const gated = (token: string, expectedName: string, newSecret: string) => runD1Batch(database, [
    db.insert(receipts).select(
      db.select(insertSelectValues(receipts, { token, kind: "spike_gate", resourceId: 0 }))
        .from(users).where(and(eq(users.id, id("gate")), eq(users.name, expectedName))),
    ),
    db.update(users).set({ searchapiApiKeyEncrypted: newSecret })
      .where(and(eq(users.id, id("gate")), exists(db.select({ t: receipts.token }).from(receipts).where(eq(receipts.token, token))))),
    db.delete(receipts).where(eq(receipts.token, token)),
  ]);
  const gateSecret = async () =>
    (await db.select({ v: users.searchapiApiKeyEncrypted }).from(users).where(eq(users.id, id("gate"))))[0]?.v ?? null;
  await probe("receipt-gated batch, precondition holds", async () =>
    (await gated(id("tok1"), "initial", "applied")).map((r) => r.meta.changes),
  async () => ({ secret: await gateSecret(), receipts: await receiptCount() }));
  await probe("receipt-gated batch, precondition fails", async () =>
    (await gated(id("tok2"), "someone-else", "must-not-apply")).map((r) => r.meta.changes),
  async () => ({ secret: await gateSecret(), receipts: await receiptCount() }));

  // 9. Abort pattern: a guard whose failing precondition yields NULL into a NOT NULL column makes the
  // whole batch (including an earlier write) roll back, emulating "ROLLBACK unless precondition".
  await probe("abort-on-precondition batch (NOT NULL guard)", () => runD1Batch(database, [
    db.update(users).set({ name: "changed-before-guard" }).where(eq(users.id, id("base"))),
    db.insert(receipts).values({
      token: id("tok3"), kind: "spike_abort",
      resourceId: sql`(SELECT 1 FROM ${users} WHERE ${users.id} = ${id("base")} AND ${users.name} = ${"no-such-name"})`,
    }),
  ]), async () => ({ baseName: await nameOf("base"), receipts: await receiptCount() }));

  // 10. Idempotent create: INSERT ... ON CONFLICT DO NOTHING twice.
  await probe("idempotent insert (ON CONFLICT DO NOTHING) x2", async () => {
    const once = () => db.insert(users).values(user("idem")).onConflictDoNothing().returning({ id: users.id });
    return [(await once()).length, (await once()).length];
  });

  // 11. MATERIALIZED CTE helper (extracted) on D1: delete rows selected by a frozen CTE.
  await probe("withMaterialized(): delete via MATERIALIZED CTE", async () => {
    await db.insert(users).values([user("m1"), user("m2")]);
    const doomed = db.select({ id: users.id }).from(users).where(inArray(users.id, [id("m1"), id("m2")]));
    const [r] = await runD1Batch(database, [withMaterialized("doomed", doomed,
      sql`DELETE FROM ${users} WHERE ${users.id} IN (SELECT id FROM doomed)`)]);
    return r!.meta.changes;
  }, async () => ({ m1: await exists_("m1"), m2: await exists_("m2") }));

  // 12. Negative control: the same two statements as case 2, awaited one by one (no batch).
  // The first insert stays: without db.batch() there is no atomicity on D1.
  await probe("negative control: sequential awaits, insert + UNIQUE violation", async () => {
    await db.insert(users).values(user("seq1"));
    await db.insert(users).values({ ...user("seq2"), email: email("base") });
  }, async () => ({ seq1Rows: await exists_("seq1") }));

  // Leave nothing behind from this run.
  await db.delete(users).where(like(users.id, `${run}-%`));
  await db.delete(receipts).where(like(receipts.token, `${run}-%`));
  return { run, probes: out };
}
