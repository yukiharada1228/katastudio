import { eq } from 'drizzle-orm';
import type { Db } from '../../db/d1/connection.ts';
import { payments } from '../../db/schema/sqlite/index.ts';
import type { PaymentsRepository } from '../contracts/payments.ts';

export function createD1PaymentsRepository(db: Db): PaymentsRepository {
  return {
    async save(payment) {
      await db.insert(payments).values(payment);
    },
    async findByBooking(bookingId) {
      const rows = await db.select().from(payments).where(eq(payments.bookingId, bookingId));
      return rows[0] ?? null;
    },
  };
}
