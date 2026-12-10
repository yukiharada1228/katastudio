import { err, type Result } from "../../../shared/result";
import { placeBooking, type ActiveBooking } from "../domain/booking";
import { storageUnavailable, type BookingFailure } from "./failures";
import type { BookingDeps } from "./ports";

export async function createBooking(
  deps: BookingDeps,
  input: { readonly slot: string; readonly partySize: number },
): Promise<Result<ActiveBooking, BookingFailure>> {
  const placed = placeBooking({ id: deps.newId(), slot: input.slot, partySize: input.partySize });
  if (!placed.ok) return placed;
  try {
    await deps.bookings.add(placed.value);
  } catch {
    return err(storageUnavailable);
  }
  return placed;
}
