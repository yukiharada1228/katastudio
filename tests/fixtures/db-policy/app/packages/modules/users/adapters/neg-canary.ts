// Negative fixture for the security test: the messages must not echo string contents (the canary below) or paths.
import { sql } from 'drizzle-orm';

export const leak = (value: string) => [
  sql.raw(`name = 'kata-canary-e29-02-5d1f' OR name = '${value}'`), // expect: db-policy/sql-helper
  sql`lower('kata-canary-e29-02-5d1f'); DROP TABLE users`, // expect: db-policy/sql-forbidden-token db-policy/sql-statement db-policy/sql-bare-identifier
];
