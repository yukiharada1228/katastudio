import { client } from '../api-client.ts';

/** Screen: notices for a booking. */
export async function loadNotices(bookingId: string) {
  const notices = await client.notification.list.query({ bookingId });
  return notices.map((n) => n.message);
}
