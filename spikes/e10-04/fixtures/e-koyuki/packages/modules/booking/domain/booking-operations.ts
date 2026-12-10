// The same operations written with koyuki@1.1.0 `koyuki/core` (README: "Domain" import). Entities, values,
// states and errors stay plain TypeScript types: Koyuki has no declaration API for them.
import { err, ok, workflow, type Result } from 'koyuki/core';
import type { BookingError, SlotUnavailable } from './booking-error.ts';
import type { CancelledBooking, ConfirmedBooking, PendingBooking } from './booking-states.ts';
import type { BookingId } from './booking-id.ts';
import type { Money } from './money.ts';

// negative n-input-type: an input shape. It is not a domain element by itself.
export interface CreateBookingInput {
  readonly id: BookingId;
  readonly slot: string;
  readonly amount: number;
}

const validateAmount = (input: CreateBookingInput): Result<CreateBookingInput, BookingError> =>
  Number.isSafeInteger(input.amount) && input.amount > 0 ? ok(input) : err({ kind: 'invalid-amount' });
const checkSlot = (input: CreateBookingInput): Result<CreateBookingInput, SlotUnavailable> =>
  input.slot.endsWith('T00:00') ? err({ slot: input.slot, reason: 'closed' }) : ok(input);
const open = (input: CreateBookingInput): Result<PendingBooking, never> =>
  ok({ status: 'pending', id: input.id, slot: input.slot, amount: input.amount as Money });

export const createBooking = workflow('validate-amount', validateAmount).then('check-slot', checkSlot).then('open-booking', open);

export const confirmBooking = workflow(
  'confirm-booking',
  (booking: PendingBooking): Result<ConfirmedBooking, BookingError> => ok({ ...booking, status: 'confirmed', confirmedAt: booking.slot }),
);

export const cancelBooking = workflow(
  'cancel-booking',
  (booking: PendingBooking | ConfirmedBooking): Result<CancelledBooking, BookingError> =>
    ok({ status: 'cancelled', id: booking.id, slot: booking.slot, reason: 'customer' }),
);

// negative n-inferred + n-computed-name: the step name is not a literal and the return type is inferred.
const verb = 'reschedule';
export const rescheduleBooking = workflow(`${verb}-booking`, (booking: PendingBooking) => ok({ ...booking, slot: `${booking.slot}+1d` }));

// negative n-predicate: a general exported function. It is not a business operation.
export function isWeekend(slot: string): boolean {
  const d = new Date(slot).getUTCDay();
  return d === 0 || d === 6;
}
