// Reads the local D1 database that `wrangler d1 migrations apply DB --local` writes, without Wrangler and without
// changing it (read-only, node:sqlite). Wrangler 4.167.0 keeps it in Miniflare's state folder
// (`<persist-to>/v3/d1/miniflare-D1DatabaseObject/<id>.sqlite`, persist-to defaults to `.wrangler/state`), where <id>
// is Miniflare's Durable Object id for the name `database_id`, or the binding name when there is none (measured with
// wrangler 4.167.0, E26-02). Anything that does not fit is reported as unknown, never as "nothing to apply".
import { createHash, createHmac } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Snapshot } from "./migrations.ts";

export const BINDING = "DB";
export const DEFAULT_PERSIST_TO = join(".wrangler", "state");
const OBJECT_DIR = join("v3", "d1", "miniflare-D1DatabaseObject");

/** Miniflare's `idFromName` for the D1 Durable Object namespace (64 hex characters). */
export function miniflareObjectId(name: string): string {
  const key = createHash("sha256").update("miniflare-D1DatabaseObject").digest();
  const head = createHmac("sha256", key).update(name).digest().subarray(0, 16);
  const tail = createHmac("sha256", key).update(head).digest().subarray(0, 16);
  return Buffer.concat([head, tail]).toString("hex");
}

/** wrangler.jsonc without comments (strings kept), as JSON. */
function readJsonc(path: string): unknown {
  const src = readFileSync(path, "utf8");
  let out = "";
  for (let i = 0; i < src.length; i++) {
    const c = src[i] ?? "";
    if (c === '"') {
      let j = i + 1;
      while (j < src.length && src[j] !== '"') j += src[j] === "\\" ? 2 : 1;
      out += src.slice(i, j + 1);
      i = j;
    } else if (c === "/" && src[i + 1] === "/") {
      while (i < src.length && src[i] !== "\n") i++;
      out += "\n";
    } else if (c === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end === -1 ? src.length : end + 1;
    } else out += c;
  }
  return JSON.parse(out.replace(/,(\s*[}\]])/g, "$1"));
}

/** The file of the local database of binding DB, or why it cannot be located. */
export function localDatabasePath(root: string, persistTo: string): { path: string } | { problem: string } {
  let config: unknown;
  try {
    config = readJsonc(join(root, "wrangler.jsonc"));
  } catch (e) {
    return { problem: `Cannot read wrangler.jsonc (${(e as Error).message}).` };
  }
  const list = (config as { d1_databases?: unknown }).d1_databases;
  const entry = Array.isArray(list) ? (list as Record<string, unknown>[]).find((d) => d.binding === BINDING) : undefined;
  if (entry === undefined) return { problem: `wrangler.jsonc has no d1_databases entry with "binding": "${BINDING}".` };
  if (entry.migrations_dir !== "migrations" || entry.migrations_pattern !== "migrations/*/migration.sql") {
    return { problem: 'The DB entry of wrangler.jsonc must have "migrations_dir": "migrations" and "migrations_pattern": "migrations/*/migration.sql".' };
  }
  if ("preview_database_id" in entry) return { problem: 'The DB entry of wrangler.jsonc has "preview_database_id"; this command cannot tell which local file Wrangler uses then.' };
  const name = typeof entry.database_id === "string" ? entry.database_id : BINDING;
  return { path: join(resolve(root, persistTo), OBJECT_DIR, `${miniflareObjectId(name)}.sqlite`) };
}

export interface Column {
  readonly table: string;
  readonly name: string;
  readonly type: string;
  readonly notNull: boolean;
}

export interface Schema {
  readonly tables: readonly string[];
  readonly columns: readonly Column[];
  readonly indexes: readonly string[];
}

export type DatabaseState =
  | { readonly kind: "uninitialized"; readonly path: string }
  | { readonly kind: "read"; readonly path: string; readonly applied: readonly string[]; readonly schema: Schema }
  | { readonly kind: "unknown"; readonly path: string | null; readonly reason: string };

const INTERNAL = /^(?:sqlite_|_cf_|d1_migrations$)/;

