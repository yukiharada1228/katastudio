import type { NoticeRepository } from '../../application/notification/index.ts';
import type { Notice } from '../../domain/notification/index.ts';

export class MemoryNoticeRepository implements NoticeRepository {
  readonly rows: Notice[] = [];

  async listByBooking(bookingId: string): Promise<Notice[]> {
    return this.rows.filter((n) => n.bookingId === bookingId);
  }
}
