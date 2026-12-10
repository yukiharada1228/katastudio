import type { Notice } from '../domain/notice.ts';
import type { NoticeRepository } from './ports.ts';

export async function listNotices(deps: { readonly notices: NoticeRepository }, input: { bookingId: string }): Promise<Notice[]> {
  return deps.notices.listByBooking(input.bookingId);
}
