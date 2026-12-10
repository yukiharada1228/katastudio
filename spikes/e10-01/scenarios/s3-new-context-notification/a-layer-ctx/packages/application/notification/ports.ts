import type { Notice } from '../../domain/notification/index.ts';

export interface NoticeRepository {
  listByBooking(bookingId: string): Promise<Notice[]>;
}
