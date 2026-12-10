import type { Result } from '../../../../../packages/domain/src/result.ts';
import { authorize, type Payment, type PaymentError } from '../../domain/payment/payment.ts';
import type { PaymentsRepository } from '../../persistence/contracts/payments.ts';

export interface PaymentServiceDeps {
  readonly repository: PaymentsRepository;
  readonly newId: () => string;
}

export function createPaymentService(deps: PaymentServiceDeps) {
  return {
    async authorize(input: { bookingId: string; amount: number }): Promise<Result<Payment, PaymentError>> {
      const authorized = authorize(deps.newId(), input.bookingId, input.amount);
      if (authorized.ok) await deps.repository.save(authorized.value);
      return authorized;
    },
    async byBooking(input: { bookingId: string }): Promise<Payment | null> {
      return deps.repository.findByBooking(input.bookingId);
    },
  };
}

export type PaymentService = ReturnType<typeof createPaymentService>;
