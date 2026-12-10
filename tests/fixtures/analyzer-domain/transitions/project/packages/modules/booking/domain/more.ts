// E15-01 additions to the E10-04 edge cases: shapes the declared signature cannot resolve to a state. Each one is a
// `domain/transition/*` diagnostic, never a guessed edge and never silently dropped.
import type { Operation } from '../../../shared/domain-kit.ts';
import { ok } from '../../../shared/result.ts';
import type { CancelledBooking, ConfirmedBooking, PendingBooking } from './booking.ts';
import type { BookingError } from './values.ts';

// an interface that extends a state may be a state in disguise (E10-04 open question): reported, not followed
interface RushedBooking extends ConfirmedBooking {
  readonly rushed: true;
}
export const rushBooking: Operation<PendingBooking, RushedBooking, BookingError> = (b) =>
  ok({ ...b, status: 'confirmed', confirmedAt: b.slot, rushed: true });

// an interface without heritage is a known non-state input: a creation (∅ → state)
interface WalkInRequest {
  readonly slot: string;
}
export const walkIn: Operation<WalkInRequest, PendingBooking, BookingError> = (r) =>
  ok({ status: 'pending', id: r.slot as never, slot: r.slot, amount: 0 as never });

// indexed access and array outputs are not expanded
type Outcomes = { readonly done: CancelledBooking };
export const finishBooking: Operation<PendingBooking, Outcomes['done'], BookingError> = (b) =>
  ok({ status: 'cancelled', id: b.id, slot: b.slot, reason: 'done' });
export const splitBooking: Operation<PendingBooking, PendingBooking[], BookingError> = (b) => ok([b, b]);

// a primitive input is a known non-state: a creation
export const restoreBooking: Operation<string, PendingBooking, BookingError> = (slot) =>
  ok({ status: 'pending', id: slot as never, slot, amount: 0 as never });

// a state input to a non-state output: an I/O pair only
export const describeBooking: Operation<PendingBooking | CancelledBooking, string, never> = (b) => ok(b.status);

// cyclic local aliases (a type error, kept to pin the cycle guard): reported, the analysis terminates
// @ts-expect-error -- circular alias on purpose
type Loop = Loop2;
type Loop2 = Loop;
export const loopBooking: Operation<PendingBooking, Loop, BookingError> = (b) => ok(b as never);

// `Operation` with two type arguments (a type error): no declared output to derive from
// @ts-expect-error -- missing type argument on purpose
export const halfBooking: Operation<PendingBooking, CancelledBooking> = (b) => ok({ status: 'cancelled', id: b.id, slot: b.slot, reason: 'half' });
