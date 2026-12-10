// E10-02-AT02: the same use-case scenario with the in-memory port and the Drizzle adapter (local D1 in workerd)
// gives the same results. E09-05: the CRUD scenario, the receipt-gated batch and the table DDL.
import { env } from "cloudflare:test";
import { sql } from "drizzle-orm";
import { getTableConfig } from "drizzle-orm/sqlite-core";
import { beforeEach, describe, expect, it } from "vitest";
import { createDrizzleBookingRepository } from "../adapters/drizzle-booking-repository";
import { createInMemoryBookingRepository } from "../adapters/in-memory-booking-repository";
import { bookingChanges, bookingReceipts, bookings } from "../adapters/schema";
import type { BookingRepository } from "../application/ports";
import type { ActiveBooking, BookingId, CancelledBooking } from "../domain/booking";
import { createD1Connection } from "../../../platform/db/d1-connection";
import { resetBookingsTable } from "./d1-table";
import { expectedTranscript, runBookingScenario } from "./booking-scenario";
import { expectedCrudTranscript, runCrudScenario } from "./crud-scenario";

const drizzleRepo = () => createDrizzleBookingRepository(createD1Connection(env.DB));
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
    const db = createD1Connection(env.DB);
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
