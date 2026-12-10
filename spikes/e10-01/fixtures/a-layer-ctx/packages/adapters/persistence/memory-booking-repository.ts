import type { BookingRepository } from '../../application/booking/index.ts';
import type { Booking } from '../../domain/booking/index.ts';

export class MemoryBookingRepository implements BookingRepository {
  readonly #rows = new Map<string, Booking>();

  async findById(id: string): Promise<Booking | null> {
    return this.#rows.get(id) ?? null;
  }

  async save(booking: Booking): Promise<void> {
    this.#rows.set(booking.id, booking);
  }
}
