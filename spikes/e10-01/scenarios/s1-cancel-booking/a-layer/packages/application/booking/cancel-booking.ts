import { cancel, type Booking, type BookingError } from '../../domain/booking/index.ts';
import { err, type Result } from '../../domain/shared/result.ts';
import type { BookingRepository } from './ports.ts';

export async function cancelBooking(
  deps: { readonly bookings: BookingRepository },
  input: { bookingId: string },
): Promise<Result<Booking, BookingError | { readonly kind: 'not-found' }>> {
  const booking = await deps.bookings.findById(input.bookingId);
  if (!booking) return err({ kind: 'not-found' });
  const cancelled = cancel(booking);
  if (cancelled.ok) await deps.bookings.save(cancelled.value);
  return cancelled;
}
