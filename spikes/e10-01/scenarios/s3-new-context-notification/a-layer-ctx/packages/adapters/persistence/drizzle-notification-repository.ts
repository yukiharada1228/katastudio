import { eq } from 'drizzle-orm';
import type { NoticeRepository } from '../../application/notification/index.ts';
import type { Notice } from '../../domain/notification/index.ts';
import type { Db } from '../../infrastructure/database/client.ts';
import { notices } from '../../infrastructure/database/schema/notification.ts';

export class DrizzleNoticeRepository implements NoticeRepository {
  readonly #db: Db;
  constructor(db: Db) {
    this.#db = db;
  }

  async listByBooking(bookingId: string): Promise<Notice[]> {
    return this.#db.select().from(notices).where(eq(notices.bookingId, bookingId));
  }
}
