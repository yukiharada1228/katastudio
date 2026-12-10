// Migrator of the Studio management DB (E26-01; decided in ADR-016, 2026-12-10 addendum).
//
// The management DB is local SQLite opened with node:sqlite, so Wrangler's d1_migrations does not apply and the
// history is kept here in `__studio_migrations` (name, SHA-256 of migration.sql, applied_at). Drizzle's own
// migrator is not used because it applies every pending migration in one transaction (a failure would hide which
// migrations succeeded) and does not compare the hashes of applied migrations.
//
// Rules:
// - Nothing is applied unless the migration set verifies (manifest, order, unique time prefixes, no forbidden
//   statement; ./migrations.ts) and the DB history is a prefix of it with equal hashes. A DB with a migration
//   this version does not know (a newer Studio) is refused, as is a DB whose applied migration was changed.
// - Each migration runs in its own BEGIN IMMEDIATE transaction together with its history row and a
//   foreign_key_check: it is applied completely or not at all. Earlier migrations of the same run stay applied;
//   later ones are not attempted. The error says which is which. Transaction control inside a migration
//   (BEGIN/END/COMMIT/ROLLBACK/SAVEPOINT/RELEASE) would break this, so it is refused by verifyMigrations, denied
//   by an SQLite authorizer while the migration SQL runs, and the transaction is checked to be still open before
//   the history row is written.
// - Re-running is a no-op (no DDL, no history row). A migration found applied inside its transaction (another
//   process got there first) is skipped.
// - This runs only when called (the explicit migrate operation); opening the DB never runs DDL (design §9.1.1).
//
// Direct driver calls (design §9.1.1 exception, limited to this module): `exec` of the committed, generated
// migration SQL and of BEGIN/COMMIT/ROLLBACK, the CREATE TABLE of the history table, and PRAGMA
// foreign_key_check. No SQL text comes from input. History reads and writes go through Drizzle.
import { constants, type DatabaseSync } from 'node:sqlite';
import { asc } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-sqlite';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { MIGRATIONS_DIR, readManifest, readMigrations, verifyMigrations, type MigrationFile } from './migrations.ts';

export const HISTORY_TABLE = '__studio_migrations';

/** Not part of schema.ts (drizzle-kit must not generate it): the migrator creates it before the first migration. */
export const migrationHistory = sqliteTable(HISTORY_TABLE, {
  name: text('name').primaryKey(),
  sha256: text('sha256').notNull(),
  appliedAt: integer('applied_at').notNull(),
});

const CREATE_HISTORY = `CREATE TABLE IF NOT EXISTS "${HISTORY_TABLE}" ("name" text PRIMARY KEY NOT NULL, "sha256" text NOT NULL, "applied_at" integer NOT NULL)`;

export interface AppliedMigration {
  readonly name: string;
  readonly sha256: string;
  readonly appliedAt: number;
}

export interface MigrationStatus {
  readonly applied: readonly string[];
  readonly pending: readonly string[];
  /** Non-empty means the migrator refuses to apply anything. */
  readonly problems: readonly string[];
}

export interface MigrateOptions {
  readonly migrationsDir?: string;
  /** Epoch ms for applied_at (UTC). */
  readonly now?: () => number;
}

export interface MigrateResult {
  readonly applied: readonly string[];
  /** Applied before this run (unchanged). */
  readonly alreadyApplied: readonly string[];
}

/** The set or the DB history is not acceptable; nothing was applied. */
export class MigrationRefusedError extends Error {
  readonly problems: readonly string[];
  constructor(problems: readonly string[]) {
    super(`management DB migration refused:\n- ${problems.join('\n- ')}`);
    this.name = 'MigrationRefusedError';
    this.problems = problems;
  }
}

/** A migration failed. `applied` stay applied, `failed` was rolled back completely, `notAttempted` were not run. */
export class MigrationFailedError extends Error {
  readonly applied: readonly string[];
  readonly failed: string;
  readonly notAttempted: readonly string[];
  readonly reason: string;
  constructor(applied: readonly string[], failed: string, notAttempted: readonly string[], reason: string) {
    super(`management DB migration ${failed} failed and was rolled back (${reason}); applied in this run: ${applied.length ? applied.join(', ') : 'none'}; not attempted: ${notAttempted.length ? notAttempted.join(', ') : 'none'}`);
    this.name = 'MigrationFailedError';
    this.applied = applied;
    this.failed = failed;
    this.notAttempted = notAttempted;
    this.reason = reason;
  }
}

function hasHistoryTable(client: DatabaseSync): boolean {
  // Read-only introspection through the driver (exception above); the name is a constant.
  return client.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = ?").get(HISTORY_TABLE) !== undefined;
}

