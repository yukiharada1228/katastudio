import { integer, text } from 'drizzle-orm/sqlite-core';

// Same shape as packages/starter/packages/platform/db/mutation-receipts.ts: a zero-parameter helper that returns
// an object literal of columns.
export const receiptColumns = () => ({
  token: text('token').primaryKey(),
  kind: text('kind').notNull(),
  effectApplied: integer('effect_applied', { mode: 'boolean' }).notNull().default(false),
});

export function timestamps() {
  return {
    createdAt: integer('created_at', { mode: 'timestamp' }).notNull(),
  };
}

const shared = { updatedAt: integer('updated_at', { mode: 'timestamp' }) };
export { shared };
