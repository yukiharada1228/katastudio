// The table of the booking module (read by drizzle-kit through apps/api/src/db-schema.ts).
import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const bookings = sqliteTable("bookings", {
  id: text("id").primaryKey(),
  slot: text("slot").notNull(),
  partySize: integer("party_size").notNull(),
  status: text("status", { enum: ["active", "cancelled"] }).notNull(),
});