function readHistory(client: DatabaseSync): AppliedMigration[] {
  if (!hasHistoryTable(client)) return [];
  return drizzle({ client }).select().from(migrationHistory).orderBy(asc(migrationHistory.name)).all();
}

/** Compares the DB history with the migration files. Returns the pending files or the problems. */
function plan(files: readonly MigrationFile[], history: readonly AppliedMigration[]): { pending: MigrationFile[]; problems: string[] } {
  const problems: string[] = [];
  for (let i = 0; i < history.length; i++) {
    const h = history[i] as AppliedMigration;
    const f = files[i];
    if (!f || f.name !== h.name) {
      problems.push(`the DB has ${h.name} applied, which this version does not have at position ${i} (a DB from another version of Studio, or a removed migration)`);
      break;
    }
    if (f.sha256 !== h.sha256) problems.push(`${h.name}: the applied migration differs from the file (sha256 ${h.sha256} in the DB)`);
  }
  return { pending: problems.length ? [] : files.slice(history.length), problems };
}

function load(dir: string): { files: MigrationFile[]; problems: string[] } {
  const { files, problems } = readMigrations(dir);
  return { files, problems: [...problems, ...verifyMigrations(files, readManifest(dir))] };
}

/** Read-only: what is applied, what would be applied, and why the migrator would refuse. Runs no DDL. */
export function migrationStatus(client: DatabaseSync, options: Pick<MigrateOptions, 'migrationsDir'> = {}): MigrationStatus {
  const { files, problems } = load(options.migrationsDir ?? MIGRATIONS_DIR);
  const history = readHistory(client);
  const p = plan(files, history);
  return { applied: history.map((h) => h.name), pending: p.pending.map((f) => f.name), problems: [...problems, ...p.problems] };
}

/**
 * Runs the migration SQL with transaction control denied: such a statement fails at prepare time, before it runs,
 * so the statements before it are still inside the migrator's transaction and are rolled back.
 */
function execMigrationSql(client: DatabaseSync, sqlText: string): void {
  client.setAuthorizer((action) => (action === constants.SQLITE_TRANSACTION || action === constants.SQLITE_SAVEPOINT ? constants.SQLITE_DENY : constants.SQLITE_OK));
  try {
    client.exec(sqlText);
  } finally {
    client.setAuthorizer(null);
  }
}

function rollback(client: DatabaseSync): void {
  if (client.isTransaction) client.exec('ROLLBACK');
}

/** Applies the pending migrations (see the rules at the top of this file). */
export function applyMigrations(client: DatabaseSync, options: MigrateOptions = {}): MigrateResult {
  const now = options.now ?? Date.now;
  const { files, problems } = load(options.migrationsDir ?? MIGRATIONS_DIR);
  if (problems.length) throw new MigrationRefusedError(problems);

  const db = drizzle({ client });
  client.exec('BEGIN IMMEDIATE');
  let history: AppliedMigration[];
  try {
    client.exec(CREATE_HISTORY);
    history = readHistory(client);
    client.exec('COMMIT');
  } catch (e) {
    rollback(client);
    throw e;
  }
  const p = plan(files, history);
  if (p.problems.length) throw new MigrationRefusedError(p.problems);

  const applied: string[] = [];
  for (const [i, m] of p.pending.entries()) {
    client.exec('BEGIN IMMEDIATE');
    try {
      const done = db.select().from(migrationHistory).all().find((h) => h.name === m.name);
      if (done) {
        client.exec('COMMIT');
        if (done.sha256 !== m.sha256) throw new MigrationRefusedError([`${m.name}: the applied migration differs from the file (sha256 ${done.sha256} in the DB)`]);
        continue;
      }
      execMigrationSql(client, m.sql);
      if (!client.isTransaction) throw new Error('the migration ended the migrator transaction');
      const violations = client.prepare('PRAGMA foreign_key_check').all();
      if (violations.length) throw new Error(`foreign_key_check found ${violations.length} violation(s)`);
      db.insert(migrationHistory).values({ name: m.name, sha256: m.sha256, appliedAt: now() }).run();
      client.exec('COMMIT');
      applied.push(m.name);
    } catch (e) {
      if (e instanceof MigrationRefusedError) throw e;
      rollback(client);
      // The SQLite message (constraint or syntax) without a stack; it never holds data values of the user's rows.
      const reason = e instanceof Error ? e.message.split('\n')[0] ?? 'error' : 'error';
      throw new MigrationFailedError(applied, m.name, p.pending.slice(i + 1).map((f) => f.name), reason);
    }
  }
  return { applied, alreadyApplied: history.map((h) => h.name) };
}
