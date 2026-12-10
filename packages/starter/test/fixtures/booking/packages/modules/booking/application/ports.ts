// Ports of the booking module: what its use-cases need from the outside, in domain types only. The composition
// root binds them to adapters (Drizzle in the app, in-memory in tests). Every method rejects with the shared
// PersistenceError only (packages/shared/persistence-error.ts), never with a Drizzle or D1 error.
import type { ActiveBooking, Booking, BookingId, CancelledBooking, PartySize, Slot } from "../domain/booking";

/** A recorded reschedule: what the booking was changed to (one row of booking_changes). */
export interface BookingChange {
  readonly id: string;
  readonly slot: Slot;
  readonly partySize: PartySize;
}

/** A booking with every change recorded for it, changes ordered by id (a JOIN in the Drizzle adapter). */
export interface BookingHistory {
  readonly booking: Booking;
  readonly changes: readonly BookingChange[];
}

/** Totals over all stored bookings (aggregations in the Drizzle adapter). Every count is 0 on an empty store. */
export interface BookingSummary {
  readonly activeBookings: number;
  readonly cancelledBookings: number;
  /** Sum of the party sizes of the active bookings; 0 when there is none (SQL SUM gives NULL there). */
  readonly activeGuests: number;
  /** Recorded changes, over all bookings. */
  readonly changes: number;
  /** Bookings that have at least one recorded change. */
  readonly changedBookings: number;
}

export interface BookingRepository {
  findById(id: BookingId): Promise<Booking | null>;
  /** At most `limit` bookings, by slot and then id (the API's `booking.list` and the web fixture's list screen). */
  list(limit: number): Promise<readonly Booking[]>;
  /** Stores a new booking. Its id is fresh (`BookingDeps.newId`). */
  add(booking: ActiveBooking): Promise<void>;
  /** Stores the cancellation only if the stored booking is still active; `stale` when it no longer is. */
  markCancelled(booking: CancelledBooking): Promise<"updated" | "stale">;
  /**
   * Stores the new slot and party size and records the change under `changeId`, both or neither (E09-05), and only
   * if the stored booking is still active; `stale` when it no longer is (or is gone).
   */
  reschedule(booking: ActiveBooking, changeId: string): Promise<"updated" | "stale">;
  /** Removes the booking and its recorded changes, both or neither; `missing` when there was no such booking. */
  remove(id: BookingId): Promise<"deleted" | "missing">;
  /** The booking and its recorded changes; null when there is no such booking. */
  findHistory(id: BookingId): Promise<BookingHistory | null>;
  summarize(): Promise<BookingSummary>;
}

export interface BookingDeps {
  readonly bookings: BookingRepository;
  readonly newId: () => string;
}
