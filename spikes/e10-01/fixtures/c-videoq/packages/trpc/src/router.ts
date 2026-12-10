import { t } from './init.ts';
import { bookingRouter } from './routers/booking.ts';
import { paymentRouter } from './routers/payment.ts';

export const appRouter = t.router({ booking: bookingRouter, payment: paymentRouter });
export type AppRouter = typeof appRouter;
