// E10-02-AT02: the same use-case scenario with the in-memory port and the Drizzle adapter (local D1 in workerd)
// gives the same results.
import { env } from "cloudflare:test";
import { beforeEach, describe, expect, it } from "vitest";
import { createDrizzleBookingRepository } from "../adapters/drizzle-booking-repository";
import { createInMemoryBookingRepository } from "../adapters/in-memory-booking-repository";
import type { BookingRepository } from "../application/ports";
import { createD1Connection } from "../../../platform/db/d1-connection";
import { resetBookingsTable } from "./d1-table";
import { expectedTranscript, runBookingScenario } from "./booking-scenario";

const adapters: [string, () => BookingRepository][] = [
  ["in-memory", () => createInMemoryBookingRepository()],
  ["drizzle (local D1)", () => createDrizzleBookingRepository(createD1Connection(env.DB))],
];

describe("booking repository contract", () => {
  beforeEach(async () => {
    await resetBookingsTable(env.DB);
  });

  it.each(adapters)("%s: the scenario gives the expected transcript", async (_name, make) => {
    expect(await runBookingScenario(make())).toEqual(expectedTranscript);
  });

  it("both adapters give the same transcript", async () => {
    const memory = await runBookingScenario(createInMemoryBookingRepository());
    await resetBookingsTable(env.DB);
    const drizzle = await runBookingScenario(createDrizzleBookingRepository(createD1Connection(env.DB)));
    expect(drizzle).toEqual(memory);
  });

  it("the Drizzle adapter stores the domain values in the table columns", async () => {
    await runBookingScenario(createDrizzleBookingRepository(createD1Connection(env.DB)));
    const { results } = await env.DB.prepare("SELECT id, slot, party_size, status FROM bookings ORDER BY id").all();
    expect(results).toEqual([
      { id: "bk-1", slot: "2026-12-24T19:00", party_size: 4, status: "cancelled" },
      { id: "bk-2", slot: "2026-12-25T12:30", party_size: 1, status: "active" },
    ]);
  });

  it.each(adapters)("%s: a stale cancellation does not overwrite", async (_name, make) => {
    const repo = make();
    const active = { id: "bk-9", slot: "2026-12-24T19:00", partySize: 2, status: "active" } as const;
    await repo.add(active as Parameters<BookingRepository["add"]>[0]);
    const cancelled = { ...active, status: "cancelled" } as Parameters<BookingRepository["markCancelled"]>[0];
    expect(await repo.markCancelled(cancelled)).toBe("updated");
    expect(await repo.markCancelled(cancelled)).toBe("stale");
    expect(await repo.markCancelled({ ...cancelled, id: "nope" } as typeof cancelled)).toBe("stale");
  });
});
