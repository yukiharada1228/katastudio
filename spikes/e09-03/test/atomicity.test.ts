// AT03: batch and conditional-DML atomicity, executed inside workerd by the Worker's /spike/atomicity probe.
import { mkdirSync, writeFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startWorker } from "./worker-fixture";

type Probe = { name: string; ok: boolean; result?: unknown; error?: string; after?: Record<string, unknown> };
let w: Awaited<ReturnType<typeof startWorker>>;
let probes: Map<string, Probe>;

beforeAll(async () => {
  w = await startWorker();
  const res = await w.fetch("/spike/atomicity", { method: "POST" });
  const body = await res.json() as { probes: Probe[] };
  probes = new Map(body.probes.map((p) => [p.name, p]));
  if (process.env.E09_03_RESULTS) {
    mkdirSync(new URL("../results/", import.meta.url), { recursive: true });
    writeFileSync(new URL("../results/atomicity.json", import.meta.url), JSON.stringify(body.probes, null, 2) + "\n");
  }
});
afterAll(async () => { await w?.dispose(); });
const p = (name: string) => { const v = probes.get(name); if (!v) throw new Error(`missing probe ${name}`); return v; };

describe("D1 on workerd: atomicity without interactive transactions", () => {
  it("db.transaction() fails at BEGIN and writes nothing", () => {
    const r = p("db.transaction(): insert");
    expect(r.ok).toBe(false);
    expect(r.after).toEqual({ txUserRows: 0 });
  });
  it("batch: a UNIQUE violation rolls back the earlier insert", () => {
    const r = p("db.batch(): insert + UNIQUE violation");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/UNIQUE constraint failed/);
    expect(r.after).toEqual({ u1Rows: 0 });
  });
  it("batch: a FOREIGN KEY violation rolls back the earlier update", () => {
    const r = p("db.batch(): update + FOREIGN KEY violation");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/FOREIGN KEY constraint failed/);
    expect(r.after).toEqual({ baseName: "initial" });
  });
  it("batch: a runtime error in a later SELECT rolls back the earlier update", () => {
    const r = p("db.batch(): update + runtime error in SELECT");
    expect(r.ok).toBe(false);
    expect(r.after).toEqual({ baseName: "initial" });
  });
  it("batch: statements run in order and see earlier writes", () => {
    expect(p("db.batch(): insert, update, select see each other").result).toEqual([{ name: "updated-in-batch" }]);
  });
  it("conditional UPDATE (compare-and-set): exactly one of two concurrent writers wins", () => {
    const r = p("conditional UPDATE (CAS) x2 concurrently");
    const { aRows, bRows } = r.result as { aRows: number; bRows: number };
    expect(aRows + bRows).toBe(1);
    expect(["writer-a", "writer-b"]).toContain(r.after?.casName);
  });
  it("receipt-gated batch applies the effect when the precondition holds and leaves no receipt", () => {
    const r = p("receipt-gated batch, precondition holds");
    expect(r.result).toEqual([1, 1, 1]);
    expect(r.after).toEqual({ secret: "applied", receipts: 0 });
  });
  it("receipt-gated batch is a no-op (not an error) when the precondition fails", () => {
    const r = p("receipt-gated batch, precondition fails");
    expect(r.ok).toBe(true);
    expect(r.result).toEqual([0, 0, 0]);
    expect(r.after).toEqual({ secret: "applied", receipts: 0 });
  });
  it("abort-on-precondition guard (NULL into NOT NULL) rolls back the whole batch", () => {
    const r = p("abort-on-precondition batch (NOT NULL guard)");
    expect(r.ok).toBe(false);
    expect(r.error).toMatch(/NOT NULL constraint failed/);
    expect(r.after).toEqual({ baseName: "initial", receipts: 0 });
  });
  it("idempotent insert: the second ON CONFLICT DO NOTHING inserts nothing", () => {
    expect(p("idempotent insert (ON CONFLICT DO NOTHING) x2").result).toEqual([1, 0]);
  });
  it("negative control: without batch, the earlier insert survives the later failure", () => {
    const r = p("negative control: sequential awaits, insert + UNIQUE violation");
    expect(r.ok).toBe(false);
    expect(r.after).toEqual({ seq1Rows: 1 });
  });
  it("extracted withMaterialized() works on D1", () => {
    const r = p("withMaterialized(): delete via MATERIALIZED CTE");
    expect(r.ok).toBe(true);
    expect(r.result).toBe(2);
    expect(r.after).toEqual({ m1: 0, m2: 0 });
  });
});
