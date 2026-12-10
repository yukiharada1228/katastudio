import { z } from 'zod';

export const listNoticesInput = z.object({ bookingId: z.string().min(1) });
