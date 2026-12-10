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

/**
 * fixtures/c-marker-transitions (approach c-marker): edge cases of transition derivation, written before the run.
 * Every declared input/output member either yields its edge or is reported as a `domain/transition/*` diagnostic.
 */
export const TRANSITION_EDGES: { readonly transitions: readonly string[]; readonly diagnostics: readonly string[] } = {
  transitions: [
    'decideBooking|PendingBooking|CancelledBooking',
    'decideBooking|PendingBooking|ConfirmedBooking',
    'parenBooking|PendingBooking|ConfirmedBooking',
    'settleBooking|PendingBooking|CancelledBooking',
    'settleBooking|PendingBooking|ConfirmedBooking',
    'tryBooking|PendingBooking|ConfirmedBooking',
    'voidBooking|ConfirmedBooking|CancelledBooking',
    'withdrawBooking|ConfirmedBooking|CancelledBooking',
    'withdrawBooking|PendingBooking|CancelledBooking',
  ],
  diagnostics: [
    'domain/transition/entity-input|closeBooking: Booking',
    'domain/transition/entity-output|touchBooking: Booking',
    'domain/transition/unresolved-input|importBooking: { readonly raw: string }',
    'domain/transition/unresolved-output|peekBooking: Maybe<ConfirmedBooking>',
    "domain/transition/unresolved-output|tryBooking: { readonly status: 'retry' }",
  ],
};
