import type { PaymentService } from '../../features/payment/service.ts';
import type { HandlersFor } from './shared.ts';

export function paymentHandlers(service: PaymentService): HandlersFor<'payment'> {
  return {
    'payment.byBooking': (input) => service.byBooking(input),
  };
}
