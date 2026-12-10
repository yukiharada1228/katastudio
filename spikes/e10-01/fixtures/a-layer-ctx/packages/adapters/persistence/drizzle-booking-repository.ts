import { eq } from 'drizzle-orm';
import type { BookingRepository } from '../../application/booking/index.ts';
import type { Booking } from '../../domain/booking/index.ts';
import type { Db } from '../../infrastructure/database/client.ts';
import { bookings } from '../../infrastructure/database/schema/booking.ts';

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
