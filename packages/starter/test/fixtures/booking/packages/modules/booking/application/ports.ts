// Ports of the booking module: what its use-cases need from the outside, in domain types only. The composition
// root binds them to adapters (Drizzle in the app, in-memory in tests).
import type { ActiveBooking, Booking, BookingId, CancelledBooking } from "../domain/booking";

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
}

export interface BookingDeps {
  readonly bookings: BookingRepository;
  readonly newId: () => string;
}
