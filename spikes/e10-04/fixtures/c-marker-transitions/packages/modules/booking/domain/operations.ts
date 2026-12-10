// Edge cases of transition derivation (review of E10-04): output unions, local aliases, entities and shapes that
// cannot be resolved to a declared state. The expected results are in src/truth.ts (TRANSITION_EDGES).
import type { Operation } from '../../../shared/domain-kit.ts';
import { ok } from '../../../shared/result.ts';
import type { Booking, CancelledBooking, ConfirmedBooking, PendingBooking } from './booking.ts';
import type { BookingError, BookingId, Money } from './values.ts';

// local (non-exported) aliases: followed to their definition, never shown as elements
type Next = CancelledBooking;
type Settled = ConfirmedBooking | CancelledBooking;
type Open = PendingBooking | ConfirmedBooking;
type Maybe<T> = T | undefined;

// e-out-union: a union output yields one candidate per state member
export const settleBooking: Operation<PendingBooking, ConfirmedBooking | CancelledBooking, BookingError> = (b) =>
  ok({ ...b, status: 'confirmed', confirmedAt: b.slot });

// e-out-alias: an alias of a state is followed
export const voidBooking: Operation<ConfirmedBooking, Next, BookingError> = (b) => ok({ status: 'cancelled', id: b.id, slot: b.slot, reason: 'void' });

// e-out-alias-union: an alias of a union is followed and expanded
export const decideBooking: Operation<PendingBooking, Settled, BookingError> = (b) =>
  ok({ status: 'cancelled', id: b.id, slot: b.slot, reason: 'declined' });

// e-in-alias-union: the same rules apply to the input
export const withdrawBooking: Operation<Open, CancelledBooking, BookingError> = (b) =>
  ok({ status: 'cancelled', id: b.id, slot: b.slot, reason: 'withdrawn' });

// e-out-paren: parentheses are transparent
// prettier-ignore
export const parenBooking: Operation<PendingBooking, (ConfirmedBooking), BookingError> = (b) =>
  ok({ ...b, status: 'confirmed', confirmedAt: b.slot });

// e-out-entity: the entity means "one of its states" -> no invented edges, a diagnostic instead
export const touchBooking: Operation<PendingBooking, Booking, BookingError> = (b) => ok(b);

// e-in-entity: an entity input is not a creation (∅) -> no edge, a diagnostic instead
export const closeBooking: Operation<Booking, CancelledBooking, BookingError> = (b) =>
  ok({ status: 'cancelled', id: b.id, slot: b.slot, reason: 'closed' });

// e-out-mixed-unknown: the state member still yields its edge; the unresolvable member is reported
export const tryBooking: Operation<PendingBooking, ConfirmedBooking | { readonly status: 'retry' }, BookingError> = (b) =>
  ok({ ...b, status: 'confirmed', confirmedAt: b.slot });

// e-in-unknown: an input that cannot be resolved is not a creation (∅) -> no edge, reported
export const importBooking: Operation<{ readonly raw: string }, PendingBooking, BookingError> = (i) =>
  ok({ status: 'pending', id: i.raw as BookingId, slot: i.raw, amount: 0 as Money });

// e-out-value: a non-state element output is an I/O pair only (no edge, nothing to report)
export const quoteBooking: Operation<PendingBooking, Money, BookingError> = (b) => ok(b.amount);

// e-out-generic: a generic alias may hide a state; it is not expanded here, so it is reported
export const peekBooking: Operation<PendingBooking, Maybe<ConfirmedBooking>, BookingError> = (b) =>
  ok(b.slot ? { ...b, status: 'confirmed', confirmedAt: b.slot } : undefined);
