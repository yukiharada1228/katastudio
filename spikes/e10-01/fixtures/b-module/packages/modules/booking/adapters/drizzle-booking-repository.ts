import { eq } from 'drizzle-orm';
import type { Db } from '../../../platform/db.ts';
import type { BookingRepository } from '../application/ports.ts';
import type { Booking } from '../domain/booking.ts';
import { bookings } from './schema.ts';

export class DrizzleBookingRepository implements BookingRepository {
  readonly #db: Db;
  constructor(db: Db) {
    this.#db = db;
  }

  async findById(id: string): Promise<Booking | null> {
    const rows = await this.#db.select().from(bookings).where(eq(bookings.id, id));
    return rows[0] ?? null;
  }

  async save(booking: Booking): Promise<void> {
    await this.#db.insert(bookings).values(booking).onConflictDoUpdate({ target: bookings.id, set: { status: booking.status } });
  }
}
