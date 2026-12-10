// E10-02-AT01: business rules of the domain, in plain Node without a database or the network.
import { describe, expect, expectTypeOf, it } from "vitest";
import {
  cancelActiveBooking,
  placeBooking,
  type ActiveBooking,
  type Booking,
  type BookingError,
  type CancelledBooking,
} from "../domain/booking";

const request = { id: "bk-1", slot: "2026-12-24T19:00", partySize: 4 };

describe("placeBooking (∅ → active)", () => {
  it("places an active booking from a valid request", () => {
    expect(placeBooking(request)).toEqual({ ok: true, value: { status: "active", ...request } });
  });

  it.each([
    [{ ...request, partySize: 0 }, { kind: "invalid-party-size", max: 8 }],
    [{ ...request, partySize: 9 }, { kind: "invalid-party-size", max: 8 }],
    [{ ...request, partySize: 2.5 }, { kind: "invalid-party-size", max: 8 }],
    [{ ...request, slot: "2026-02-30T19:00" }, { kind: "invalid-slot" }],
    [{ ...request, slot: "2026-12-24T24:00" }, { kind: "invalid-slot" }],
    [{ ...request, slot: "2026-12-24 19:00" }, { kind: "invalid-slot" }],
    [{ ...request, id: "" }, { kind: "invalid-id" }],
    [{ ...request, id: "a/b" }, { kind: "invalid-id" }],
  ])("returns a typed error for %j", (input, error) => {
    expect(placeBooking(input)).toEqual({ ok: false, error });
  });

  it("accepts the boundaries of the party size", () => {
    expect(placeBooking({ ...request, partySize: 1 }).ok).toBe(true);
    expect(placeBooking({ ...request, partySize: 8 }).ok).toBe(true);
  });
});

describe("cancelActiveBooking (active → cancelled)", () => {
  it("cancels an active booking and keeps its fields", () => {
    const placed = placeBooking(request);
    if (!placed.ok) throw new Error("fixture request must be valid");
    expect(cancelActiveBooking(placed.value)).toEqual({ ok: true, value: { ...request, status: "cancelled" } });
  });

  it("rules out cancelled → cancelled in its type", () => {
    const cancelled = { status: "cancelled", ...request } as unknown as CancelledBooking;
    // @ts-expect-error a cancelled booking is not an input of the operation (the forbidden transition)
    cancelActiveBooking(cancelled);
    expectTypeOf(cancelActiveBooking).parameter(0).toEqualTypeOf<ActiveBooking>();
    // A booking of unknown state must be narrowed first (the use-case returns `already-cancelled` otherwise).
    expectTypeOf<Booking>().not.toExtend<ActiveBooking>();
  });

  it("declares its failures as values, not exceptions", () => {
    expectTypeOf(placeBooking(request)).toEqualTypeOf<
      { readonly ok: true; readonly value: ActiveBooking } | { readonly ok: false; readonly error: BookingError }
    >();
  });
});
