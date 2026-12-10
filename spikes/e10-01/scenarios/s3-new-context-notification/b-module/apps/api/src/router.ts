import { bookingRouter, type ConfirmBookingDeps, type CreateBookingDeps } from '../../../packages/modules/booking/index.ts';
import { notificationRouter, type NoticeRepository } from '../../../packages/modules/notification/index.ts';
import { paymentRouter, type PaymentDeps } from '../../../packages/modules/payment/index.ts';
import { t } from '../../../packages/platform/trpc.ts';

export interface AppDeps {
  readonly booking: CreateBookingDeps & ConfirmBookingDeps;
  readonly payment: PaymentDeps;
  readonly notification: { readonly notices: NoticeRepository };
}

export function createAppRouter(deps: AppDeps) {
  return t.router({ booking: bookingRouter(deps.booking), payment: paymentRouter(deps.payment), notification: notificationRouter(deps.notification) });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
