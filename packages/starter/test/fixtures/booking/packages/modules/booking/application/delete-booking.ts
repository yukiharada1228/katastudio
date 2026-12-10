import { err, ok, type Result } from "../../../shared/result";
import type { BookingId } from "../domain/booking";
import { storageUnavailable, type BookingFailure } from "./failures";
import type { BookingDeps } from "./ports";

/** Removes a booking in any state, with its recorded changes (E09-05). */
export async function deleteBooking(deps: BookingDeps, id: string): Promise<Result<{ readonly id: BookingId }, BookingFailure>> {
  let removed: "deleted" | "missing";
  try {
    removed = await deps.bookings.remove(id as BookingId);
  } catch {
    return err(storageUnavailable);
  }
  return removed === "missing" ? err({ kind: "not-found" }) : ok({ id: id as BookingId });
}
