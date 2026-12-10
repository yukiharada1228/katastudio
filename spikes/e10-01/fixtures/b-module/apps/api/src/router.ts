import { bookingRouter, type ConfirmBookingDeps, type CreateBookingDeps } from '../../../packages/modules/booking/index.ts';
import { paymentRouter, type PaymentDeps } from '../../../packages/modules/payment/index.ts';
import { t } from '../../../packages/platform/trpc.ts';

export interface AppDeps {
  readonly booking: CreateBookingDeps & ConfirmBookingDeps;
  readonly payment: PaymentDeps;
}

export function createAppRouter(deps: AppDeps) {
  return t.router({ booking: bookingRouter(deps.booking), payment: paymentRouter(deps.payment) });
}

export type AppRouter = ReturnType<typeof createAppRouter>;
