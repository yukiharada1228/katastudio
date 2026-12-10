import type { Payment } from '../../domain/payment/index.ts';
import type { PaymentDeps } from './authorize-payment.ts';

export async function getPaymentByBooking(deps: PaymentDeps, input: { bookingId: string }): Promise<Payment | null> {
  return deps.payments.findByBooking(input.bookingId);
}
