import { defineRelations } from 'drizzle-orm';
import * as schema from './schema';

// drizzle-orm 1.0 relations: owner is backed by a physical FK, reviewer is logical only
export const relations = defineRelations(schema, (r) => ({
  users: {
    notes: r.many.notes(),
  },
  notes: {
    owner: r.one.users({ from: r.notes.ownerId, to: r.users.id }),
    reviewer: r.one.users({ from: r.notes.reviewerId, to: r.users.id, alias: 'reviewer' }),
  },
}));
