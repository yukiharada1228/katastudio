import type { Payment } from '../domain/payment.ts';

export interface PaymentRepository {
  save(payment: Payment): Promise<void>;
  findByBooking(bookingId: string): Promise<Payment | null>;
}
