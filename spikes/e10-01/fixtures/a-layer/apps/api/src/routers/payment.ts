import { getPaymentByBooking, type PaymentDeps } from '../../../../packages/application/payment/index.ts';
import { paymentByBookingInput } from '../../../../packages/contracts/payment.ts';
import { t } from '../trpc.ts';

export function paymentRouter(deps: PaymentDeps) {
  return t.router({
    byBooking: t.procedure.input(paymentByBookingInput).query(({ input }) => getPaymentByBooking(deps, input)),
  });
}
