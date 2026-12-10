import { err, type Result } from '../../../../../packages/domain/src/result.ts';
import { cancel, confirm, newBooking, type Booking, type BookingError } from '../../domain/booking/booking.ts';
import type { BookingsRepository } from '../../persistence/contracts/bookings.ts';

/** Owned by booking (the consumer). The integration wires it to the payment feature. */
export interface PaymentPort {
  authorize(input: { bookingId: string; amount: number }): Promise<{ readonly ok: boolean }>;
}

export interface BookingServiceDeps {
  readonly repository: BookingsRepository;
  readonly payments: PaymentPort;
  readonly newId: () => string;
}

export type ConfirmBookingError = BookingError | { readonly kind: 'not-found' } | { readonly kind: 'payment-rejected' };

export function createBookingService(deps: BookingServiceDeps) {
  return {
    async create(input: { slot: string; customer: string; amount: number }): Promise<Result<Booking, BookingError>> {
      const created = newBooking(deps.newId(), input.slot, input.customer, input.amount);
      if (created.ok) await deps.repository.save(created.value);
      return created;
    },
    async confirm(input: { bookingId: string }): Promise<Result<Booking, ConfirmBookingError>> {
      const booking = await deps.repository.findById(input.bookingId);
      if (!booking) return err({ kind: 'not-found' });
      const confirmed = confirm(booking);
      if (!confirmed.ok) return confirmed;
      const paid = await deps.payments.authorize({ bookingId: booking.id, amount: booking.amount });
      if (!paid.ok) return err({ kind: 'payment-rejected' });
      await deps.repository.save(confirmed.value);
      return confirmed;
    },
    async cancel(input: { bookingId: string }): Promise<Result<Booking, BookingError | { readonly kind: 'not-found' }>> {
      const booking = await deps.repository.findById(input.bookingId);
      if (!booking) return err({ kind: 'not-found' });
      const cancelled = cancel(booking);
      if (cancelled.ok) await deps.repository.save(cancelled.value);
      return cancelled;
    },
  };
}

export type BookingService = ReturnType<typeof createBookingService>;
