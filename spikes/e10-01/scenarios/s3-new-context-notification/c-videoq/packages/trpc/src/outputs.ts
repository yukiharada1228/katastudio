import { z } from 'zod';

const booking = z.object({
  id: z.string(),
  slot: z.string(),
  customer: z.string(),
  amount: z.number(),
  status: z.enum(['pending', 'confirmed']),
});
const notice = z.object({ id: z.string(), bookingId: z.string(), message: z.string() });
const payment = z.object({ id: z.string(), bookingId: z.string(), amount: z.number(), status: z.enum(['authorized']) });

/** Aggregate of every procedure output (VideoQ: outputs.ts). */
export const outputSchemas = {
  'booking.create': booking,
  'booking.confirm': booking,
  'payment.byBooking': payment.nullable(),
  'notification.list': z.array(notice),
};
