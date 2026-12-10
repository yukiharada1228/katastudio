import { z } from 'zod';

export const notificationInputSchemas = {
  'notification.list': z.object({ bookingId: z.string().min(1) }),
};
