import type { NoticeRepository } from '../application/ports.ts';
import type { Notice } from '../domain/notice.ts';

export class MemoryNoticeRepository implements NoticeRepository {
  readonly rows: Notice[] = [];

  async listByBooking(bookingId: string): Promise<Notice[]> {
    return this.rows.filter((n) => n.bookingId === bookingId);
  }
}
