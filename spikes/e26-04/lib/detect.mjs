// E26-04 reusable detector: flags migrations whose table rebuild (or any DROP TABLE / DELETE) would run foreign-key
// actions on child rows under D1, where PRAGMA foreign_keys cannot be switched off inside a migration.
//
// Method: a statement-by-statement simulation of the FK graph (not a regex verdict on the whole file).
//   - The graph starts from the schema BEFORE the migration (Drizzle snapshot, PRAGMA foreign_key_list rows, or the
//     CREATE TABLE text of earlier migrations).
//   - CREATE TABLE adds the table's REFERENCES edges (e.g. drizzle's `__new_nodes` REFERENCES `nodes` for a self FK).
//   - ALTER TABLE a RENAME TO b rewrites every edge, as SQLite >= 3.26 does when foreign_keys=ON (always on in D1).
//   - DROP TABLE t / DELETE FROM t (no WHERE) is hazardous when another table that may hold rows references t:
//     SQLite runs an implicit DELETE and applies ON DELETE actions (CASCADE deletes, SET NULL/DEFAULT rewrites,
//     RESTRICT/NO ACTION fail or leave deferred violations).
//   - REPLACE INTO t / INSERT OR REPLACE INTO t / UPDATE OR REPLACE t is hazardous in the same way: the REPLACE
//     conflict resolution deletes the conflicting row and runs ON DELETE actions (measured: results/replace-probe.json).
//   - Table names may be schema-qualified (`main.t`); any other schema (temp, attached) is unknown.
//   - Every statement must match a recognised form. A statement that does not (e.g. `WITH ... DELETE`, `DELETE ...
//     RETURNING`, VACUUM, CREATE VIRTUAL TABLE) is classified unknown, never safe.
//   - A table is "known empty" only after CREATE TABLE or an unqualified DELETE FROM in this migration; data in the
//     existing DB is otherwise assumed to exist (the detector never declares a migration safe for data it cannot see).
// Output: { classification: 'safe' | 'requires_trial' | 'dangerous' | 'unknown', findings[], affectedTables[] }.
//   safe            no drop/delete/rename touches an FK parent and nothing unparseable was seen
//   requires_trial  only the guarded backup/empty/rebuild/restore recipe (R2) touches FK parents; apply it to a copy
//                   of the DB and compare rows before auto-applying (E27-01 / E26-05)
//   dangerous       at least one hazard (rule codes below); do not auto-apply
//   unknown         input that the detector cannot analyse (no FK graph, triggers, unparseable or unrecognised SQL,
//                   writable_schema, temp/attached schema, UPDATE/upsert of an FK parent whose ON UPDATE is not modelled)

const BP = '--> statement-breakpoint';

export const RULES = {
  DROP_FK_PARENT: 'DROP TABLE of a table referenced by another possibly non-empty table: ON DELETE actions run on its rows',
  DELETE_FK_PARENT: 'DELETE FROM a table referenced by another possibly non-empty table: ON DELETE actions run',
  DELETE_WITHOUT_BACKUP: 'unqualified DELETE FROM without a prior __bak_ copy in the same migration',
  BACKUP_NOT_RESTORED: 'a __bak_ copy is never restored into its table',
  NO_DEFER: 'R2 recipe without PRAGMA defer_foreign_keys=ON before the first data change',
  NO_FK_GUARD: 'R2 recipe without the pragma_foreign_key_check guard after the restore',
  DEFER_OFF: 'PRAGMA defer_foreign_keys=OFF discards outstanding FK violations instead of reporting them (D1 docs)',
  FOREIGN_KEYS_OFF_NOOP: 'PRAGMA foreign_keys=OFF is a no-op inside a D1 migration (implicit transaction); do not rely on it',
  NO_FK_GRAPH: 'no FK graph was supplied, so DROP/RENAME/DELETE cannot be judged',
  TRIGGER: 'CREATE TRIGGER (statement splitting and DELETE/INSERT side effects are not analysed)',
  UNSAFE_PRAGMA: 'PRAGMA that changes schema semantics (writable_schema / legacy_alter_table / ignore_check_constraints)',
  UNPARSEABLE: 'statement could not be tokenised (unbalanced quote or comment)',
  REPLACE_FK_PARENT: 'REPLACE conflict resolution on a table referenced by another possibly non-empty table: the replaced row is deleted and ON DELETE actions run',
  UPDATE_FK_PARENT: 'UPDATE / upsert of a table referenced by another possibly non-empty table: ON UPDATE actions are not analysed',
  UNRECOGNISED: 'statement form not recognised by the detector (e.g. WITH ... DELETE, RETURNING, VACUUM, virtual table)',
  OTHER_SCHEMA: 'table qualified with a schema other than main (temp / attached databases are not analysed)',
};

