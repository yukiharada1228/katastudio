import type { DomainError, ValueObject } from '../../../shared/domain-kit.ts';
import { err, ok, type Result } from '../../../shared/result.ts';

export type BookingId = ValueObject<'BookingId', string & { readonly __brand: 'BookingId' }>;
export type Money = ValueObject<'Money', number & { readonly __brand: 'Money' }>;
export type NotificationChannel = ValueObject<
  'NotificationChannel',
  { readonly kind: 'email'; readonly address: string } | { readonly kind: 'sms'; readonly phone: string }
>;

export type BookingError = DomainError<
  'BookingError',
  | { readonly kind: 'invalid-amount' }
  | { readonly kind: 'invalid-id' }
  | { readonly kind: 'not-pending'; readonly status: string }
  | { readonly kind: 'already-cancelled' }
>;
export type SlotUnavailable = DomainError<'SlotUnavailable', { readonly slot: string; readonly reason: 'closed' | 'full' }>;

// negative n-parse: a smart constructor that returns Result. It is not a business operation.
export function parseBookingId(raw: string): Result<BookingId, BookingError> {
  return /^bk_[a-z0-9]{6}$/.test(raw) ? ok(raw as BookingId) : err({ kind: 'invalid-id' });
}

// negative n-format: a general exported helper next to the value it formats.
export function formatYen(amount: Money): string {
  return `${amount.toLocaleString('ja-JP')}円`;
}

// negative n-const: a plain constant.
export const MAX_PARTY_SIZE = 8;
