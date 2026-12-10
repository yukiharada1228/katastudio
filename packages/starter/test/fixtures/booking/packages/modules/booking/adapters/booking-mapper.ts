// Mapper of the booking adapter (E29-01): Drizzle rows → domain values and port read models. Row types come from
// the schema (`$inferSelect`) and never leave the adapters; the port speaks domain types only (ADR-041).
import type { BookingChange, BookingHistory, BookingSummary } from "../application/ports";
import type { Booking, BookingId, PartySize, Slot } from "../domain/booking";
import type { bookingChanges, bookings } from "./schema";

export type BookingRow = typeof bookings.$inferSelect;
export type BookingChangeRow = typeof bookingChanges.$inferSelect;

export function toBooking(row: BookingRow): Booking {
  // Rows were written from domain values by this adapter, so they are not parsed again.
  const fields = { id: row.id as BookingId, slot: row.slot as Slot, partySize: row.partySize as PartySize };
  return row.status === "active" ? { ...fields, status: "active" } : { ...fields, status: "cancelled" };
}

export function toBookingChange(row: BookingChangeRow): BookingChange {
  return { id: row.id, slot: row.slot as Slot, partySize: row.partySize as PartySize };
}

/**
 * The rows of `bookings LEFT JOIN booking_changes` for one booking (one row per change, or one row with a null
 * change when there is none) → the history; null when there is no row (no such booking).
 */
export function toBookingHistory(rows: readonly { booking: BookingRow; change: BookingChangeRow | null }[]): BookingHistory | null {
  const first = rows[0];
  if (first === undefined) return null;
  const changes = rows.flatMap(({ change }) => (change === null ? [] : [toBookingChange(change)]));
  return { booking: toBooking(first.booking), changes };
}

/** The rows of the summary's aggregations. A count is a number; SUM is a string (drizzle-orm keeps its precision) and NULL over no row. */
export interface BookingTotals {
  readonly active: { readonly bookings: number; readonly guests: string | null } | undefined;
  readonly cancelled: { readonly bookings: number } | undefined;
  readonly changes: { readonly changes: number; readonly changedBookings: number } | undefined;
}

export function toBookingSummary(totals: BookingTotals): BookingSummary {
  return {
    activeBookings: totals.active?.bookings ?? 0,
    cancelledBookings: totals.cancelled?.bookings ?? 0,
    activeGuests: totals.active?.guests == null ? 0 : Number(totals.active.guests),
    changes: totals.changes?.changes ?? 0,
    changedBookings: totals.changes?.changedBookings ?? 0,
  };
}
