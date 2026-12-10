import type { Notice } from '../../domain/notification/notice.ts';
import type { NoticesRepository } from '../contracts/notices.ts';

export function createMemoryNoticesRepository(rows: Notice[] = []): NoticesRepository {
  return {
    async listByBooking(bookingId) {
      return rows.filter((n) => n.bookingId === bookingId);
    },
  };
}
