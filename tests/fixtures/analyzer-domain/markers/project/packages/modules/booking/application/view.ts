// E15-01 addition: a marker outside packages/modules/<context>/domain/ is listed `outside-domain`, not an element.
import type { ValueObject } from '../../../shared/domain-kit.ts';
import type { Booking } from '../domain/booking.ts';

export type BookingView = ValueObject<'BookingView', { readonly id: string; readonly label: string }>;

// a general exported function outside the domain: neither an element nor listed
export function labelOf(booking: Booking): string {
  return `${booking.id} ${booking.slot}`;
}
