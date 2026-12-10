import { err, ok, type Result } from "../../../shared/result";
import { rescheduleActiveBooking, type ActiveBooking, type Booking, type BookingId, type RescheduleRequest } from "../domain/booking";
import { storageUnavailable, type BookingFailure } from "./failures";
import type { BookingDeps } from "./ports";

/** Changes the slot and party size of an active booking (E09-05). The change is recorded with the booking. */
export async function updateBooking(
  deps: BookingDeps,
  id: string,
  change: RescheduleRequest,
): Promise<Result<ActiveBooking, BookingFailure>> {
  let booking: Booking | null;
  try {
    booking = await deps.bookings.findById(id as BookingId);
  } catch {
    return err(storageUnavailable);
  }
  if (booking === null) return err({ kind: "not-found" });
  if (booking.status !== "active") return err({ kind: "already-cancelled", id: booking.id });

  const rescheduled = rescheduleActiveBooking({ booking, change });
  if (!rescheduled.ok) return rescheduled;
  let stored: "updated" | "stale";
  try {
    stored = await deps.bookings.reschedule(rescheduled.value, deps.newId());
  } catch {
    return err(storageUnavailable);
  }
  // Another request cancelled (or removed) it between the read and the write: nothing was stored.
  if (stored === "stale") return err({ kind: "already-cancelled", id: booking.id });
  return ok(rescheduled.value);
}
