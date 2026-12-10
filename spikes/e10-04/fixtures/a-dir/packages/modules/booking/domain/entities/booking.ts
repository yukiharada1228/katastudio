import type { CancelledBooking, ConfirmedBooking, PendingBooking } from '../states/booking-states.ts';

export type Booking = PendingBooking | ConfirmedBooking | CancelledBooking;

// negative n-helper-type: a read model shape kept next to the entity. It is not an entity.
export interface BookingRow {
  readonly id: string;
  readonly slot: string;
  readonly label: string;
}
