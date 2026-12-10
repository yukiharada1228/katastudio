// E10-02-AT02: the same use-case scenario with the in-memory port and the Drizzle adapter (local D1 in workerd)
// gives the same results. E09-05: the CRUD scenario, the receipt-gated batch and the table DDL.
import { env } from "cloudflare:test";
import { count, countDistinct, eq, sql, sum } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { beforeEach, describe, expect, it } from "vitest";
import { createDrizzleBookingRepository } from "../adapters/drizzle-booking-repository";
import { createInMemoryBookingRepository } from "../adapters/in-memory-booking-repository";
import { bookingChanges, bookingReceipts, bookings } from "../adapters/schema";
import type { BookingRepository } from "../application/ports";
import type { ActiveBooking, BookingId, CancelledBooking } from "../domain/booking";
import { PersistenceError } from "../../../shared/persistence-error";
import { resetBookingsTable } from "./d1-table";
import { expectedTranscript, runBookingScenario } from "./booking-scenario";
import { expectedCrudTranscript, runCrudScenario } from "./crud-scenario";
import { expectedQueryTranscript, runQueryScenario } from "./query-scenario";

const drizzleRepo = () => createDrizzleBookingRepository(drizzle(env.DB));
const adapters: [string, () => BookingRepository][] = [
  ["in-memory", () => createInMemoryBookingRepository()],
  ["drizzle (local D1)", drizzleRepo],
];
const active = (id: string, slot = "2026-12-24T19:00", partySize = 2) =>
  ({ id, slot, partySize, status: "active" }) as unknown as ActiveBooking;
const rows = async (table: string) => (await env.DB.prepare(`SELECT * FROM ${table} ORDER BY 1`).all()).results;

beforeEach(async () => {
  await resetBookingsTable(env.DB);
});

describe("booking repository contract", () => {
  it.each(adapters)("%s: the scenario gives the expected transcript", async (_name, make) => {
    expect(await runBookingScenario(make())).toEqual(expectedTranscript);
  });

  it("both adapters give the same transcript", async () => {
    const memory = await runBookingScenario(createInMemoryBookingRepository());
    await resetBookingsTable(env.DB);
    const drizzle = await runBookingScenario(drizzleRepo());
    expect(drizzle).toEqual(memory);
  });

  it("the Drizzle adapter stores the domain values in the table columns", async () => {
    await runBookingScenario(drizzleRepo());
    const { results } = await env.DB.prepare("SELECT id, slot, party_size, status FROM bookings ORDER BY id").all();
    expect(results).toEqual([
      { id: "bk-1", slot: "2026-12-24T19:00", party_size: 4, status: "cancelled" },
      { id: "bk-2", slot: "2026-12-25T12:30", party_size: 1, status: "active" },
    ]);
  });

  it.each(adapters)("%s: a stale cancellation does not overwrite", async (_name, make) => {
    const repo = make();
    const booking = active("bk-9");
    await repo.add(booking);
    const cancelled = { ...booking, status: "cancelled" } as unknown as CancelledBooking;
    expect(await repo.markCancelled(cancelled)).toBe("updated");
    expect(await repo.markCancelled(cancelled)).toBe("stale");
    expect(await repo.markCancelled({ ...cancelled, id: "nope" } as typeof cancelled)).toBe("stale");
  });
});

