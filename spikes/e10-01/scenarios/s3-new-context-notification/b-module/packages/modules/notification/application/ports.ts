import type { Notice } from '../domain/notice.ts';

export interface NoticeRepository {
  listByBooking(bookingId: string): Promise<Notice[]>;
}
