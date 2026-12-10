// BookingRepository in memory, for use-case tests without a database. It keeps the same contract as the
// Drizzle adapter (test/booking-repository.test.ts runs the same scenarios against both), including the
// PersistenceError it rejects with where a table constraint would.
import { PersistenceError } from "../../../shared/persistence-error";
import type { BookingChange, BookingRepository } from "../application/ports";
import type { Booking } from "../domain/booking";

// Code-unit order, as SQLite's default BINARY collation orders the Drizzle adapter's rows.
const compare = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

export function createInMemoryBookingRepository(): BookingRepository {
  const rows = new Map<string, Booking>();
  /** change id → the change and its booking id, like the booking_changes table. */
  const changes = new Map<string, { readonly bookingId: string; readonly change: BookingChange }>();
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
      // Same failure as the primary key of the table.
      if (rows.has(booking.id)) return Promise.reject(new PersistenceError("unique-violation", "bookings.id"));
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
      if (changes.has(changeId)) return Promise.reject(new PersistenceError("unique-violation", "booking_changes.id"));
      rows.set(booking.id, { ...booking });
      changes.set(changeId, { bookingId: booking.id, change: { id: changeId, slot: booking.slot, partySize: booking.partySize } });
      return Promise.resolve("updated");
    },
    remove(id) {
      if (!rows.delete(id)) return Promise.resolve("missing");
      for (const [changeId, { bookingId }] of changes) if (bookingId === id) changes.delete(changeId);
      return Promise.resolve("deleted");
    },
    findHistory(id) {
      const booking = rows.get(id);
      if (booking === undefined) return Promise.resolve(null);
      const own = [...changes.values()]
        .filter((c) => c.bookingId === id)
        .map((c) => ({ ...c.change }))
        .sort((a, b) => compare(a.id, b.id));
      return Promise.resolve({ booking: { ...booking }, changes: own });
    },
    summarize() {
      const all = [...rows.values()];
      const active = all.filter((b) => b.status === "active");
      return Promise.resolve({
        activeBookings: active.length,
        cancelledBookings: all.length - active.length,
        activeGuests: active.reduce((total, b) => total + b.partySize, 0),
        changes: changes.size,
        changedBookings: new Set([...changes.values()].map((c) => c.bookingId)).size,
      });
    },
  };
}
