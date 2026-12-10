import { err, ok, type Result } from '../../../../../packages/domain/src/result.ts';

export type BookingStatus = 'pending' | 'confirmed' | 'cancelled';

export interface Booking {
  readonly id: string;
  readonly slot: string;
  readonly customer: string;
  readonly amount: number;
  readonly status: BookingStatus;
}

export type BookingError = { readonly kind: 'invalid-amount' } | { readonly kind: 'not-pending'; readonly status: BookingStatus };

export function newBooking(id: string, slot: string, customer: string, amount: number): Result<Booking, BookingError> {
  if (!Number.isInteger(amount) || amount <= 0) return err({ kind: 'invalid-amount' });
  return ok({ id, slot, customer, amount, status: 'pending' });
}

export function confirm(booking: Booking): Result<Booking, BookingError> {
  if (booking.status !== 'pending') return err({ kind: 'not-pending', status: booking.status });
  return ok({ ...booking, status: 'confirmed' });
}

export function cancel(booking: Booking): Result<Booking, BookingError> {
  if (booking.status === 'cancelled') return err({ kind: 'not-pending', status: booking.status });
  return ok({ ...booking, status: 'cancelled' });
}
