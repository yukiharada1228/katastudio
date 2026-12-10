import { err, ok, type Result } from "../../../shared/result";
import type { Booking } from "../domain/booking";
import { storageUnavailable, type BookingFailure } from "./failures";
import type { BookingDeps } from "./ports";

/** The most bookings one call returns. */
export const MAX_LIST_LIMIT = 100;

export async function listBookings(deps: BookingDeps, limit: number = MAX_LIST_LIMIT): Promise<Result<readonly Booking[], BookingFailure>> {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIST_LIMIT) return err({ kind: "invalid-limit", max: MAX_LIST_LIMIT });
  try {
    return ok(await deps.bookings.list(limit));
  } catch {
    return err(storageUnavailable);
  }
}
