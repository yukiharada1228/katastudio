// The defined persistence error (E29-01). A repository (persistence adapter) throws only this: the Drizzle adapters
// convert every database error with packages/platform/db/persistence-errors.ts, and an in-memory adapter throws it
// for the same cases. A use-case can tell the kinds apart without knowing Drizzle or D1 (ADR-041, ADR-019).
//
// It carries no SQL, no bound parameter and no driver message: Drizzle's DrizzleQueryError puts the query text in
// its message (and the parameters with `paramsInErrors`), and D1 messages can quote stored values. Only the kind
// and, for a constraint, its target (`table.column`, a schema name, never a value) are kept.

export type PersistenceErrorKind =
  /** A UNIQUE or PRIMARY KEY constraint rejected the write (e.g. a duplicate id). */
  | "unique-violation"
  /** A FOREIGN KEY constraint rejected the write (a missing parent, or a parent with children). */
  | "foreign-key-violation"
  /** A NOT NULL constraint rejected the write. */
  | "not-null-violation"
  /** A CHECK constraint rejected the write. */
  | "check-violation"
  /** Anything else: the database is unreachable, overloaded, the query failed for another reason. Retry or report. */
  | "unavailable";

export class PersistenceError extends Error {
  override readonly name = "PersistenceError";
  readonly kind: PersistenceErrorKind;
  /** The constraint target as the database reports it (`bookings.id`), for constraint kinds; schema names only. */
  readonly target: string | undefined;

  constructor(kind: PersistenceErrorKind, target?: string) {
    super(target === undefined ? `Persistence failed: ${kind}` : `Persistence failed: ${kind} (${target})`);
    this.kind = kind;
    this.target = target;
  }
}

export const isPersistenceError = (error: unknown, kind?: PersistenceErrorKind): error is PersistenceError =>
  error instanceof PersistenceError && (kind === undefined || error.kind === kind);
