// Negative fixture: the tRPC router is not a persistence adapter (app layer): no sql fragments.
import { sql } from 'drizzle-orm';

export const filter = (name: string) => sql`lower(${name})`; // expect: db-policy/sql-layer
