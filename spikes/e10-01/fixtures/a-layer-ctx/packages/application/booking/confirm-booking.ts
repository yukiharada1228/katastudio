import { confirm, type Booking, type BookingError } from '../../domain/booking/index.ts';
import { err, type Result } from '../../domain/shared/result.ts';
import type { BookingRepository, PaymentPort } from './ports.ts';

export interface ConfirmBookingDeps {
  readonly bookings: BookingRepository;
  readonly payments: PaymentPort;
}

export type ConfirmBookingError = BookingError | { readonly kind: 'not-found' } | { readonly kind: 'payment-rejected' };

export async function confirmBooking(deps: ConfirmBookingDeps, input: { bookingId: string }): Promise<Result<Booking, ConfirmBookingError>> {
  const booking = await deps.bookings.findById(input.bookingId);
  if (!booking) return err({ kind: 'not-found' });
  const confirmed = confirm(booking);
  if (!confirmed.ok) return confirmed;
  const paid = await deps.payments.authorize({ bookingId: booking.id, amount: booking.amount });
  if (!paid.ok) return err({ kind: 'payment-rejected' });
  await deps.bookings.save(confirmed.value);
  return confirmed;
}