describe("CRUD scenario (E09-05)", () => {
  it.each(adapters)("%s: create → list → update → delete gives the expected transcript", async (_name, make) => {
    expect(await runCrudScenario(make())).toEqual(expectedCrudTranscript);
  });

  it("both adapters give the same transcript", async () => {
    const memory = await runCrudScenario(createInMemoryBookingRepository());
    const drizzle = await runCrudScenario(drizzleRepo());
    expect(drizzle).toEqual(memory);
  });

  it.each(adapters)("%s: list on an empty database returns no booking", async (_name, make) => {
    expect(await make().list(100)).toEqual([]);
  });

  it.each(adapters)("%s: list returns at most the limit, ordered by slot then id", async (_name, make) => {
    const repo = make();
    for (let i = 100; i >= 0; i--) await repo.add(active(`bk-${String(i).padStart(3, "0")}`, "2026-12-24T19:00"));
    await repo.add(active("bk-early", "2026-12-01T09:00"));
    const listed = await repo.list(100);
    expect(listed.length).toBe(100);
    expect(listed[0]?.id).toBe("bk-early");
    expect(listed.slice(1, 4).map((b) => b.id)).toEqual(["bk-000", "bk-001", "bk-002"]);
  });

  it.each(adapters)("%s: a maximum-length id is stored and read back", async (_name, make) => {
    const repo = make();
    const id = "x".repeat(64);
    await repo.add(active(id));
    expect(await repo.findById(id as BookingId)).toEqual(active(id));
    expect(await repo.remove(id as BookingId)).toBe("deleted");
  });
});

describe("receipt-gated batch of the Drizzle adapter (ADR-005 condition (5))", () => {
  it("INSERT … SELECT lists only the selected columns (drizzle-orm 1.0.0-rc.6), so the others take their SQL default", () => {
    const db = drizzle(env.DB);
    const query = db
      .insert(bookingReceipts)
      .select(db.select({ token: sql<string>`${"t"}`.as("token"), kind: sql<string>`${"k"}`.as("kind"), resourceId: bookings.id }).from(bookings))
      .toSQL();
    expect(query.sql).toMatch(/^insert into "booking_mutation_receipts" \("token", "kind", "resource_id"\) select /);
  });

  it("stores the booking and its change together, and leaves no receipt", async () => {
    const repo = drizzleRepo();
    await repo.add(active("bk-1"));
    expect(await repo.reschedule(active("bk-1", "2026-12-31T20:00", 5), "ch-1")).toBe("updated");
    expect(await rows("bookings")).toEqual([{ id: "bk-1", slot: "2026-12-31T20:00", party_size: 5, status: "active" }]);
    expect(await rows("booking_changes")).toEqual([{ id: "ch-1", booking_id: "bk-1", slot: "2026-12-31T20:00", party_size: 5 }]);
    expect(await rows("booking_mutation_receipts")).toEqual([]);
  });

  it("changes nothing when the precondition does not hold (cancelled or missing): stale, no error", async () => {
    const repo = drizzleRepo();
    await repo.add(active("bk-1"));
    await repo.markCancelled({ ...active("bk-1"), status: "cancelled" } as unknown as CancelledBooking);
    expect(await repo.reschedule(active("bk-1", "2026-12-31T20:00", 5), "ch-1")).toBe("stale");
    expect(await repo.reschedule(active("missing", "2026-12-31T20:00", 5), "ch-2")).toBe("stale");
    expect(await rows("bookings")).toEqual([{ id: "bk-1", slot: "2026-12-24T19:00", party_size: 2, status: "cancelled" }]);
    expect(await rows("booking_changes")).toEqual([]);
    expect(await rows("booking_mutation_receipts")).toEqual([]);
  });

  it("undoes the whole batch when a later statement fails (no partial update, no receipt left)", async () => {
    const repo = drizzleRepo();
    await repo.add(active("bk-1"));
    await repo.add(active("bk-2"));
    expect(await repo.reschedule(active("bk-2", "2026-12-30T10:00", 1), "ch-1")).toBe("updated");
    // The change id is taken: the INSERT into booking_changes fails after the UPDATE of bookings ran in the batch.
    await expect(repo.reschedule(active("bk-1", "2026-12-31T20:00", 5), "ch-1")).rejects.toThrow();
    expect(await rows("bookings")).toEqual([
      { id: "bk-1", slot: "2026-12-24T19:00", party_size: 2, status: "active" },
      { id: "bk-2", slot: "2026-12-30T10:00", party_size: 1, status: "active" },
    ]);
    expect(await rows("booking_changes")).toEqual([{ id: "ch-1", booking_id: "bk-2", slot: "2026-12-30T10:00", party_size: 1 }]);
    expect(await rows("booking_mutation_receipts")).toEqual([]);
  });

  it("concurrent reschedules and a cancellation leave exactly one change per reported update", async () => {
    const repo = drizzleRepo();
    await repo.add(active("bk-1"));
    const results = await Promise.all([
      repo.reschedule(active("bk-1", "2026-12-31T20:00", 5), "ch-1"),
      repo.markCancelled({ ...active("bk-1"), status: "cancelled" } as unknown as CancelledBooking),
      repo.reschedule(active("bk-1", "2026-12-30T20:00", 6), "ch-2"),
    ]);
    const changes = await rows("booking_changes");
    // Every reschedule that reported "updated" left exactly one change; a stale one left none.
    expect(changes.length).toBe([results[0], results[2]].filter((r) => r === "updated").length);
    expect(results[1]).toBe("updated");
    expect(await rows("booking_mutation_receipts")).toEqual([]);
  });

  it("deletes the booking and its changes together", async () => {
    const repo = drizzleRepo();
    await repo.add(active("bk-1"));
    await repo.add(active("bk-2"));
    await repo.reschedule(active("bk-1", "2026-12-31T20:00", 5), "ch-1");
    await repo.reschedule(active("bk-2", "2026-12-31T20:00", 5), "ch-2");
    expect(await repo.remove("bk-1" as BookingId)).toBe("deleted");
    expect((await rows("bookings")).map((r) => r.id)).toEqual(["bk-2"]);
    expect((await rows("booking_changes")).map((r) => r.id)).toEqual(["ch-2"]);
    expect(await repo.remove("bk-1" as BookingId)).toBe("missing");
  });

  it("the foreign key of booking_changes is enforced by the local D1", async () => {
    await expect(
      env.DB.prepare("INSERT INTO booking_changes (id, booking_id, slot, party_size) VALUES ('ch-x', 'nope', '2026-12-24T19:00', 1)").run(),
    ).rejects.toThrow(/FOREIGN KEY/);
  });
});

