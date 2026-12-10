import { t } from '../../../platform/trpc.ts';
import type { PaymentDeps } from '../application/authorize-payment.ts';
import { getPaymentByBooking } from '../application/get-payment.ts';
import { paymentByBookingInput } from '../contracts.ts';

export function paymentRouter(deps: PaymentDeps) {
  return t.router({
    byBooking: t.procedure.input(paymentByBookingInput).query(({ input }) => getPaymentByBooking(deps, input)),
  });
}
