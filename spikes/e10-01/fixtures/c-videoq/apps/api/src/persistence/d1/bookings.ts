import { eq } from 'drizzle-orm';
import type { Db } from '../../db/d1/connection.ts';
import { bookings } from '../../db/schema/sqlite/index.ts';
import type { BookingsRepository } from '../contracts/bookings.ts';

export function createD1BookingsRepository(db: Db): BookingsRepository {
  return {
    async findById(id) {
      const rows = await db.select().from(bookings).where(eq(bookings.id, id));
      return rows[0] ?? null;
    },
    async save(booking) {
      await db.insert(bookings).values(booking).onConflictDoUpdate({ target: bookings.id, set: { status: booking.status } });
    },
  };
}
