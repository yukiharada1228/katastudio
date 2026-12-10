import { err, ok, type Result } from "../../../shared/result";
import { storageUnavailable, type BookingFailure } from "./failures";
import type { BookingDeps, BookingSummary } from "./ports";

/** Totals over all bookings (E29-01: the aggregations of the fixture). */
export async function summarizeBookings(deps: BookingDeps): Promise<Result<BookingSummary, BookingFailure>> {
  try {
    return ok(await deps.bookings.summarize());
  } catch {
    return err(storageUnavailable);
  }
}
