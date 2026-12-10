// E09-05: the reschedule rule and the list / update / delete use-cases with the in-memory port (plain Node, no
// database, network refused by test/no-io.setup.ts).
import { describe, expect, it } from "vitest";
import { createInMemoryBookingRepository } from "../adapters/in-memory-booking-repository";
import { createBooking } from "../application/create-booking";
import { deleteBooking } from "../application/delete-booking";
import { listBookings, MAX_LIST_LIMIT } from "../application/list-bookings";
import type { BookingDeps, BookingRepository } from "../application/ports";
import { getBookingHistory } from "../application/get-booking-history";
import { summarizeBookings } from "../application/summarize-bookings";
import { updateBooking } from "../application/update-booking";
import { placeBooking, rescheduleActiveBooking } from "../domain/booking";
import { PersistenceError } from "../../../shared/persistence-error";

function deps(bookings: BookingRepository = createInMemoryBookingRepository()): BookingDeps {
  let n = 0;
  return { bookings, newId: () => `id-${++n}` };
}

describe("rescheduleActiveBooking (active → active)", () => {
  const placed = placeBooking({ id: "bk-1", slot: "2026-12-24T19:00", partySize: 4 });
  if (!placed.ok) throw new Error("fixture request must be valid");
  const booking = placed.value;

  it("changes the slot and party size and keeps the id and state", () => {
    expect(rescheduleActiveBooking({ booking, change: { slot: "2026-12-31T23:59", partySize: 8 } })).toEqual({
      ok: true,
      value: { id: "bk-1", slot: "2026-12-31T23:59", partySize: 8, status: "active" },
    });
  });

  it.each([
    [{ slot: "2026-02-29T19:00", partySize: 2 }, { kind: "invalid-slot" }],
    [{ slot: "2026-12-24T19:00", partySize: 0 }, { kind: "invalid-party-size", max: 8 }],
    [{ slot: "2026-12-24T19:00", partySize: 9 }, { kind: "invalid-party-size", max: 8 }],
  ])("returns a typed error for %j", (change, error) => {
    expect(rescheduleActiveBooking({ booking, change })).toEqual({ ok: false, error });
  });
});

describe("list / update / delete use-cases", () => {
  it("lists nothing from an empty repository and bounds the limit", async () => {
    const d = deps();
    expect(await listBookings(d)).toEqual({ ok: true, value: [] });
    for (const limit of [0, MAX_LIST_LIMIT + 1, 1.5]) {
      expect(await listBookings(d, limit)).toEqual({ ok: false, error: { kind: "invalid-limit", max: MAX_LIST_LIMIT } });
    }
  });

  it("reports an update that lost a race (stale) as already cancelled", async () => {
    const inner = createInMemoryBookingRepository();
    const d = deps({ ...inner, reschedule: () => Promise.resolve("stale") });
    await createBooking(d, { slot: "2026-12-24T19:00", partySize: 2 });
    expect(await updateBooking(d, "id-1", { slot: "2026-12-25T19:00", partySize: 2 })).toEqual({
      ok: false,
      error: { kind: "already-cancelled", id: "id-1" },
    });
  });

  it.each(["list", "reschedule", "remove"] as const)("%s throwing becomes storage-unavailable without the cause", async (method) => {
    const inner = createInMemoryBookingRepository();
    const d = deps({ ...inner, [method]: () => Promise.reject(new Error("canary-91c2: SELECT * FROM bookings")) });
    await createBooking(d, { slot: "2026-12-24T19:00", partySize: 2 });
    const results = [
      await listBookings(d),
      await updateBooking(d, "id-1", { slot: "2026-12-25T19:00", partySize: 2 }),
      await deleteBooking(d, "id-1"),
    ];
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, error: { kind: "storage-unavailable" } }]);
    expect(JSON.stringify(results)).not.toContain("canary-91c2");
  });
});

describe("history / summary use-cases (E29-01)", () => {
  it("returns the history of a booking, not-found for a missing one, and the totals", async () => {
    const d = deps();
    await createBooking(d, { slot: "2026-12-24T19:00", partySize: 2 });
    await updateBooking(d, "id-1", { slot: "2026-12-25T19:00", partySize: 3 });
    expect(await getBookingHistory(d, "id-1")).toEqual({
      ok: true,
      value: { booking: { id: "id-1", slot: "2026-12-25T19:00", partySize: 3, status: "active" }, changes: [{ id: "id-2", slot: "2026-12-25T19:00", partySize: 3 }] },
    });
    expect(await getBookingHistory(d, "missing")).toEqual({ ok: false, error: { kind: "not-found" } });
    expect(await summarizeBookings(d)).toEqual({ ok: true, value: { activeBookings: 1, cancelledBookings: 0, activeGuests: 3, changes: 1, changedBookings: 1 } });
  });

  it.each(["findHistory", "summarize"] as const)("%s rejecting with a PersistenceError becomes storage-unavailable", async (method) => {
    const inner = createInMemoryBookingRepository();
    const d = deps({ ...inner, [method]: () => Promise.reject(new PersistenceError("unavailable")) });
    await createBooking(d, { slot: "2026-12-24T19:00", partySize: 2 });
    const results = [await getBookingHistory(d, "id-1"), await summarizeBookings(d)];
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, error: { kind: "storage-unavailable" } }]);
  });
});
