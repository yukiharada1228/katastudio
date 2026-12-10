import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const notices = sqliteTable('notices', {
  id: text('id').primaryKey(),
  bookingId: text('booking_id').notNull(),
  message: text('message').notNull(),
});