describe("JOIN and aggregations (E29-01)", () => {
  it.each(adapters)("%s: the query scenario gives the expected transcript", async (_name, make) => {
    expect(await runQueryScenario(make())).toEqual(expectedQueryTranscript);
  });

  it("both adapters give the same transcript", async () => {
    const memory = await runQueryScenario(createInMemoryBookingRepository());
    const drizzle = await runQueryScenario(drizzleRepo());
    expect(drizzle).toEqual(memory);
  });

  it.each(adapters)("%s: totals over many bookings (600 bookings, 120 with a change)", async (_name, make) => {
    const repo = make();
    const count = 600;
    let guests = 0;
    for (let i = 0; i < count; i++) {
      const partySize = (i % 8) + 1;
      await repo.add(active(`bk-${String(i).padStart(4, "0")}`, "2026-12-24T19:00", partySize));
      if (i % 5 === 0) {
        await repo.reschedule(active(`bk-${String(i).padStart(4, "0")}`, "2026-12-24T20:00", 8), `ch-${i}`);
        guests += 8;
      } else if (i % 7 === 0) {
        await repo.markCancelled({ ...active(`bk-${String(i).padStart(4, "0")}`, "2026-12-24T19:00", partySize), status: "cancelled" } as unknown as CancelledBooking);
      } else {
        guests += partySize;
      }
    }
    const cancelled = Array.from({ length: count }, (_, i) => i).filter((i) => i % 5 !== 0 && i % 7 === 0).length;
    expect(await repo.summarize()).toEqual({
      activeBookings: count - cancelled,
      cancelledBookings: cancelled,
      activeGuests: guests,
      changes: count / 5,
      changedBookings: count / 5,
    });
  });

  it("the Drizzle adapter reads them through the Drizzle builders (LEFT JOIN, COUNT, SUM, COUNT DISTINCT)", () => {
    const db = drizzle(env.DB);
    const history = db
      .select({ booking: bookings, change: bookingChanges })
      .from(bookings)
      .leftJoin(bookingChanges, eq(bookingChanges.bookingId, bookings.id))
      .toSQL().sql;
    expect(history).toMatch(/ from "bookings" left join "booking_changes" on "booking_changes"\."booking_id" = "bookings"\."id"/);
    const totals = db
      .select({ n: count(), guests: sum(bookings.partySize), changed: countDistinct(bookingChanges.bookingId) })
      .from(bookings)
      .leftJoin(bookingChanges, eq(bookingChanges.bookingId, bookings.id))
      .toSQL().sql;
    expect(totals).toMatch(/count\(\*\).*sum\("bookings"\."party_size"\).*count\(distinct "booking_changes"\."booking_id"\) from "bookings" left join/);
  });
});

