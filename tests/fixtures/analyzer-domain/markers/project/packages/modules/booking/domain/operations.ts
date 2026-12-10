import type { Operation } from '../../../shared/domain-kit.ts';
import { err, ok } from '../../../shared/result.ts';
import type { CancelledBooking, ConfirmedBooking, PendingBooking } from './booking.ts';
import type { BookingError, BookingId, Money, SlotUnavailable } from './values.ts';

// negative n-input-type: an input shape. It is not a domain element by itself.
export interface CreateBookingInput {
  readonly id: BookingId;
  readonly slot: string;
  readonly amount: number;
}

// `satisfies` form: the marker supplies the declared input / success / error types.
export const createBooking = ((input: CreateBookingInput) => {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) return err<BookingError>({ kind: 'invalid-amount' });
  if (input.slot.endsWith('T00:00')) return err<SlotUnavailable>({ slot: input.slot, reason: 'closed' });
  return ok<PendingBooking>({ status: 'pending', id: input.id, slot: input.slot, amount: input.amount as Money });
}) satisfies Operation<CreateBookingInput, PendingBooking, BookingError | SlotUnavailable>;

// annotation form
export const confirmBooking: Operation<PendingBooking, ConfirmedBooking, BookingError> = (booking) =>
  ok({ ...booking, status: 'confirmed', confirmedAt: booking.slot });

export const cancelBooking: Operation<PendingBooking | ConfirmedBooking, CancelledBooking, BookingError> = (booking) =>
  ok({ status: 'cancelled', id: booking.id, slot: booking.slot, reason: 'customer' });

// negative n-inferred: an operation without a marker; its return type is left to inference.
export const rescheduleBooking = (booking: PendingBooking) => ok({ ...booking, slot: `${booking.slot}+1d` });

// negative n-predicate: a general exported function. It is not a business operation.
export function isWeekend(slot: string): boolean {
  const d = new Date(slot).getUTCDay();
  return d === 0 || d === 6;
}
