import { client } from '../api-client.ts';

/** Screen: cancel a booking. */
export async function cancelBooking(bookingId: string) {
  const booking = await client.booking.cancel.mutate({ bookingId });
  return booking.status;
}
