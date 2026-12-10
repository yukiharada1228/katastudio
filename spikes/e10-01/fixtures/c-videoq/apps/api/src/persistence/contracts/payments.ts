import type { Payment } from '../../domain/payment/payment.ts';

export interface PaymentsRepository {
  save(payment: Payment): Promise<void>;
  findByBooking(bookingId: string): Promise<Payment | null>;
}
