// E15-01 additions: markers in the wrong place or form. Each export is listed as unclassified, never as an element.
import type { Operation, State } from '../../../shared/domain-kit.ts';
import { ok, type Result } from '../../../shared/result.ts';
import type { CancelledBooking, PendingBooking } from './booking.ts';
import type { BookingError } from './values.ts';

// n-function-declaration: a `function` declaration cannot carry the Operation marker (E10-04 open question)
export function expireBooking(booking: PendingBooking): Result<CancelledBooking, BookingError> {
  return ok({ status: 'cancelled', id: booking.id, slot: booking.slot, reason: 'expired' });
}

// n-operation-type: `Operation` on a type alias names a function type; it is not an operation
export type ExpireOperation = Operation<PendingBooking, CancelledBooking, BookingError>;

// n-state-heritage: markers are declared with `type`, not through an interface heritage clause
export interface ArchivedBooking extends State<'Booking', { readonly status: 'archived' }> {
  readonly archivedAt: string;
}

// n-let-operation: an operation is a `const`
export let reopenBooking: Operation<CancelledBooking, PendingBooking, BookingError> = (b) =>
  ok({ status: 'pending', id: b.id, slot: b.slot, amount: 0 as never });
