import { client } from '../api-client.ts';

/** Screen: the payment status of a booking. */
export async function loadPaymentStatus(bookingId: string) {
  const payment = await client.payment.byBooking.query({ bookingId });
  return payment ? payment.status : 'none';
}
