import { err, ok, type Result } from '../../../../../packages/domain/src/result.ts';

export type BookingStatus = 'pending' | 'confirmed';

export interface Booking {
  readonly id: string;
  readonly slot: string;
  readonly customer: string;
  readonly amount: number;
  readonly partySize: number;
  readonly status: BookingStatus;
}

export type BookingError = { readonly kind: 'invalid-amount' } | { readonly kind: 'invalid-party-size' } | { readonly kind: 'not-pending'; readonly status: BookingStatus };

export function newBooking(id: string, slot: string, customer: string, amount: number, partySize: number): Result<Booking, BookingError> {
  if (!Number.isInteger(amount) || amount <= 0) return err({ kind: 'invalid-amount' });
  if (!Number.isInteger(partySize) || partySize < 1 || partySize > 20) return err({ kind: 'invalid-party-size' });
  return ok({ id, slot, customer, amount, partySize, status: 'pending' });
}

export function confirm(booking: Booking): Result<Booking, BookingError> {
  if (booking.status !== 'pending') return err({ kind: 'not-pending', status: booking.status });
  return ok({ ...booking, status: 'confirmed' });
}
