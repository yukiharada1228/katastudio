// BookingRepository on Drizzle (D1). Rows become domain values here; no Drizzle type leaves this file.
import { and, asc, eq } from "drizzle-orm";
import type { Db } from "../../../platform/db/db";
import type { BookingRepository } from "../application/ports";
import type { Booking, BookingId, PartySize, Slot } from "../domain/booking";
import { bookings } from "./schema";

type Row = typeof bookings.$inferSelect;

function toBooking(row: Row): Booking {
  // Rows were written from domain values by this adapter, so they are not parsed again.
  const fields = { id: row.id as BookingId, slot: row.slot as Slot, partySize: row.partySize as PartySize };
  return row.status === "active" ? { ...fields, status: "active" } : { ...fields, status: "cancelled" };
}

export function createDrizzleBookingRepository(db: Db): BookingRepository {
  return {
    async findById(id) {
      const rows = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
      const row = rows[0];
      return row === undefined ? null : toBooking(row);
    },
    async list() {
      const rows = await db.select().from(bookings).orderBy(asc(bookings.slot), asc(bookings.id));
      return rows.map(toBooking);
    },
    async add(booking) {
      await db.insert(bookings).values({ id: booking.id, slot: booking.slot, partySize: booking.partySize, status: "active" });
    },
    async markCancelled(booking) {
      const updated = await db
        .update(bookings)
        .set({ status: "cancelled" })
        .where(and(eq(bookings.id, booking.id), eq(bookings.status, "active")))
        .returning({ id: bookings.id });
      return updated.length === 1 ? "updated" : "stale";
    },
  };
}
