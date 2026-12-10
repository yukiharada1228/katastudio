// Ports of the booking module: what its use-cases need from the outside, in domain types only. The composition
// root binds them to adapters (Drizzle in the app, in-memory in tests).
import type { ActiveBooking, Booking, BookingId, CancelledBooking } from "../domain/booking";

export interface BookingRepository {
  findById(id: BookingId): Promise<Booking | null>;
  /** Stores a new booking. Its id is fresh (`BookingDeps.newId`). */
  add(booking: ActiveBooking): Promise<void>;
  /** Stores the cancellation only if the stored booking is still active; `stale` when it no longer is. */
  markCancelled(booking: CancelledBooking): Promise<"updated" | "stale">;
}

export interface BookingDeps {
  readonly bookings: BookingRepository;
  readonly newId: () => string;
}