describe("errors of the port: PersistenceError only (E29-01)", () => {
  const canary = "canary-e29-01-5b7d";

  it.each(adapters)("%s: a duplicate id rejects with unique-violation on bookings.id, without the value", async (_name, make) => {
    const repo = make();
    await repo.add(active(canary));
    const error: unknown = await repo.add(active(canary)).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(PersistenceError);
    expect(error).toMatchObject({ name: "PersistenceError", kind: "unique-violation", target: "bookings.id" });
    expect(String(error)).not.toContain(canary);
    expect(JSON.stringify(error)).not.toContain(canary);
    expect((error as Error).message).not.toMatch(/insert|select|params/i);
    expect((error as Error).cause).toBeUndefined();
  });

  it.each(adapters)("%s: a failing batch (duplicate change id) rejects with unique-violation on booking_changes.id", async (_name, make) => {
    const repo = make();
    await repo.add(active("bk-1"));
    await repo.add(active("bk-2"));
    expect(await repo.reschedule(active("bk-1", "2026-12-30T10:00", 1), "ch-1")).toBe("updated");
    const error: unknown = await repo.reschedule(active("bk-2", "2026-12-31T20:00", 5), "ch-1").catch((e: unknown) => e);
    expect(error).toMatchObject({ name: "PersistenceError", kind: "unique-violation", target: "booking_changes.id" });
    // Nothing of the failed batch is stored (E29-01-AT03).
    expect(await repo.findById("bk-2" as BookingId)).toEqual(active("bk-2"));
    expect(await repo.summarize()).toEqual({ activeBookings: 2, cancelledBookings: 0, activeGuests: 3, changes: 1, changedBookings: 1 });
  });

  it("the Drizzle adapter turns a missing table into unavailable", async () => {
    await env.DB.prepare("DROP TABLE booking_mutation_receipts").run();
    await env.DB.prepare("DROP TABLE booking_changes").run();
    const repo = drizzleRepo();
    await expect(repo.summarize()).rejects.toMatchObject({ name: "PersistenceError", kind: "unavailable" });
    await expect(repo.findHistory("bk-1" as BookingId)).rejects.toMatchObject({ name: "PersistenceError", kind: "unavailable" });
  });
});

describe("the test DDL matches the Drizzle schema", () => {
  it.each([["bookings", bookings], ["booking_changes", bookingChanges], ["booking_mutation_receipts", bookingReceipts]] as const)("%s", async (_name, table) => {
    const config = getTableConfig(table);
    const info = (await env.DB.prepare(`PRAGMA table_info(${config.name})`).all<{ name: string; notnull: number; pk: number }>()).results;
    expect(info.map((c) => c.name).sort()).toEqual(config.columns.map((c) => c.name).sort());
    for (const column of config.columns) {
      const row = info.find((c) => c.name === column.name);
      expect(row?.pk === 1, `${config.name}.${column.name} pk`).toBe(column.primary);
      expect(row?.notnull === 1, `${config.name}.${column.name} not null`).toBe(column.notNull);
    }
  });
});
