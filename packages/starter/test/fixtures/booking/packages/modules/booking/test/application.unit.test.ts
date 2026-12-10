// Use-cases with the in-memory port (plain Node, no database): results, the forbidden transition as a typed
// failure, and adapter exceptions converted to the defined failure.
import { describe, expect, expectTypeOf, it } from "vitest";
import { createInMemoryBookingRepository } from "../adapters/in-memory-booking-repository";
import { cancelBooking } from "../application/cancel-booking";
import { createBooking } from "../application/create-booking";
import type { BookingFailure } from "../application/failures";
import { getBooking } from "../application/get-booking";
import { listBookings } from "../application/list-bookings";
import type { BookingDeps, BookingHistory, BookingRepository, BookingSummary } from "../application/ports";
import type { ActiveBooking, Booking, BookingId, CancelledBooking } from "../domain/booking";
import type { Result } from "../../../shared/result";

function deps(bookings: BookingRepository = createInMemoryBookingRepository()): BookingDeps {
  let n = 0;
  return { bookings, newId: () => `bk-${++n}` };
}

describe("booking use-cases with the in-memory port", () => {
  it("creates, reads and cancels a booking", async () => {
    const d = deps();
    const created = await createBooking(d, { slot: "2026-12-24T19:00", partySize: 2 });
    expect(created).toEqual({ ok: true, value: { id: "bk-1", slot: "2026-12-24T19:00", partySize: 2, status: "active" } });
    expect(await getBooking(d, "bk-1")).toEqual(created);
    expect(await cancelBooking(d, "bk-1")).toEqual({ ok: true, value: { id: "bk-1", slot: "2026-12-24T19:00", partySize: 2, status: "cancelled" } });
    expect(await getBooking(d, "bk-1")).toMatchObject({ ok: true, value: { status: "cancelled" } });
  });

  it("returns the forbidden transition cancelled → cancelled as a typed failure", async () => {
    const d = deps();
    await createBooking(d, { slot: "2026-12-24T19:00", partySize: 2 });
    await cancelBooking(d, "bk-1");
    expect(await cancelBooking(d, "bk-1")).toEqual({ ok: false, error: { kind: "already-cancelled", id: "bk-1" } });
  });

  it("reports a cancellation that lost a race as already cancelled", async () => {
    const inner = createInMemoryBookingRepository();
    const racing: BookingRepository = {
      ...inner,
      markCancelled: () => Promise.resolve("stale"),
    };
    const d = deps(racing);
    await createBooking(d, { slot: "2026-12-24T19:00", partySize: 2 });
    expect(await cancelBooking(d, "bk-1")).toEqual({ ok: false, error: { kind: "already-cancelled", id: "bk-1" } });
  });

  it("returns not-found and domain failures without touching the port", async () => {
    const untouched: BookingRepository = {
      findById: () => Promise.resolve(null),
      list: () => Promise.reject(new Error("must not be called")),
      add: () => Promise.reject(new Error("must not be called")),
      markCancelled: () => Promise.reject(new Error("must not be called")),
      reschedule: () => Promise.reject(new Error("must not be called")),
      remove: () => Promise.reject(new Error("must not be called")),
      findHistory: () => Promise.reject(new Error("must not be called")),
      summarize: () => Promise.reject(new Error("must not be called")),
    };
    const d = deps(untouched);
    expect(await getBooking(d, "nope")).toEqual({ ok: false, error: { kind: "not-found" } });
    expect(await cancelBooking(d, "nope")).toEqual({ ok: false, error: { kind: "not-found" } });
    expect(await createBooking(d, { slot: "2026-12-24T19:00", partySize: 0 })).toEqual({
      ok: false,
      error: { kind: "invalid-party-size", max: 8 },
    });
  });

  describe("an adapter that throws", () => {
    const secret = "canary-7f3e: SELECT * FROM bookings WHERE owner = 'someone'";
    const throwing = (method: keyof BookingRepository): BookingRepository => {
      const inner = createInMemoryBookingRepository();
      void inner.add({ id: "bk-1" as BookingId, slot: "2026-12-24T19:00", partySize: 2, status: "active" } as ActiveBooking);
      return { ...inner, [method]: () => Promise.reject(new Error(secret)) };
    };

    it.each(["findById", "list", "add", "markCancelled"] as const)("%s: the use-case returns storage-unavailable", async (method) => {
      const d = { bookings: throwing(method), newId: () => "bk-2" };
      const results = [
        await createBooking(d, { slot: "2026-12-24T19:00", partySize: 2 }),
        await getBooking(d, "bk-1"),
        await cancelBooking(d, "bk-1"),
        await listBookings(d),
      ];
      const failed = results.filter((r) => !r.ok);
      expect(failed.length).toBeGreaterThan(0);
      for (const r of failed) expect(r).toEqual({ ok: false, error: { kind: "storage-unavailable" } });
      // The adapter's message (SQL, parameters) does not reach the returned value.
      expect(JSON.stringify(results)).not.toContain("canary-7f3e");
    });
  });
});

describe("ports and use-cases carry domain types only (no ORM or HTTP type)", () => {
  it("BookingRepository speaks in domain values", () => {
    expectTypeOf<BookingRepository["findById"]>().parameters.toEqualTypeOf<[BookingId]>();
    expectTypeOf<BookingRepository["findById"]>().returns.toEqualTypeOf<Promise<Booking | null>>();
    expectTypeOf<BookingRepository["list"]>().parameters.toEqualTypeOf<[number]>();
    expectTypeOf<BookingRepository["list"]>().returns.toEqualTypeOf<Promise<readonly Booking[]>>();
    expectTypeOf<BookingRepository["add"]>().parameters.toEqualTypeOf<[ActiveBooking]>();
    expectTypeOf<BookingRepository["markCancelled"]>().parameters.toEqualTypeOf<[CancelledBooking]>();
    expectTypeOf<BookingRepository["markCancelled"]>().returns.toEqualTypeOf<Promise<"updated" | "stale">>();
    expectTypeOf<BookingRepository["findHistory"]>().parameters.toEqualTypeOf<[BookingId]>();
    expectTypeOf<BookingRepository["findHistory"]>().returns.toEqualTypeOf<Promise<BookingHistory | null>>();
    expectTypeOf<BookingRepository["summarize"]>().returns.toEqualTypeOf<Promise<BookingSummary>>();
  });

  it("use-cases return Result values of domain types", () => {
    expectTypeOf(createBooking).returns.toEqualTypeOf<Promise<Result<ActiveBooking, BookingFailure>>>();
    expectTypeOf(cancelBooking).returns.toEqualTypeOf<Promise<Result<CancelledBooking, BookingFailure>>>();
    expectTypeOf(getBooking).returns.toEqualTypeOf<Promise<Result<Booking, BookingFailure>>>();
    expectTypeOf(listBookings).returns.toEqualTypeOf<Promise<Result<readonly Booking[], BookingFailure>>>();
  });
});
