import * as s from 'drizzle-orm/sqlite-core';
import { check, index, int, integer, sqliteTable, text, unique, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

export const accounts = sqliteTable('accounts', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  email: text('email', { length: 320 }).notNull().unique('accounts_email_unique'),
  role: text('role', { enum: ['owner', 'member'] }).notNull().default('member'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  nickname: text(),
});

export const memberships = sqliteTable(
  'memberships',
  (t) => ({
    accountId: t.integer('account_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade', onUpdate: 'no action' }),
    orgId: int('org_id').notNull(),
    seat: s.integer('seat').notNull(),
    note: s.text('note').$type<string>(),
  }),
  (t) => [
    s.primaryKey({ name: 'memberships_pk', columns: [t.accountId, t.orgId] }),
    unique('memberships_seat_unique').on(t.orgId, t.seat),
    index('memberships_org_idx').on(t.orgId),
    uniqueIndex('memberships_note_idx').on(t.note).where(sql`note is not null`),
    check('memberships_seat_check', sql`${t.seat} > 0`),
  ],
);

const tokens = sqliteTable(
  'tokens',
  {
    value: text('value').notNull(),
    accountId: integer('account_id').notNull(),
  },
  (t) => ({
    valueIdx: uniqueIndex('tokens_value_idx').on(t.value),
  }),
);

export { tokens };
