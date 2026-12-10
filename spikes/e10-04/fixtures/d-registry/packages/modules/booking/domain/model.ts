// Explicit registration file (type-only). Each property names one declaration; the analyzer reads only this
// file's type literal and resolves each property to its declaration. Customer is deliberately NOT registered
// (negative n-unregistered: a forgotten registration).
import type { BookingError, SlotUnavailable } from './booking-error.ts';
import type { BookingId } from './booking-id.ts';
import type { cancelBooking, confirmBooking, createBooking, rescheduleBooking } from './booking-operations.ts';
import type { CancelledBooking, ConfirmedBooking, PendingBooking } from './booking-states.ts';
import type { Booking } from './booking.ts';
import type { Money } from './money.ts';
import type { NotificationChannel } from './notification-channel.ts';

export type BookingDomain = {
  readonly entities: { readonly Booking: Booking };
  readonly states: { readonly Booking: readonly [PendingBooking, ConfirmedBooking, CancelledBooking] };
  readonly values: { readonly BookingId: BookingId; readonly Money: Money; readonly NotificationChannel: NotificationChannel };
  readonly errors: { readonly BookingError: BookingError; readonly SlotUnavailable: SlotUnavailable };
  readonly operations: {
    readonly createBooking: typeof createBooking;
    readonly confirmBooking: typeof confirmBooking;
    readonly cancelBooking: typeof cancelBooking;
    readonly rescheduleBooking: typeof rescheduleBooking;
  };
};
