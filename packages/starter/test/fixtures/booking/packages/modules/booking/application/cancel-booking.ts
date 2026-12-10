import { err, ok, type Result } from "../../../shared/result";
import { cancelActiveBooking, type Booking, type BookingId, type CancelledBooking } from "../domain/booking";
import { storageUnavailable, type BookingFailure } from "./failures";
import type { BookingDeps } from "./ports";

export async function cancelBooking(deps: BookingDeps, id: string): Promise<Result<CancelledBooking, BookingFailure>> {
  const bookingId = id as BookingId;
  let booking: Booking | null;
  try {
    booking = await deps.bookings.findById(bookingId);
  } catch {
    return err(storageUnavailable);
  }
  if (booking === null) return err({ kind: "not-found" });
  // The forbidden transition cancelled → cancelled is a typed failure, not an exception.
  if (booking.status !== "active") return err({ kind: "already-cancelled", id: booking.id });

  const cancelled = cancelActiveBooking(booking);
  if (!cancelled.ok) return cancelled;
  let stored: "updated" | "stale";
  try {
    stored = await deps.bookings.markCancelled(cancelled.value);
  } catch {
    return err(storageUnavailable);
  }
  // Another request cancelled it between the read and the write.
  if (stored === "stale") return err({ kind: "already-cancelled", id: booking.id });
  return ok(cancelled.value);
}
