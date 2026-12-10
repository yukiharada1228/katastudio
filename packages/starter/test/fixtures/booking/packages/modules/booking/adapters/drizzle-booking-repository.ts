// BookingRepository on Drizzle (D1): the standard repository of E29-01 (starter README "Persistence").
// - Queries are Drizzle builders only (select / insert / update / delete, joins, count / sum / countDistinct).
// - Rows become domain values in booking-mapper.ts; no Drizzle type leaves the adapters.
// - Multi-statement writes use db.batch (one implicit transaction in D1); db.transaction always fails on D1
//   (ADR-005 condition (5), ADR-016 condition (4), ADR-019 D-2 (b)).
// - withPersistenceErrors: every method rejects with the shared PersistenceError only.
import { and, asc, count, countDistinct, eq, inArray, sql, sum } from "drizzle-orm";
import type { Db } from "../../../platform/db/db";
import { withPersistenceErrors } from "../../../platform/db/persistence-errors";
import type { BookingRepository } from "../application/ports";
import { toBooking, toBookingHistory, toBookingSummary } from "./booking-mapper";
import { bookingChanges, bookingReceipts, bookings } from "./schema";

export function createDrizzleBookingRepository(db: Db): BookingRepository {
  return withPersistenceErrors<BookingRepository>({
    async findById(id) {
      const rows = await db.select().from(bookings).where(eq(bookings.id, id)).limit(1);
      const row = rows[0];
      return row === undefined ? null : toBooking(row);
    },
    async list(limit) {
      const rows = await db.select().from(bookings).orderBy(asc(bookings.slot), asc(bookings.id)).limit(limit);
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
    async reschedule(booking, changeId) {
      // Receipt-gated batch (ADR-005 condition (5)): the first statement writes a guard only if the precondition
      // holds (the booking is still active); the writes after it only touch rows the guard names; the last one
      // removes the guard and tells whether it existed. Without the precondition every statement changes 0 rows.
      // A failing statement (e.g. a duplicate change id) undoes the whole batch, guard included.
      // INSERT … SELECT: drizzle-orm 1.0.0-rc.6 lists only the selected columns, so omitted ones (effect_applied)
      // take their SQL DEFAULT. Constants are single primitive interpolations (ADR-019 D-3 form K) with an alias
      // (Drizzle requires one in a select); the branded domain values are passed as plain string / number.
      const token: string = crypto.randomUUID();
      const kind: string = "booking.reschedule";
      const slot: string = booking.slot;
      const partySize: number = booking.partySize;
      const guarded = db.select({ id: bookingReceipts.resourceId }).from(bookingReceipts).where(eq(bookingReceipts.token, token));
      const [, , , released] = await db.batch([
        db.insert(bookingReceipts).select(
          db
            .select({ token: sql<string>`${token}`.as("token"), kind: sql<string>`${kind}`.as("kind"), resourceId: bookings.id })
            .from(bookings)
            .where(and(eq(bookings.id, booking.id), eq(bookings.status, "active"))),
        ),
        db.update(bookings).set({ slot, partySize }).where(inArray(bookings.id, guarded)),
        db.insert(bookingChanges).select(
          db
            .select({ id: sql<string>`${changeId}`.as("id"), bookingId: bookingReceipts.resourceId, slot: sql<string>`${slot}`.as("slot"), partySize: sql<number>`${partySize}`.as("party_size") })
            .from(bookingReceipts)
            .where(eq(bookingReceipts.token, token)),
        ),
        db.delete(bookingReceipts).where(eq(bookingReceipts.token, token)).returning({ token: bookingReceipts.token }),
      ]);
      return released.length === 1 ? "updated" : "stale";
    },
    async remove(id) {
      // Children first (booking_changes references bookings); both deletes or neither.
      const [, removed] = await db.batch([
        db.delete(bookingChanges).where(eq(bookingChanges.bookingId, id)),
        db.delete(bookings).where(eq(bookings.id, id)).returning({ id: bookings.id }),
      ]);
      return removed.length === 1 ? "deleted" : "missing";
    },
    async findHistory(id) {
      // JOIN: one row per change, or one row with a null change (LEFT JOIN) for a booking without change.
      const rows = await db
        .select({ booking: bookings, change: bookingChanges })
        .from(bookings)
        .leftJoin(bookingChanges, eq(bookingChanges.bookingId, bookings.id))
        .where(eq(bookings.id, id))
        .orderBy(asc(bookingChanges.id));
      return toBookingHistory(rows);
    },
    async summarize() {
      // Aggregations, read in one batch (one round trip, one snapshot). COUNT over no row is 0, SUM is NULL;
      // COUNT(column) and COUNT(DISTINCT column) skip the NULLs of the LEFT JOIN (bookings without change).
      const [active, cancelled, changes] = await db.batch([
        db.select({ bookings: count(), guests: sum(bookings.partySize) }).from(bookings).where(eq(bookings.status, "active")),
        db.select({ bookings: count() }).from(bookings).where(eq(bookings.status, "cancelled")),
        db
          .select({ changes: count(bookingChanges.id), changedBookings: countDistinct(bookingChanges.bookingId) })
          .from(bookings)
          .leftJoin(bookingChanges, eq(bookingChanges.bookingId, bookings.id)),
      ]);
      return toBookingSummary({ active: active[0], cancelled: cancelled[0], changes: changes[0] });
    },
  });
}
