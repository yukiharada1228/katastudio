import type { BookingId } from '../values/booking-id.ts';
import type { Money } from '../values/money.ts';

export interface PendingBooking {
  readonly status: 'pending';
  readonly id: BookingId;
  readonly slot: string;
  readonly amount: Money;
}

export interface ConfirmedBooking {
  readonly status: 'confirmed';
  readonly id: BookingId;
  readonly slot: string;
  readonly amount: Money;
  readonly confirmedAt: string;
}

export interface CancelledBooking {
  readonly status: 'cancelled';
  readonly id: BookingId;
  readonly slot: string;
  readonly reason: string;
}
