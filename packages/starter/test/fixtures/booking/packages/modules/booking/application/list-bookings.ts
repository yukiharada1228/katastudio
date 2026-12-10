import { err, ok, type Result } from "../../../shared/result";
import type { Booking } from "../domain/booking";
import { storageUnavailable, type BookingFailure } from "./failures";
import type { BookingDeps } from "./ports";

export async function listBookings(deps: BookingDeps): Promise<Result<readonly Booking[], BookingFailure>> {
  try {
    return ok(await deps.bookings.list());
  } catch {
    return err(storageUnavailable);
  }
}
