import type { ConfirmBookingDeps, CreateBookingDeps } from '../../../packages/application/booking/index.ts';
import type { NoticeRepository } from '../../../packages/application/notification/index.ts';
import type { PaymentDeps } from '../../../packages/application/payment/index.ts';
import { bookingRouter } from './routers/booking.ts';
import { notificationRouter } from './routers/notification.ts';
import { paymentRouter } from './routers/payment.ts';
import { t } from './trpc.ts';

export interface AppDeps {
  readonly booking: CreateBookingDeps & ConfirmBookingDeps;
  readonly payment: PaymentDeps;
  readonly notification: { readonly notices: NoticeRepository };
}

export function createAppRouter(deps: AppDeps) {
  return t.router({ booking: bookingRouter(deps.booking), payment: paymentRouter(deps.payment), notification: notificationRouter(deps.notification) });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
