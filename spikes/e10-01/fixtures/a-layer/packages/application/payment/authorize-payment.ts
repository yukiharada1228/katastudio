import { authorize, type Payment, type PaymentError } from '../../domain/payment/index.ts';
import type { Result } from '../../domain/shared/result.ts';
import type { PaymentRepository } from './ports.ts';

export interface PaymentDeps {
  readonly payments: PaymentRepository;
  readonly newId: () => string;
}

export async function authorizePayment(
  deps: PaymentDeps,
  input: { bookingId: string; amount: number },
): Promise<Result<Payment, PaymentError>> {
  const authorized = authorize(deps.newId(), input.bookingId, input.amount);
  if (authorized.ok) await deps.payments.save(authorized.value);
  return authorized;
}