/** What the local database holds: the applied migrations (d1_migrations) and its tables, columns and indexes. */
export function readDatabase(root: string, persistTo: string): DatabaseState {
  const located = localDatabasePath(root, persistTo);
  if ("problem" in located) return { kind: "unknown", path: null, reason: located.problem };
  const { path } = located;
  if (!existsSync(path)) {
    const dir = join(resolve(root, persistTo), OBJECT_DIR);
    const others = existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite") : [];
    if (others.length > 0) {
      return { kind: "unknown", path, reason: `The state folder has local D1 databases (${others.join(", ")}), but not the one Wrangler 4.167.0 uses for binding ${BINDING}. Another Wrangler version or configuration wrote them.` };
    }
    return { kind: "uninitialized", path };
  }
  let db: DatabaseSync | undefined;
  try {
    if (!statSync(path).isFile()) throw new Error("not a file");
    db = new DatabaseSync(path, { readOnly: true });
    const names = db.prepare("SELECT type, name, tbl_name AS tbl FROM sqlite_master WHERE type IN ('table', 'index')").all() as { type: string; name: string; tbl: string }[];
    const hasHistory = names.some((n) => n.type === "table" && n.name === "d1_migrations");
    const applied = hasHistory ? (db.prepare("SELECT name FROM d1_migrations ORDER BY id").all() as { name: string }[]).map((r) => r.name) : [];
    const tables = names.filter((n) => n.type === "table" && !INTERNAL.test(n.name)).map((n) => n.name).sort();
    const indexes = names.filter((n) => n.type === "index" && !INTERNAL.test(n.name) && !INTERNAL.test(n.tbl)).map((n) => n.name).sort();
    const columns: Column[] = [];
    const info = db.prepare("SELECT name, type, \"notnull\" AS nn FROM pragma_table_info(?)");
    for (const table of tables) {
      for (const c of info.all(table) as { name: string; type: string; nn: number }[]) columns.push({ table, name: c.name, type: c.type.toLowerCase(), notNull: c.nn === 1 });
    }
    return { kind: "read", path, applied, schema: { tables, columns, indexes } };
  } catch (e) {
    return { kind: "unknown", path, reason: `Cannot read the local D1 database (${(e as Error).message}).` };
  } finally {
    db?.close();
  }
}

/** The schema a drizzle-kit SQLite snapshot declares. */
export function declaredSchema(snapshot: Snapshot | null): Schema {
  const ddl = snapshot?.ddl ?? [];
  const of = (kind: string) => ddl.filter((e) => e.entityType === kind);
  return {
    tables: of("tables").map((t) => String(t.name)).sort(),
    columns: of("columns").map((c) => ({ table: String(c.table), name: String(c.name), type: String(c.type).toLowerCase(), notNull: c.notNull === true })),
    indexes: of("indexes").map((i) => String(i.name)).sort(),
  };
}

export interface SchemaDiff {
  readonly missing_in_database: { tables: string[]; columns: string[]; indexes: string[] };
  readonly extra_in_database: { tables: string[]; columns: string[]; indexes: string[] };
  readonly changed_columns: { column: string; declared: string; database: string }[];
}

const describeColumn = (c: Column) => `${c.type}${c.notNull ? " not null" : ""}`;

/** What differs between the schema the migrations declare and the local database. Empty lists mean they match. */
export function diffSchema(declared: Schema, actual: Schema): SchemaDiff {
  const key = (c: Column) => `${c.table}.${c.name}`;
  const declaredCols = new Map(declared.columns.map((c) => [key(c), c]));
  const actualCols = new Map(actual.columns.map((c) => [key(c), c]));
  const minus = (a: readonly string[], b: readonly string[]) => a.filter((x) => !b.includes(x)).sort();
  const changed: SchemaDiff["changed_columns"] = [];
  for (const [k, d] of declaredCols) {
    const a = actualCols.get(k);
    if (a !== undefined && describeColumn(a) !== describeColumn(d)) changed.push({ column: k, declared: describeColumn(d), database: describeColumn(a) });
  }
  return {
    missing_in_database: { tables: minus(declared.tables, actual.tables), columns: minus([...declaredCols.keys()], [...actualCols.keys()]), indexes: minus(declared.indexes, actual.indexes) },
    extra_in_database: { tables: minus(actual.tables, declared.tables), columns: minus([...actualCols.keys()], [...declaredCols.keys()]), indexes: minus(actual.indexes, declared.indexes) },
    changed_columns: changed.sort((a, b) => a.column.localeCompare(b.column)),
  };
}

export function isEmptyDiff(d: SchemaDiff): boolean {
  return [d.missing_in_database, d.extra_in_database].every((s) => s.tables.length + s.columns.length + s.indexes.length === 0) && d.changed_columns.length === 0;
}
