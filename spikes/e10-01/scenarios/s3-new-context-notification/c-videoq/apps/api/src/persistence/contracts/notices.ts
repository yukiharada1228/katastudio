import type { Notice } from '../../domain/notification/notice.ts';

export interface NoticesRepository {
  listByBooking(bookingId: string): Promise<Notice[]>;
}
