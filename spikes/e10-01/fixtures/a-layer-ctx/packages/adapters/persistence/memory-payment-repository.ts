import type { PaymentRepository } from '../../application/payment/index.ts';
import type { Payment } from '../../domain/payment/index.ts';

export class MemoryPaymentRepository implements PaymentRepository {
  readonly #rows: Payment[] = [];

  async save(payment: Payment): Promise<void> {
    this.#rows.push(payment);
  }

  async findByBooking(bookingId: string): Promise<Payment | null> {
    return this.#rows.find((p) => p.bookingId === bookingId) ?? null;
  }
}
