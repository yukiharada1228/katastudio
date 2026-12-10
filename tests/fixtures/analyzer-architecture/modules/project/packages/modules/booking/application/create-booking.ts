import type { Booking } from '../domain/booking.ts';
import { charge } from '../../payment/index.ts';

export function createBooking(id: string): Booking {
  charge(id);
  return { id };
}
