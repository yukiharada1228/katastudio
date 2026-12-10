import { err, ok, type Result } from '../../../../shared/result.ts';
import type { BookingError, SlotUnavailable } from '../errors/booking-error.ts';
import type { CancelledBooking, ConfirmedBooking, PendingBooking } from '../states/booking-states.ts';
import type { BookingId } from '../values/booking-id.ts';
import type { Money } from '../values/money.ts';

// negative n-input-type: an input shape. It is not a domain element by itself.
export interface CreateBookingInput {
  readonly id: BookingId;
  readonly slot: string;
  readonly amount: number;
}

export function createBooking(input: CreateBookingInput): Result<PendingBooking, BookingError | SlotUnavailable> {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) return err({ kind: 'invalid-amount' });
  if (input.slot.endsWith('T00:00')) return err({ slot: input.slot, reason: 'closed' });
  return ok({ status: 'pending', id: input.id, slot: input.slot, amount: input.amount as Money });
}

export function confirmBooking(booking: PendingBooking): Result<ConfirmedBooking, BookingError> {
  return ok({ ...booking, status: 'confirmed', confirmedAt: booking.slot });
}

export function cancelBooking(booking: PendingBooking | ConfirmedBooking): Result<CancelledBooking, BookingError> {
  return ok({ status: 'cancelled', id: booking.id, slot: booking.slot, reason: 'customer' });
}

// negative n-inferred: an operation whose return type is left to inference. No transition may be derived from it.
export function rescheduleBooking(booking: PendingBooking) {
  return ok({ ...booking, slot: `${booking.slot}+1d` });
}

// negative n-predicate: a general exported function. It is not a business operation.
export function isWeekend(slot: string): boolean {
  const d = new Date(slot).getUTCDay();
  return d === 0 || d === 6;
}
