import { client } from '../api-client.ts';

/** Screen: the booking form. Creates a booking and confirms it (which authorizes the payment). */
export async function submitBooking(form: { slot: string; customer: string; amount: number; partySize: number }) {
  const booking = await client.booking.create.mutate(form);
  return client.booking.confirm.mutate({ bookingId: booking.id });
}