const SEVERITY = {
  DROP_FK_PARENT: 'dangerous', DELETE_FK_PARENT: 'dangerous', DELETE_WITHOUT_BACKUP: 'dangerous',
  BACKUP_NOT_RESTORED: 'dangerous', NO_DEFER: 'dangerous', NO_FK_GUARD: 'dangerous', DEFER_OFF: 'dangerous',
  FOREIGN_KEYS_OFF_NOOP: 'info', NO_FK_GRAPH: 'unknown', TRIGGER: 'unknown', UNSAFE_PRAGMA: 'unknown', UNPARSEABLE: 'unknown',
  REPLACE_FK_PARENT: 'dangerous', UPDATE_FK_PARENT: 'unknown', UNRECOGNISED: 'unknown', OTHER_SCHEMA: 'unknown',
};

// ---------- FK graph loaders ----------

const norm = (id) => id.replace(/^[`"[]|[`"\]]$/g, '').toLowerCase();
const normAction = (a) => (a ? a.toUpperCase().replace(/\s+/g, ' ') : 'NO ACTION');

/** From a drizzle-kit 1.0 snapshot.json (version 7, `ddl` entries with entityType "fks"). */
export function fksFromDrizzleSnapshot(snapshot) {
  return snapshot.ddl
    .filter((e) => e.entityType === 'fks')
    .map((e) => ({ table: norm(e.table), parent: norm(e.tableTo), onDelete: normAction(e.onDelete) }));
}

/** From rows of `SELECT m.name AS tbl, f.* FROM sqlite_master m, pragma_foreign_key_list(m.name) f`. */
export function fksFromPragmaRows(rows) {
  const seen = new Map();
  for (const r of rows) seen.set(`${r.tbl}\u0000${r.id}`, { table: norm(r.tbl), parent: norm(r.table), onDelete: normAction(r.on_delete) });
  return [...seen.values()];
}

/** From CREATE TABLE statements (e.g. sqlite_master.sql or earlier migrations). */
export function fksFromCreateTableSql(sql) {
  const out = [];
  for (const st of splitStatements(sql).statements) {
    const c = parseCreateTable(st);
    if (c) out.push(...c.fks);
  }
  return out;
}

// ---------- tokenising ----------

/** Splits on drizzle breakpoints and on `;` outside quotes/comments. Unbalanced quotes => unparseable. */
export function splitStatements(sql) {
  const statements = [];
  const errors = [];
  for (const chunk of sql.split(BP)) {
    let cur = '';
    let i = 0;
    while (i < chunk.length) {
      const ch = chunk[i];
      if (ch === '-' && chunk[i + 1] === '-') {
        const e = chunk.indexOf('\n', i);
        i = e === -1 ? chunk.length : e + 1;
        cur += ' ';
        continue;
      }
      if (ch === '/' && chunk[i + 1] === '*') {
        const e = chunk.indexOf('*/', i + 2);
        if (e === -1) { errors.push(chunk.slice(i, i + 60)); i = chunk.length; break; }
        i = e + 2;
        cur += ' ';
        continue;
      }
      if (ch === "'" || ch === '"' || ch === '`' || ch === '[') {
        const close = ch === '[' ? ']' : ch;
        let j = i + 1;
        for (;;) {
          j = chunk.indexOf(close, j);
          if (j === -1) break;
          if (close !== ']' && chunk[j + 1] === close) { j += 2; continue; }
          break;
        }
        if (j === -1) { errors.push(chunk.slice(i, i + 60)); cur += chunk.slice(i); i = chunk.length; break; }
        cur += chunk.slice(i, j + 1);
        i = j + 1;
        continue;
      }
      if (ch === ';') {
        if (cur.trim()) statements.push(cur.trim());
        cur = '';
        i += 1;
        continue;
      }
      cur += ch;
      i += 1;
    }
    if (cur.trim()) statements.push(cur.trim());
  }
  return { statements, errors };
}

const ID1 = '(?:`[^`]+`|"[^"]+"|\\[[^\\]]+\\]|[A-Za-z_][\\w$]*)';
// A table name, optionally schema-qualified (`main`.`t`, main.t). Captured as one group; see splitQ().
const ID = `(${ID1}(?:\\s*\\.\\s*${ID1})?)`;

/** Splits a possibly qualified name into { schema, name } (both normalised; schema 'main' when absent). */
function splitQ(q) {
  const m = new RegExp(`^(${ID1})\\s*\\.\\s*(${ID1})$`).exec(q);
  return m ? { schema: norm(m[1]), name: norm(m[2]) } : { schema: 'main', name: norm(q) };
}

function topLevelParts(body) {
  const parts = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "'" || ch === '"' || ch === '`' || ch === '[') {
      const close = ch === '[' ? ']' : ch;
      const j = body.indexOf(close, i + 1);
      cur += body.slice(i, j + 1);
      i = j;
      continue;
    }
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

function parseCreateTable(st) {
  const m = new RegExp(`^CREATE\\s+(TEMP\\s+|TEMPORARY\\s+)?TABLE\\s+(?:IF\\s+NOT\\s+EXISTS\\s+)?${ID}\\s*(\\(|AS\\b)`, 'i').exec(st);
  if (!m) return null;
  const q = splitQ(m[2]);
  const table = q.name;
  const schema = m[1] ? 'temp' : q.schema;
  if (/^AS$/i.test(m[3])) {
    const src = new RegExp(`\\bFROM\\s+${ID}`, 'i').exec(st);
    return { table, schema, fks: [], asSelectFrom: src ? splitQ(src[1]).name : null };
  }
  const body = st.slice(st.indexOf('(') + 1, st.lastIndexOf(')'));
  const fks = [];
  for (const part of topLevelParts(body)) fks.push(...referencesIn(table, part));
  return { table, schema, fks };
}

/** FK edges declared in one column / table-constraint definition. */
function referencesIn(table, part) {
  const r = new RegExp(`\\bREFERENCES\\s+${ID}`, 'i').exec(part);
  if (!r) return [];
  const a = /\bON\s+DELETE\s+(CASCADE|SET\s+NULL|SET\s+DEFAULT|RESTRICT|NO\s+ACTION)/i.exec(part);
  return [{ table, parent: splitQ(r[1]).name, onDelete: normAction(a?.[1]) }];
}

// Statement forms that are recognised and cannot change rows of other tables through FK actions.
const BENIGN = [
  /^CREATE\s+(?:UNIQUE\s+)?INDEX\b/i,
  /^DROP\s+(?:INDEX|VIEW|TRIGGER)\b/i,
  /^CREATE\s+(?:TEMP\s+|TEMPORARY\s+)?VIEW\b/i,
  /^SELECT\b/i,
];

// ---------- analysis ----------

/**
 * @param {string} migrationSql  the migration file content
 * @param {{ fks?: Array<{table:string,parent:string,onDelete:string}> | null }} ctx  FK graph before the migration
 */
export function detect(migrationSql, { fks = null } = {}) {
  const findings = [];
  const add = (code, index, statement, extra = {}) =>
    findings.push({ code, severity: SEVERITY[code], message: RULES[code], statementIndex: index, statement: statement.slice(0, 160), ...extra });

  const { statements, errors } = splitStatements(migrationSql);
  for (const e of errors) add('UNPARSEABLE', -1, e);

  let edges = fks ? fks.map((e) => ({ ...e })) : null;
  const empty = new Set(); // tables known to be empty at this point of the migration
  const backups = new Map(); // __bak_x -> x
  const deletedWithBackup = new Set();
  const restored = new Set();
  let deferOn = false;
  let dataChanged = false;
  let fkGuard = false;
  let usesRecipe = false;
  const affected = new Set();

  /** Possibly non-empty tables (other than t itself) whose FKs reference t. */
  const childrenOf = (t) => edges.filter((e) => e.parent === t && e.table !== t && !empty.has(e.table) && !backups.has(e.table));
  /** Resolves a (possibly qualified) name; returns null after recording OTHER_SCHEMA for temp / attached schemas. */
  const tableOf = (q, i, st) => {
    const r = splitQ(q);
    if (r.schema !== 'main') { add('OTHER_SCHEMA', i, st, { table: `${r.schema}.${r.name}` }); return null; }
    return r.name;
  };
  const hazard = (code, i, st, t, kids) => {
    add(code, i, st, { table: t, children: kids.map((k) => ({ table: k.table, onDelete: k.onDelete })) });
    affected.add(t);
    kids.forEach((k) => affected.add(k.table));
  };

  statements.forEach((st, i) => {
    let m;
    if ((m = /^PRAGMA\s+(?:\w+\s*\.\s*)?(\w+)\s*(?:=\s*['"]?([\w-]+)['"]?|\(\s*['"]?([\w-]+)['"]?\s*\))?$/i.exec(st))) {
      const name = m[1].toLowerCase();
      const val = (m[2] ?? m[3] ?? '').toLowerCase();
      if (!val) return; // query form (e.g. PRAGMA foreign_key_check): no side effect on rows
      const on = ['on', '1', 'true', 'yes'].includes(val);
      if (name === 'foreign_keys' && !on) add('FOREIGN_KEYS_OFF_NOOP', i, st);
      if (name === 'defer_foreign_keys') {
        if (on) { if (!dataChanged) deferOn = true; } else add('DEFER_OFF', i, st);
      }
      if (['writable_schema', 'legacy_alter_table', 'ignore_check_constraints'].includes(name) && on) add('UNSAFE_PRAGMA', i, st);
      return;
    }
    if (/^CREATE\s+(TEMP\s+|TEMPORARY\s+)?TRIGGER\b/i.test(st)) { add('TRIGGER', i, st); return; }
    const c = parseCreateTable(st);
    if (c) {
      if (c.schema !== 'main') { add('OTHER_SCHEMA', i, st, { table: `${c.schema}.${c.table}` }); return; }
      if (c.asSelectFrom && c.table.startsWith('__bak_')) { backups.set(c.table, c.asSelectFrom); usesRecipe = true; }
      if (c.asSelectFrom) dataChanged = true;
      empty.add(c.table);
      if (c.asSelectFrom) empty.delete(c.table);
      if (edges) edges.push(...c.fks);
      return;
    }
    if (BENIGN.some((re) => re.test(st))) return;
    if (/pragma_foreign_key_check/i.test(st) && /^INSERT\s+INTO\s+\S*guard/i.test(st)) { fkGuard = true; return; }
    if ((m = new RegExp(`^ALTER\\s+TABLE\\s+${ID}\\s+RENAME\\s+TO\\s+${ID}$`, 'i').exec(st))) {
      const from = tableOf(m[1], i, st);
      if (from === null) return;
      const to = splitQ(m[2]).name;
      if (!edges) { add('NO_FK_GRAPH', i, st); return; }
      for (const e of edges) {
        if (e.table === from) e.table = to;
        if (e.parent === from) e.parent = to;
      }
      if (empty.delete(from)) empty.add(to);
      return;
    }
    if ((m = new RegExp(`^ALTER\\s+TABLE\\s+${ID}\\s+(RENAME|ADD|DROP)\\b(.*)$`, 'is').exec(st))) {
      // RENAME [COLUMN] a TO b / DROP [COLUMN] c change no rows of other tables; ADD [COLUMN] may add an FK edge.
      const t = tableOf(m[1], i, st);
      if (t === null) return;
      if (/^ADD$/i.test(m[2]) && edges) edges.push(...referencesIn(t, m[3]));
      return;
    }
    if ((m = new RegExp(`^DROP\\s+TABLE\\s+(?:IF\\s+EXISTS\\s+)?${ID}$`, 'i').exec(st))) {
      const t = tableOf(m[1], i, st);
      if (t === null) return;
      dataChanged = true;
      if (!edges) { add('NO_FK_GRAPH', i, st); return; }
      const kids = childrenOf(t);
      if (!empty.has(t) && kids.length) hazard('DROP_FK_PARENT', i, st, t, kids);
      edges = edges.filter((e) => e.table !== t);
      empty.delete(t);
      backups.delete(t);
      return;
    }
    if ((m = new RegExp(`^DELETE\\s+FROM\\s+${ID}\\s*(WHERE\\b.*)?$`, 'is').exec(st)) && !/\bRETURNING\b/i.test(m[2] ?? '')) {
      const t = tableOf(m[1], i, st);
      if (t === null) return;
      dataChanged = true;
      if (!edges) { add('NO_FK_GRAPH', i, st); return; }
      const backed = [...backups.values()].includes(t);
      if (!backed) { add('DELETE_WITHOUT_BACKUP', i, st, { table: t }); affected.add(t); }
      else deletedWithBackup.add(t);
      const kids = childrenOf(t);
      if (kids.length) hazard('DELETE_FK_PARENT', i, st, t, kids);
      if (!m[2]) empty.add(t);
      return;
    }
    if ((m = new RegExp(`^(?:REPLACE|INSERT(?:\\s+OR\\s+(ROLLBACK|ABORT|FAIL|IGNORE|REPLACE))?)\\s+INTO\\s+${ID}`, 'i').exec(st))) {
      const t = tableOf(m[2], i, st);
      if (t === null) return;
      dataChanged = true;
      const replace = /^REPLACE\b/i.test(st) || /^REPLACE$/i.test(m[1] ?? '');
      const upsert = /\bON\s+CONFLICT\b[^;]*\bDO\s+UPDATE\b/i.test(st);
      if ((replace || upsert) && !edges) { add('NO_FK_GRAPH', i, st); return; }
      if (replace || upsert) {
        const kids = empty.has(t) ? [] : childrenOf(t);
        if (kids.length) hazard(replace ? 'REPLACE_FK_PARENT' : 'UPDATE_FK_PARENT', i, st, t, kids);
      }
      empty.delete(t);
      const src = new RegExp(`\\bFROM\\s+${ID}`, 'i').exec(st);
      if (src && backups.has(splitQ(src[1]).name) && backups.get(splitQ(src[1]).name) === t) restored.add(t);
      return;
    }
    if ((m = new RegExp(`^UPDATE(?:\\s+OR\\s+(ROLLBACK|ABORT|FAIL|IGNORE|REPLACE))?\\s+${ID}\\s+SET\\b`, 'i').exec(st))) {
      const t = tableOf(m[2], i, st);
      if (t === null) return;
      dataChanged = true;
      if (!edges) { add('NO_FK_GRAPH', i, st); return; }
      const kids = empty.has(t) ? [] : childrenOf(t);
      if (kids.length) hazard(/^REPLACE$/i.test(m[1] ?? '') ? 'REPLACE_FK_PARENT' : 'UPDATE_FK_PARENT', i, st, t, kids);
      return;
    }
    add('UNRECOGNISED', i, st);
  });

  if (usesRecipe) {
    for (const t of deletedWithBackup) if (!restored.has(t)) add('BACKUP_NOT_RESTORED', -1, t, { table: t });
    if (!deferOn) add('NO_DEFER', -1, '(migration)');
    if (!fkGuard) add('NO_FK_GUARD', -1, '(migration)');
  }

  const sev = new Set(findings.map((f) => f.severity));
  let classification = 'safe';
  if (sev.has('unknown')) classification = 'unknown';
  if (sev.has('dangerous')) classification = 'dangerous';
  if (classification === 'safe' && usesRecipe) classification = 'requires_trial';
  return { classification, findings, affectedTables: [...affected].sort() };
}

/** Tables that depend on `table` through FKs (transitively), ordered parents before children; excludes `table`. */
export function dependentsOf(table, fks) {
  const t0 = norm(table);
  const order = [];
  const seen = new Set([t0]);
  const queue = [t0];
  while (queue.length) {
    const p = queue.shift();
    for (const e of fks) {
      if (e.parent === p && !seen.has(e.table)) { seen.add(e.table); order.push(e.table); queue.push(e.table); }
    }
  }
  return order;
}
