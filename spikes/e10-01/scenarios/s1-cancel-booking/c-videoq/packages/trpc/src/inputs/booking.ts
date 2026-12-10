import { z } from 'zod';

export const bookingInputSchemas = {
  'booking.create': z.object({ slot: z.string().min(1), customer: z.string().min(1), amount: z.number().int().positive() }),
  'booking.confirm': z.object({ bookingId: z.string().min(1) }),
  'booking.cancel': z.object({ bookingId: z.string().min(1) }),
};
