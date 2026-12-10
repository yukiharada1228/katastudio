import type { Payment } from '../../domain/payment/payment.ts';
import type { PaymentsRepository } from '../contracts/payments.ts';

export function createMemoryPaymentsRepository(): PaymentsRepository {
  const rows: Payment[] = [];
  return {
    async save(payment) {
      rows.push(payment);
    },
    async findByBooking(bookingId) {
      return rows.find((p) => p.bookingId === bookingId) ?? null;
    },
  };
}
