import { z } from 'zod';

export const paymentInputSchemas = {
  'payment.byBooking': z.object({ bookingId: z.string().min(1) }),
};
