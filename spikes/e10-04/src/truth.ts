// The intended domain model of every fixture (same business, same intent). Written before the first run.
import type { Kind } from './extract.ts';

export const ELEMENTS: Readonly<Record<string, Kind>> = {
  Booking: 'entity',
  Customer: 'entity',
  PendingBooking: 'state',
  ConfirmedBooking: 'state',
  CancelledBooking: 'state',
  BookingId: 'value',
  Money: 'value',
  NotificationChannel: 'value',
  BookingError: 'error',
  SlotUnavailable: 'error',
  createBooking: 'operation',
  confirmBooking: 'operation',
  cancelBooking: 'operation',
  rescheduleBooking: 'operation',
};

/** exported, but not domain elements: classifying any of these is an over-detection (false positive) */
export const NON_ELEMENTS: readonly string[] = ['BookingRow', 'CreateBookingInput', 'parseBookingId', 'formatYen', 'MAX_PARTY_SIZE', 'isWeekend'];

/** expected transition candidates; rescheduleBooking has an inferred return type and must yield none */
export const TRANSITIONS: readonly string[] = [
  'createBooking|∅|PendingBooking',
  'confirmBooking|PendingBooking|ConfirmedBooking',
  'cancelBooking|PendingBooking|CancelledBooking',
  'cancelBooking|ConfirmedBooking|CancelledBooking',
];
