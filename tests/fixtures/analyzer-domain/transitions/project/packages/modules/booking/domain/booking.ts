import type { Entity, State } from '../../../shared/domain-kit.ts';
import type { BookingId, Money } from './values.ts';

export type PendingBooking = State<'Booking', { readonly status: 'pending'; readonly id: BookingId; readonly slot: string; readonly amount: Money }>;
export type ConfirmedBooking = State<
  'Booking',
  { readonly status: 'confirmed'; readonly id: BookingId; readonly slot: string; readonly amount: Money; readonly confirmedAt: string }
>;
export type CancelledBooking = State<'Booking', { readonly status: 'cancelled'; readonly id: BookingId; readonly slot: string; readonly reason: string }>;

export type Booking = Entity<'Booking', PendingBooking | ConfirmedBooking | CancelledBooking>;
