import { eq } from 'drizzle-orm';
import type { Db } from '../../../platform/db.ts';
import type { NoticeRepository } from '../application/ports.ts';
import type { Notice } from '../domain/notice.ts';
import { notices } from './schema.ts';

export class DrizzleNoticeRepository implements NoticeRepository {
  readonly #db: Db;
  constructor(db: Db) {
    this.#db = db;
  }

  async listByBooking(bookingId: string): Promise<Notice[]> {
    return this.#db.select().from(notices).where(eq(notices.bookingId, bookingId));
  }
}
