import { eq } from 'drizzle-orm';
import type { Db } from '../../../platform/db.ts';
import type { PaymentRepository } from '../application/ports.ts';
import type { Payment } from '../domain/payment.ts';
import { payments } from './schema.ts';

export class DrizzlePaymentRepository implements PaymentRepository {
  readonly #db: Db;
  constructor(db: Db) {
    this.#db = db;
  }

  async save(payment: Payment): Promise<void> {
    await this.#db.insert(payments).values(payment);
  }

  async findByBooking(bookingId: string): Promise<Payment | null> {
    const rows = await this.#db.select().from(payments).where(eq(payments.bookingId, bookingId));
    return rows[0] ?? null;
  }
}
