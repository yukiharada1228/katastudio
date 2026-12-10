// Domain of the booking fixture: pure types, operations and errors. No package, no I/O, no clock (ADR-041).
import type { DomainError, Entity, Operation, State, ValueObject } from "../../../shared/domain-kit";
import { err, ok } from "../../../shared/result";

const MAX_PARTY_SIZE = 8;
const SLOT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

export type BookingId = ValueObject<"BookingId", string & { readonly __brand: "BookingId" }>;
/** Local start time of the booking, `YYYY-MM-DDTHH:MM`. */
export type Slot = ValueObject<"Slot", string & { readonly __brand: "Slot" }>;
export type PartySize = ValueObject<"PartySize", number & { readonly __brand: "PartySize" }>;

interface BookingFields {
  readonly id: BookingId;
  readonly slot: Slot;
  readonly partySize: PartySize;
}

export type ActiveBooking = State<"Booking", BookingFields & { readonly status: "active" }>;
export type CancelledBooking = State<"Booking", BookingFields & { readonly status: "cancelled" }>;
export type Booking = Entity<"Booking", ActiveBooking | CancelledBooking>;

export type BookingError = DomainError<
  "BookingError",
  | { readonly kind: "invalid-id" }
  | { readonly kind: "invalid-slot" }
  | { readonly kind: "invalid-party-size"; readonly max: number }
  | { readonly kind: "already-cancelled"; readonly id: BookingId }
>;

/** What a new booking is made from. An input shape, not a domain element. */
export interface BookingRequest {
  readonly id: string;
  readonly slot: string;
  readonly partySize: number;
}

function isSlot(value: string): value is Slot {
  const m = SLOT_PATTERN.exec(value);
  if (!m) return false;
  const [year, month, day, hour, minute] = m.slice(1).map(Number) as [number, number, number, number, number];
  const date = new Date(Date.UTC(year, month - 1, day, hour, minute));
  // Rejects 2026-02-30 and 24:00, which Date would roll over.
  return date.getUTCMonth() === month - 1 && date.getUTCDate() === day && date.getUTCHours() === hour;
}

function isPartySize(value: number): value is PartySize {
  return Number.isInteger(value) && value >= 1 && value <= MAX_PARTY_SIZE;
}

/** ∅ → active. */
export const placeBooking: Operation<BookingRequest, ActiveBooking, BookingError> = (request) => {
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(request.id)) return err({ kind: "invalid-id" });
  if (!isSlot(request.slot)) return err({ kind: "invalid-slot" });
  if (!isPartySize(request.partySize)) return err({ kind: "invalid-party-size", max: MAX_PARTY_SIZE });
  return ok({ status: "active", id: request.id as BookingId, slot: request.slot, partySize: request.partySize });
};

/** What a booking is changed to. An input shape, not a domain element. */
export interface RescheduleRequest {
  readonly slot: string;
  readonly partySize: number;
}

/** active → active with a new slot and party size (E09-05). Same rules as a new booking. */
export const rescheduleActiveBooking: Operation<
  { readonly booking: ActiveBooking; readonly change: RescheduleRequest },
  ActiveBooking,
  BookingError
> = ({ booking, change }) => {
  if (!isSlot(change.slot)) return err({ kind: "invalid-slot" });
  if (!isPartySize(change.partySize)) return err({ kind: "invalid-party-size", max: MAX_PARTY_SIZE });
  return ok({ ...booking, slot: change.slot, partySize: change.partySize });
};

/**
 * active → cancelled. A cancelled booking is not a valid input: the type rules the transition out, and a caller
 * holding a `Booking` of unknown state reports `already-cancelled` (application/cancel-booking.ts).
 */
export const cancelActiveBooking: Operation<ActiveBooking, CancelledBooking, never> = (booking) =>
  ok({ ...booking, status: "cancelled" });
