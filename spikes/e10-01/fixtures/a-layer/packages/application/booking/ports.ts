import type { Booking } from '../../domain/booking/index.ts';

export interface BookingRepository {
  findById(id: string): Promise<Booking | null>;
  save(booking: Booking): Promise<void>;
}

/** Owned by booking (the consumer). The composition root wires it to the payment context. */
export interface PaymentPort {
  authorize(input: { bookingId: string; amount: number }): Promise<{ readonly ok: boolean }>;
}
