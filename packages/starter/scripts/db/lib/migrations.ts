// The migrations folder as drizzle-kit 1.0.0-rc.6 writes it and Wrangler reads it (wrangler.jsonc
// `migrations_pattern: "migrations/*/migration.sql"`): one folder per migration, `<UTC yyyymmddhhmmss>_<name>`,
// holding `migration.sql` and drizzle-kit's `snapshot.json`. Wrangler applies the folders in name order and records
// `<folder>/migration.sql` in `d1_migrations`; drizzle-kit chains the snapshots through `prevIds`.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { type SqlFlag, sqlFlags } from "./sql-flags.ts";

export const MIGRATIONS_DIR = "migrations";
export const MIGRATION_NAME = /^(\d{14})_([a-z0-9_]+)$/;
// The zero UUID that the first snapshot names in prevIds (written out so that no UUID literal sits in the sources).
const ZERO_ID = [8, 4, 4, 4, 12].map((n) => "0".repeat(n)).join("-");

export interface Migration {
  /** The folder name, e.g. `20261210171550_init`: the migration's id. */
  readonly id: string;
  /** The `name` Wrangler records in `d1_migrations`. */
  readonly wranglerName: string;
  /** Path of migration.sql relative to the app root. */
  readonly file: string;
  readonly flags: readonly SqlFlag[];
}

export interface Snapshot {
  readonly id: string;
  readonly prevIds: readonly string[];
  readonly ddl: readonly Record<string, unknown>[];
}

export interface HistoryProblem {
  readonly rule: "layout" | "name" | "duplicate-time" | "snapshot" | "chain";
  readonly where: string;
  readonly message: string;
}

/** The migration folders in the order Wrangler applies them (plain name order, as Wrangler sorts them). */
export function migrationIds(root: string): string[] {
  const dir = join(root, MIGRATIONS_DIR);
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((n) => statSync(join(dir, n)).isDirectory())
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

export function readMigration(root: string, id: string): Migration {
  const file = `${MIGRATIONS_DIR}/${id}/migration.sql`;
  const path = join(root, file);
  const sql = existsSync(path) ? readFileSync(path, "utf8") : "";
  return { id, wranglerName: `${id}/migration.sql`, file, flags: sqlFlags(sql) };
}

export function readSnapshot(root: string, id: string): Snapshot | string {
  const path = join(root, MIGRATIONS_DIR, id, "snapshot.json");
  if (!existsSync(path)) return "snapshot.json is missing";
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    return `snapshot.json is not valid JSON (${(e as Error).message})`;
  }
  const s = raw as Partial<Record<string, unknown>>;
  if (s.dialect !== "sqlite" || typeof s.id !== "string" || !Array.isArray(s.prevIds) || !Array.isArray(s.ddl)) {
    return 'snapshot.json is not a drizzle-kit SQLite snapshot (needs "dialect": "sqlite", "id", "prevIds" and "ddl")';
  }
  return { id: s.id, prevIds: s.prevIds as string[], ddl: s.ddl as Record<string, unknown>[] };
}

/**
 * The checks of `db:check` on the history itself: every entry is a migration folder with migration.sql and
 * snapshot.json, no two folders share a time prefix (ADR-016 condition (1): drizzle-kit names folders by the second,
 * and Wrangler would then apply them in name order, which may differ from the order they were generated in), and
 * each snapshot names the previous folder's snapshot in `prevIds` (the first one names the zero id).
 */
export function historyProblems(root: string): HistoryProblem[] {
  const problems: HistoryProblem[] = [];
  const dir = join(root, MIGRATIONS_DIR);
  if (!existsSync(dir)) return [{ rule: "layout", where: MIGRATIONS_DIR, message: "The migrations folder is missing." }];
  for (const entry of readdirSync(dir).sort()) {
    if (!statSync(join(dir, entry)).isDirectory()) {
      problems.push({ rule: "layout", where: `${MIGRATIONS_DIR}/${entry}`, message: "Only migration folders belong here; Wrangler reads migrations/*/migration.sql." });
    }
  }
  const ids = migrationIds(root);
  if (ids.length === 0) problems.push({ rule: "layout", where: MIGRATIONS_DIR, message: "There is no migration (the starter ships 20261210171550_init)." });
  const byTime = new Map<string, string[]>();
  let previous: string | null = null;
  for (const id of ids) {
    const where = `${MIGRATIONS_DIR}/${id}`;
    const m = MIGRATION_NAME.exec(id);
    if (m === null) {
      problems.push({ rule: "name", where, message: "A migration folder is named <14-digit UTC time>_<lowercase name> (as drizzle-kit generate writes it)." });
    } else {
      const time = m[1] ?? "";
      byTime.set(time, [...(byTime.get(time) ?? []), id]);
    }
    if (!existsSync(join(dir, id, "migration.sql"))) problems.push({ rule: "layout", where, message: "migration.sql is missing." });
    const snapshot = readSnapshot(root, id);
    if (typeof snapshot === "string") {
      problems.push({ rule: "snapshot", where: `${where}/snapshot.json`, message: snapshot });
      previous = null;
      continue;
    }
    const expected = previous ?? ZERO_ID;
    if (snapshot.prevIds.length !== 1 || snapshot.prevIds[0] !== expected) {
      problems.push({
        rule: "chain",
        where: `${where}/snapshot.json`,
        message: `prevIds is ${JSON.stringify(snapshot.prevIds)}, but the migration before it (in the order Wrangler applies them) has the snapshot id ${JSON.stringify(expected)}. Two migrations were generated from the same parent (e.g. on two branches), or a folder was renamed or removed: remove the later one and run npm run db:generate again.`,
      });
    }
    previous = snapshot.id;
  }
  for (const [time, same] of byTime) {
    if (same.length > 1) {
      problems.push({
        rule: "duplicate-time",
        where: same.map((id) => `${MIGRATIONS_DIR}/${id}`).join(", "),
        message: `${same.length} migrations share the time prefix ${time}; Wrangler applies them in name order, which need not be the order they were generated in. Remove the later ones and run npm run db:generate again.`,
      });
    }
  }
  return problems;
}

/** The newest snapshot (the schema the migrations declare once all are applied), or null when there is none. */
export function latestSnapshot(root: string): Snapshot | null {
  const ids = migrationIds(root);
  const last = ids[ids.length - 1];
  if (last === undefined) return null;
  const s = readSnapshot(root, last);
  return typeof s === "string" ? null : s;
}
