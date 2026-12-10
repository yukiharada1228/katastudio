import { err, ok, type Result } from "../../../shared/result";
import type { BookingId } from "../domain/booking";
import { storageUnavailable, type BookingFailure } from "./failures";
import type { BookingDeps, BookingHistory } from "./ports";

/** A booking with the changes recorded for it (E29-01: the JOIN of the fixture). */
export async function getBookingHistory(deps: BookingDeps, id: string): Promise<Result<BookingHistory, BookingFailure>> {
  let history: BookingHistory | null;
  try {
    history = await deps.bookings.findHistory(id as BookingId);
  } catch {
    return err(storageUnavailable);
  }
  return history === null ? err({ kind: "not-found" }) : ok(history);
}
