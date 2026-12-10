import { newBooking, type Booking, type BookingError } from '../../domain/booking/index.ts';
import type { Result } from '../../domain/shared/result.ts';
import type { BookingRepository } from './ports.ts';

export interface CreateBookingDeps {
  readonly bookings: BookingRepository;
  readonly newId: () => string;
}

export async function createBooking(
  deps: CreateBookingDeps,
  input: { slot: string; customer: string; amount: number; partySize: number },
): Promise<Result<Booking, BookingError>> {
  const created = newBooking(deps.newId(), input.slot, input.customer, input.amount, input.partySize);
  if (created.ok) await deps.bookings.save(created.value);
  return created;
}
