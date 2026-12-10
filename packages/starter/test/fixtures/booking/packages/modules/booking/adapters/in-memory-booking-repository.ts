// BookingRepository in memory, for use-case tests without a database. It keeps the same contract as the
// Drizzle adapter (test/booking-repository.test.ts runs the same scenarios against both).
import type { BookingRepository } from "../application/ports";
import type { Booking } from "../domain/booking";

// Code-unit order, as SQLite's default BINARY collation orders the Drizzle adapter's rows.
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function createInMemoryBookingRepository(): BookingRepository {
  const rows = new Map<string, Booking>();
  /** change id → booking id, like the booking_changes table. */
  const changes = new Map<string, string>();
  return {
    findById(id) {
      const booking = rows.get(id);
      return Promise.resolve(booking === undefined ? null : { ...booking });
    },
    list(limit) {
      const sorted = [...rows.values()].sort((a, b) => (a.slot === b.slot ? compare(a.id, b.id) : compare(a.slot, b.slot)));
      return Promise.resolve(sorted.slice(0, limit).map((b) => ({ ...b })));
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
    reschedule(booking, changeId) {
      const stored = rows.get(booking.id);
      if (stored?.status !== "active") return Promise.resolve("stale");
      // Same failure as the primary key of booking_changes; nothing is stored (the Drizzle batch rolls back).
      if (changes.has(changeId)) return Promise.reject(new Error("duplicate change id"));
      rows.set(booking.id, { ...booking });
      changes.set(changeId, booking.id);
      return Promise.resolve("updated");
    },
    remove(id) {
      if (!rows.delete(id)) return Promise.resolve("missing");
      for (const [changeId, bookingId] of changes) if (bookingId === id) changes.delete(changeId);
      return Promise.resolve("deleted");
    },
  };
}
