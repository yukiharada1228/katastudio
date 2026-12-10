import { z } from 'zod';

export const paymentByBookingInput = z.object({ bookingId: z.string().min(1) });
