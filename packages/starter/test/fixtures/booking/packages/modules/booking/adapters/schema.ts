// The tables of the booking module (read by drizzle-kit through apps/api/src/db-schema.ts).
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { mutationReceiptColumns } from "../../../platform/db/mutation-receipts";

export const bookings = sqliteTable("bookings", {
  id: text("id").primaryKey(),
  slot: text("slot").notNull(),
  partySize: integer("party_size").notNull(),
  status: text("status", { enum: ["active", "cancelled"] }).notNull(),
});

/** One row per reschedule: the slot and party size the booking was changed to (E09-05). */
export const bookingChanges = sqliteTable("booking_changes", {
  id: text("id").primaryKey(),
  bookingId: text("booking_id")
    .notNull()
    .references(() => bookings.id),
  slot: text("slot").notNull(),
  partySize: integer("party_size").notNull(),
});

/** Guards of the receipt-gated batches of this module (ADR-005 condition (5); packages/platform/db/mutation-receipts.ts). */
export const bookingReceipts = sqliteTable("booking_mutation_receipts", mutationReceiptColumns());
