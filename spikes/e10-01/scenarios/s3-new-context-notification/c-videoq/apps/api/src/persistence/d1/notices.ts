import { eq } from 'drizzle-orm';
import type { Db } from '../../db/d1/connection.ts';
import { notices } from '../../db/schema/sqlite/index.ts';
import type { NoticesRepository } from '../contracts/notices.ts';

export function createD1NoticesRepository(db: Db): NoticesRepository {
  return {
    async listByBooking(bookingId) {
      return db.select().from(notices).where(eq(notices.bookingId, bookingId));
    },
  };
}
