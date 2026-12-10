import type { Booking } from '../../domain/booking/booking.ts';
import type { BookingsRepository } from '../contracts/bookings.ts';

export function createMemoryBookingsRepository(): BookingsRepository {
  const rows = new Map<string, Booking>();
  return {
    async findById(id) {
      return rows.get(id) ?? null;
    },
    async save(booking) {
      rows.set(booking.id, booking);
    },
  };
}
