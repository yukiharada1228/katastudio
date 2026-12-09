// E26-05 spike helpers: locate the local D1 file, verify a SQLite file, compute dbDigest.
// Uses only node:sqlite (Node 26 bundles SQLite). Throwaway measurement code.
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

export const D1_DIR = "v3/d1/miniflare-D1DatabaseObject";

// The local D1 file is <persist>/v3/d1/miniflare-D1DatabaseObject/<64 hex>.sqlite
// (metadata.sqlite is Miniflare's own bookkeeping). The hex name is derived by Miniflare
// from the database id; we discover it instead of recomputing it.
export function findD1File(persistDir) {
  const dir = join(persistDir, D1_DIR);
  if (!existsSync(dir)) return null;
  const f = readdirSync(dir).filter((n) => /^[0-9a-f]{64}\.sqlite$/.test(n));
  if (f.length !== 1) throw new Error(`expected exactly one D1 sqlite file in ${dir}, found ${f.length}`);
  return join(dir, f[0]);
}

export function open(path, { readOnly = true } = {}) {
  return new DatabaseSync(path, { readOnly, readBigInts: true });
}

const q = (id) => `"${String(id).replace(/"/g, '""')}"`;

// Tables that belong to the application database (what a backup must preserve).
// _cf_* are workerd/D1 internal tables; sqlite_sequence is kept (AUTOINCREMENT state).
function userObjects(db) {
  return db
    .prepare(
      "SELECT type, name, tbl_name, sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\' ORDER BY type, name",
    )
    .all();
}

function hasRowid(db, table) {
  try {
    db.prepare(`SELECT rowid FROM ${q(table)} LIMIT 0`).all();
    return true;
  } catch {
    return false;
  }
}

function encodeValue(v) {
  if (v === null) return "n";
  if (typeof v === "bigint") return `i${v.toString()}`;
  if (typeof v === "number") {
    // node:sqlite returns REAL as number (INTEGER as bigint because readBigInts=true)
    const b = Buffer.alloc(8);
    b.writeDoubleBE(v);
    return `r${b.toString("hex")}`;
  }
  if (typeof v === "string") return `t${JSON.stringify(v)}`;
  if (v instanceof Uint8Array) return `b${Buffer.from(v).toString("hex")}`;
  throw new Error(`unexpected value type ${typeof v}`);
}

// dbDigest v1: sha256 over a canonical, page-layout-independent serialization:
//   "dbdigest-v1\n"
//   for each schema object (type, name order, _cf_* excluded): "S\t<type>\t<name>\t<tbl_name>\t<sql>\n"
//   for each ordinary table (name order; virtual tables contribute only their schema line,
//   their data is covered through their shadow tables):
//     "T\t<name>\n" then one line per row ordered by rowid (or by all columns for WITHOUT ROWID),
//     each value type-tagged: n=NULL, i=INTEGER (exact 64-bit), r=REAL (IEEE754 hex), t=TEXT (JSON), b=BLOB (hex)
export function dbDigest(path) {
  const db = open(path);
  try {
    const h = createHash("sha256");
    h.update("dbdigest-v1\n");
    const objs = userObjects(db);
    for (const o of objs) h.update(`S\t${o.type}\t${o.name}\t${o.tbl_name}\t${o.sql}\n`);
    let rows = 0;
    for (const o of objs.filter((o) => o.type === "table")) {
      // A virtual table's rows live in its shadow tables (ordinary tables, hashed below).
      if (/^CREATE VIRTUAL TABLE/i.test(o.sql)) continue;
      h.update(`T\t${o.name}\n`);
      const cols = db.prepare(`PRAGMA table_info(${q(o.name)})`).all().map((c) => q(c.name));
      const order = hasRowid(db, o.name) ? "rowid" : cols.join(", ");
      const st = db.prepare(`SELECT ${cols.join(", ")} FROM ${q(o.name)} ORDER BY ${order}`);
      st.setReturnArrays(true);
      for (const r of st.iterate()) {
        h.update(r.map(encodeValue).join("\t") + "\n");
        rows++;
      }
    }
    return { digest: h.digest("hex"), rows };
  } finally {
    db.close();
  }
}

// Verification used after every backup/restore.
export function verify(path) {
  const db = open(path);
  try {
    const one = (sql) => Object.values(db.prepare(sql).get() ?? {})[0];
    const integrity = db.prepare("PRAGMA integrity_check").all().map((r) => r.integrity_check).join("; ");
    const fk = db.prepare("PRAGMA foreign_key_check").all().length;
    const tables = db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map((r) => r.name);
    const out = { integrity, foreign_key_violations: fk, journal_mode: one("PRAGMA journal_mode") };
    if (tables.includes("d1_migrations")) out.migrations = db.prepare("SELECT name FROM d1_migrations ORDER BY id").all().map((r) => r.name);
    if (tables.includes("orders")) {
      out.orders = Number(one("SELECT count(*) FROM orders"));
      out.items = tables.includes("items") ? Number(one("SELECT count(*) FROM items")) : null;
      out.counter = tables.includes("counters") ? Number(one("SELECT n FROM counters WHERE name='orders'")) : null;
      if (!tables.includes("counters")) out.missing_tables = ["counters", "vals"].filter((t) => !tables.includes(t));
      out.invariant_ok = out.counter === out.orders && out.items === 3 * out.orders;
    }
    out.bytes = Number(one("PRAGMA page_count")) * Number(one("PRAGMA page_size"));
    return out;
  } finally {
    db.close();
  }
}

// Offline seeding (only while no wrangler/workerd process has the file open).
// Keeps the same invariant as the Worker: 1 order + 3 items + counter += 1.
export function seed(path, nOrders, pad = 64, startSeq = 1_000_000) {
  const db = new DatabaseSync(path);
  const blob = new Uint8Array(pad).map((_, i) => i & 0xff);
  const o = db.prepare("INSERT INTO orders (seq, note, created_at) VALUES (?, ?, ?)");
  const it = db.prepare("INSERT INTO items (order_id, qty, data) VALUES (?, ?, ?)");
  const bump = db.prepare("UPDATE counters SET n = n + ? WHERE name = 'orders'");
  const per = 10_000;
  for (let done = 0; done < nOrders; done += per) {
    db.exec("BEGIN");
    const n = Math.min(per, nOrders - done);
    for (let k = 0; k < n; k++) {
      const s = startSeq + done + k;
      const id = o.run(s, `seed ${s}`, 1_700_000_000_000 + s).lastInsertRowid;
      for (let q2 = 1; q2 <= 3; q2++) it.run(id, q2, blob);
    }
    bump.run(n);
    db.exec("COMMIT");
  }
  db.close();
}

// Load a SQL dump into a new plain SQLite file (independent check of a dump's snapshot).
// Foreign keys are off (as for `d1 execute --file`, which relies on PRAGMA defer_foreign_keys) so that
// an inconsistent dump still loads and the inconsistency shows up in verify() instead of aborting the load.
export function loadDump(sqlText, outPath) {
  const db = new DatabaseSync(outPath, { enableForeignKeyConstraints: false });
  try {
    db.exec("PRAGMA journal_mode=OFF; PRAGMA synchronous=OFF; BEGIN");
    db.exec(sqlText);
    db.exec("COMMIT");
  } finally {
    db.close();
  }
}
