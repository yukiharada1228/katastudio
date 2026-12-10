import { createPaymentService } from '../features/payment/service.ts';
import type { Persistence } from './persistence.ts';

export function paymentService(p: Persistence, newId: () => string) {
  return createPaymentService({ repository: p.payments, newId });
}
