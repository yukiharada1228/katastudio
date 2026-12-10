import type { Booking } from '../../domain/booking/booking.ts';

export interface BookingsRepository {
  findById(id: string): Promise<Booking | null>;
  save(booking: Booking): Promise<void>;
}
