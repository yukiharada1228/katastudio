// Conversion of database errors to the defined PersistenceError (E29-01), for persistence adapters.
//
// What reaches an adapter when D1 fails (drizzle-orm 1.0.0-rc.6, local D1 in workerd, measured by
// test/persistence-errors.test.ts):
// - a single query: DrizzleQueryError (message "Failed query: <sql>"), whose `cause` is the D1 error;
// - db.batch: the D1 error itself (drizzle's batch does not wrap it);
// - the D1 error message: "D1_ERROR: UNIQUE constraint failed: bookings.id: SQLITE_CONSTRAINT" and the like.
// The kind comes from the SQLite constraint text anywhere in the cause chain; everything else is "unavailable".
// The original error is dropped on purpose (its message holds SQL and can hold values; see shared/persistence-error.ts).
import { PersistenceError, type PersistenceErrorKind } from "../../shared/persistence-error";

const CONSTRAINTS: readonly (readonly [PersistenceErrorKind, RegExp])[] = [
  ["unique-violation", /\bUNIQUE constraint failed(?::\s*([^:]*))?/],
  ["foreign-key-violation", /\bFOREIGN KEY constraint failed(?::\s*([^:]*))?/],
  ["not-null-violation", /\bNOT NULL constraint failed(?::\s*([^:]*))?/],
  ["check-violation", /\bCHECK constraint failed(?::\s*([^:]*))?/],
];

/** `table.column` lists only: anything else (an expression of a CHECK, a quoted value) is not kept. */
const TARGET = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)?(?:, [A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)?)*$/;

/** The messages of the error and its causes, outermost first (bounded: a cause chain can be cyclic). */
function messages(error: unknown): string[] {
  const found: string[] = [];
  let current: unknown = error;
  for (let depth = 0; depth < 8 && current instanceof Error; depth++) {
    found.push(current.message);
    current = current.cause;
  }
  return found;
}

/** The PersistenceError for any error thrown by a Drizzle query or batch on D1. A PersistenceError is returned as is. */
export function toPersistenceError(error: unknown): PersistenceError {
  if (error instanceof PersistenceError) return error;
  for (const full of messages(error)) {
    // D1 appends the SQLite result code (": SQLITE_CONSTRAINT"); it is not part of the target.
    const message = full.replace(/:\s*SQLITE_[A-Z_]+\s*$/, "");
    for (const [kind, pattern] of CONSTRAINTS) {
      const match = pattern.exec(message);
      if (!match) continue;
      const target = match[1]?.trim();
      return new PersistenceError(kind, target !== undefined && TARGET.test(target) ? target : undefined);
    }
  }
  return new PersistenceError("unavailable");
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- any parameter list: the wrapper keeps each method's own signature
type AsyncMethods<R> = { [K in keyof R]: R[K] extends (...args: any[]) => Promise<unknown> ? R[K] : never };

/**
 * The standard wrapper of a Drizzle repository: every method of the port rejects with a PersistenceError only.
 * `createDrizzleXRepository(db)` returns `withPersistenceErrors({ ...methods })`; the methods themselves stay plain
 * Drizzle code (builders, `db.batch`). Methods must be async (a port method returns a Promise).
 */
export function withPersistenceErrors<R extends AsyncMethods<R>>(repository: R): R {
  const wrapped: Record<string, unknown> = {};
  for (const [name, method] of Object.entries(repository as Record<string, (...args: unknown[]) => Promise<unknown>>)) {
    wrapped[name] = async (...args: unknown[]) => {
      try {
        return await method(...args);
      } catch (error) {
        throw toPersistenceError(error);
      }
    };
  }
  return wrapped as R;
}
