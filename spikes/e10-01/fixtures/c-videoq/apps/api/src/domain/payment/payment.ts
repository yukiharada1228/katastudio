import { err, ok, type Result } from '../../../../../packages/domain/src/result.ts';

export interface Payment {
  readonly id: string;
  readonly bookingId: string;
  readonly amount: number;
  readonly status: 'authorized';
}

export type PaymentError = { readonly kind: 'invalid-amount' };

export function authorize(id: string, bookingId: string, amount: number): Result<Payment, PaymentError> {
  if (!Number.isInteger(amount) || amount <= 0) return err({ kind: 'invalid-amount' });
  return ok({ id, bookingId, amount, status: 'authorized' });
}
