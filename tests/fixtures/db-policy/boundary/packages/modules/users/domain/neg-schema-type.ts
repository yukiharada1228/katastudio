// Negative (E29-02-AT04): the Domain imports the Drizzle schema for its type only. expect: arch/dep/domain-pure persistence-file
import type { users } from '../adapters/schema.ts';

export type UserRow = typeof users.$inferSelect;
