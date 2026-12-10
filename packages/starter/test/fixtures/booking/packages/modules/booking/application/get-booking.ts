import { err, ok, type Result } from "../../../shared/result";
import type { Booking, BookingId } from "../domain/booking";
import { storageUnavailable, type BookingFailure } from "./failures";
import type { BookingDeps } from "./ports";

export async function getBooking(deps: BookingDeps, id: string): Promise<Result<Booking, BookingFailure>> {
  let booking: Booking | null;
  try {
    booking = await deps.bookings.findById(id as BookingId);
  } catch {
    return err(storageUnavailable);
  }
  return booking === null ? err({ kind: "not-found" }) : ok(booking);
}
