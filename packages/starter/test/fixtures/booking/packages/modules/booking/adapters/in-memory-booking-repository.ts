// BookingRepository in memory, for use-case tests without a database. It keeps the same contract as the
// Drizzle adapter (test/booking-repository.test.ts runs one scenario against both).
import type { BookingRepository } from "../application/ports";
import type { Booking } from "../domain/booking";

export function createInMemoryBookingRepository(): BookingRepository {
  const rows = new Map<string, Booking>();
  return {
    findById(id) {
      const booking = rows.get(id);
      return Promise.resolve(booking === undefined ? null : { ...booking });
    },
    add(booking) {
      // Same failure as the primary key of the table: the adapter throws, the use-case maps it.
      if (rows.has(booking.id)) return Promise.reject(new Error("duplicate booking id"));
      rows.set(booking.id, { ...booking });
      return Promise.resolve();
    },
    markCancelled(booking) {
      const stored = rows.get(booking.id);
      if (stored?.status !== "active") return Promise.resolve("stale");
      rows.set(booking.id, { ...booking });
      return Promise.resolve("updated");
    },
  };
}
