// The state behind `db:status` and the check before `db:migrate:local`: which migrations the local D1 database has
// applied (d1_migrations), which are pending (in Wrangler's order), whether each pending one may be applied
// automatically (ADR-016 condition (3)), and how the database differs from the schema the migrations declare.
import { isAbsolute, relative, sep } from "node:path";
import { type DatabaseState, declaredSchema, diffSchema, readDatabase, type SchemaDiff } from "./local-d1.ts";
import { latestSnapshot, migrationIds, readMigration } from "./migrations.ts";
import { describeFlags, type SqlFlag } from "./sql-flags.ts";

export interface PendingMigration {
  readonly id: string;
  readonly file: string;
  /** false: contains a statement of ADR-016 condition (3); db:migrate:local applies it only when named explicitly. */
  readonly auto_apply: boolean;
  readonly flags: readonly SqlFlag[];
  readonly reasons: readonly string[];
}

export interface Status {
  /** "unknown": the database could not be read; nothing below says anything about it. */
  readonly status: "ok" | "unknown";
  readonly database: "uninitialized" | "initialized" | "unknown";
  readonly database_file: string | null;
  readonly reason: string | null;
  readonly migrations: {
    readonly total: number;
    readonly applied: readonly string[];
    readonly pending: readonly PendingMigration[];
    /** Recorded as applied in the database, but no such folder in migrations/ (e.g. a database of a newer version). */
    readonly applied_but_missing: readonly string[];
  } | null;
  /** The newest snapshot's schema (what the migrations declare) against the database; null when unknown. */
  readonly declared_vs_database: SchemaDiff | null;
}

/** The database file relative to the app when it is inside it (no home folder path in the output), else as is. */
function shown(root: string, path: string | null): string | null {
  if (path === null) return null;
  const rel = relative(root, path);
  return rel.startsWith("..") || isAbsolute(rel) ? path : rel.split(sep).join("/");
}

const idOf = (wranglerName: string) => wranglerName.replace(/\/migration\.sql$/, "");

export function computeStatus(root: string, persistTo: string): Status {
  const ids = migrationIds(root);
  const state: DatabaseState = readDatabase(root, persistTo);
  if (state.kind === "unknown") {
    return { status: "unknown", database: "unknown", database_file: shown(root, state.path), reason: state.reason, migrations: null, declared_vs_database: null };
  }
  const applied = state.kind === "read" ? state.applied : [];
  const appliedIds = new Set(applied.map(idOf));
  const pending = ids
    .filter((id) => !appliedIds.has(id))
    .map((id): PendingMigration => {
      const m = readMigration(root, id);
      return { id, file: m.file, auto_apply: m.flags.length === 0, flags: m.flags, reasons: describeFlags(m.flags) };
    });
  const actual = state.kind === "read" ? state.schema : { tables: [], columns: [], indexes: [] };
  return {
    status: "ok",
    database: state.kind === "read" ? "initialized" : "uninitialized",
    database_file: shown(root, state.path),
    reason: null,
    migrations: {
      total: ids.length,
      applied: applied.map(idOf).filter((id) => ids.includes(id)),
      pending,
      applied_but_missing: [...appliedIds].filter((id) => !ids.includes(id)),
    },
    declared_vs_database: diffSchema(declaredSchema(latestSnapshot(root)), actual),
  };
}
