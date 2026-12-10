import { z } from 'zod';

export const createBookingInput = z.object({
  slot: z.string().min(1),
  customer: z.string().min(1),
  amount: z.number().int().positive(),
});

export const confirmBookingInput = z.object({ bookingId: z.string().min(1) });

export const cancelBookingInput = z.object({ bookingId: z.string().min(1) });
