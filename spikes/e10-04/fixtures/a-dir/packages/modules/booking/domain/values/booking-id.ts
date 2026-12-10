import { err, ok, type Result } from '../../../../shared/result.ts';
import type { BookingError } from '../errors/booking-error.ts';

export type BookingId = string & { readonly __brand: 'BookingId' };

// negative n-parse: a smart constructor that returns Result. It is not a business operation.
export function parseBookingId(raw: string): Result<BookingId, BookingError> {
  return /^bk_[a-z0-9]{6}$/.test(raw) ? ok(raw as BookingId) : err({ kind: 'invalid-id' });
}
