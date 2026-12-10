// E29-01 test plan "failure": D1 errors become the defined PersistenceError (packages/platform/db/persistence-errors.ts),
// measured on the local D1 in workerd with drizzle-orm 1.0.0-rc.6. The tables are those of the booking fixture.
import { env } from "cloudflare:test";
import { DrizzleQueryError, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { beforeEach, describe, expect, it } from "vitest";
import { toPersistenceError, withPersistenceErrors } from "../packages/platform/db/persistence-errors";
import { PersistenceError } from "../packages/shared/persistence-error";
import { bookingChanges, bookings } from "./fixtures/booking/packages/modules/booking/adapters/schema";
import { resetBookingsTable } from "./fixtures/booking/packages/modules/booking/test/d1-table";

const canary = "canary-e29-01-c4a1";
const booking = { id: "bk-1", slot: "2026-12-24T19:00", partySize: 2, status: "active" as const };
const caught = (promise: Promise<unknown>): Promise<unknown> => promise.then(() => undefined, (e: unknown) => e);

beforeEach(async () => {
  await resetBookingsTable(env.DB);
});

describe("what drizzle-orm 1.0.0-rc.6 throws on the local D1 (the input of the conversion)", () => {
  it("a single query: DrizzleQueryError with the SQL in its message (no params) and the D1 error as cause", async () => {
    const db = drizzle(env.DB);
    await db.insert(bookings).values(booking);
    const error = await caught(db.insert(bookings).values({ ...booking, slot: canary }));
    expect(error).toBeInstanceOf(DrizzleQueryError);
    expect((error as Error).message).toMatch(/^Failed query: insert into "bookings"/);
    expect((error as Error).message).not.toContain(canary);
    expect(String((error as Error).cause)).toMatch(/UNIQUE constraint failed: bookings\.id/);
  });

  it("db.batch: the D1 error itself, not wrapped", async () => {
    const db = drizzle(env.DB);
    const error = await caught(db.batch([db.insert(bookings).values(booking), db.insert(bookings).values(booking)]));
    expect(error).not.toBeInstanceOf(DrizzleQueryError);
    expect(String(error)).toMatch(/UNIQUE constraint failed: bookings\.id/);
  });
});

describe("toPersistenceError / withPersistenceErrors on the local D1", () => {
  const repo = () => {
    const db = drizzle(env.DB);
    return withPersistenceErrors({
      add: async (row: typeof bookings.$inferInsert) => {
        await db.insert(bookings).values(row);
      },
      addChange: async (bookingId: string) => {
        await db.insert(bookingChanges).values({ id: "ch-1", bookingId, slot: booking.slot, partySize: 1 });
      },
      addTwice: async () => {
        await db.batch([db.insert(bookings).values(booking), db.insert(bookings).values(booking)]);
      },
      read: async (id: string) => db.select().from(bookings).where(eq(bookings.id, id)),
    });
  };

  it.each([
    ["unique-violation (single query)", async () => {
      await repo().add(booking);
      return repo().add({ ...booking, slot: canary });
    }, "unique-violation", "bookings.id"],
    ["unique-violation (batch)", () => repo().addTwice(), "unique-violation", "bookings.id"],
    ["foreign-key-violation", () => repo().addChange(canary), "foreign-key-violation", undefined],
    ["not-null-violation", () => repo().add({ ...booking, slot: null as unknown as string }), "not-null-violation", "bookings.slot"],
  ] as const)("%s", async (_name, run, kind, target) => {
    const error = await caught(run());
    expect(error).toBeInstanceOf(PersistenceError);
    expect(error).toMatchObject({ kind, target });
    expect((error as Error).cause).toBeUndefined();
    expect(`${String(error)} ${JSON.stringify(error)}`).not.toMatch(new RegExp(`${canary}|insert into|Failed query`));
  });

  it("unavailable: a missing table", async () => {
    await env.DB.prepare("DROP TABLE booking_mutation_receipts").run();
    await env.DB.prepare("DROP TABLE booking_changes").run();
    await env.DB.prepare("DROP TABLE bookings").run();
    const error = await caught(repo().read(canary));
    expect(error).toMatchObject({ name: "PersistenceError", kind: "unavailable", target: undefined });
    expect(String(error)).not.toContain(canary);
  });

  it("unavailable: a D1 binding that fails (connection lost)", async () => {
    const failing = {
      prepare() {
        throw new Error(`D1_ERROR: Network connection lost. ${canary}`);
      },
      batch() {
        return Promise.reject(new Error(`D1_ERROR: Network connection lost. ${canary}`));
      },
    } as unknown as D1Database;
    const db = drizzle(failing);
    const failingRepo = withPersistenceErrors({ read: async () => db.select().from(bookings) });
    const error = await caught(failingRepo.read());
    expect(error).toMatchObject({ name: "PersistenceError", kind: "unavailable" });
    expect(String(error)).not.toContain(canary);
  });

  it("a successful call returns its value unchanged", async () => {
    await repo().add(booking);
    expect(await repo().read("bk-1")).toEqual([booking]);
  });

  it("a PersistenceError passes through unchanged", () => {
    const original = new PersistenceError("check-violation");
    expect(toPersistenceError(original)).toBe(original);
  });
});
