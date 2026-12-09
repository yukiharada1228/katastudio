// Migration SQL for each recipe. The naive recipe is drizzle-kit 1.0.0-rc.6 output copied verbatim; the others are
// hand-written custom migrations derived from the same CREATE TABLE statement.
const BP = '--> statement-breakpoint';

/** Splits a drizzle-kit migration into statements (breakpoints first, then trailing `;`). */
export function splitStatements(sql) {
  return sql
    .split(BP)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Extracts each `__new_X` rebuild block from a drizzle-kit generated migration.
 * Returns Map<table, { create, insert, drop, rename, extra[] }>, all statements verbatim.
 */
export function rebuildBlocks(sql) {
  const blocks = new Map();
  let cur = null;
  for (const st of splitStatements(sql)) {
    const m = /^CREATE TABLE `__new_([^`]+)`/.exec(st);
    if (m) {
      cur = { table: m[1], create: st, extra: [] };
      blocks.set(m[1], cur);
      continue;
    }
    if (!cur || /^PRAGMA foreign_keys/i.test(st)) continue;
    if (st.startsWith(`INSERT INTO \`__new_${cur.table}\``)) cur.insert = st;
    else if (st === `DROP TABLE \`${cur.table}\`;`) cur.drop = st;
    else if (st === `ALTER TABLE \`__new_${cur.table}\` RENAME TO \`${cur.table}\`;`) cur.rename = st;
    else cur.extra.push(st); // CREATE INDEX etc. that belong to the rebuilt table
  }
  return blocks;
}

const join = (parts) => parts.filter(Boolean).join(`\n${BP}\n`) + '\n';

/** R0: drizzle-kit output as generated (PRAGMA foreign_keys=OFF ... ON around the block). */
export function naive(b, { deferOn = false, deferOffAtEnd = false, guard = null } = {}) {
  return join([
    deferOn && 'PRAGMA defer_foreign_keys=ON;',
    guard?.before,
    'PRAGMA foreign_keys=OFF;',
    b.create,
    b.insert,
    b.drop,
    b.rename,
    ...b.extra,
    'PRAGMA foreign_keys=ON;',
    guard?.after,
    deferOffAtEnd && 'PRAGMA defer_foreign_keys=OFF;',
  ]);
}

/**
 * R1 (proposed safe recipe): rename the OLD table away with legacy_alter_table=ON so that child FK definitions keep
 * pointing at the name X, create the new X, copy, then drop the old table (which no FK references any more, so the
 * implicit DELETE of DROP TABLE has no child to cascade to). FK enforcement stays on; violations are deferred to the
 * end of the migration's transaction and additionally asserted with pragma_foreign_key_check.
 */
export function legacyRename(b, { copyWhere = null, guard = null, fkGuard = true } = {}) {
  const t = b.table;
  const create = b.create.replace(`CREATE TABLE \`__new_${t}\``, `CREATE TABLE \`${t}\``);
  let insert = b.insert.replace(`INSERT INTO \`__new_${t}\``, `INSERT INTO \`${t}\``).replace(
    new RegExp(`FROM \`${t}\`;$`),
    `FROM \`__old_${t}\`${copyWhere ? ` WHERE ${copyWhere}` : ''};`,
  );
  return join([
    'PRAGMA defer_foreign_keys=ON;',
    guard?.before,
    'PRAGMA legacy_alter_table=ON;',
    `ALTER TABLE \`${t}\` RENAME TO \`__old_${t}\`;`,
    create,
    insert,
    `DROP TABLE \`__old_${t}\`;`,
    ...b.extra,
    'PRAGMA legacy_alter_table=OFF;',
    fkGuard && FK_GUARD,
    guard?.after,
  ]);
}

/**
 * R2 (proposed safe recipe): back up the table and every FK dependent (transitively), empty the dependents
 * (children first) and the table, run drizzle's rebuild on the now-empty table (DROP TABLE has no rows to apply
 * ON DELETE actions to), then restore the table and the dependents (parents first). Runs under
 * defer_foreign_keys=ON in the migration's single transaction, then asserts pragma_foreign_key_check is empty.
 * `dependents` must be ordered parents before children and must not include the table itself.
 */
export function backupEmptyRestore(b, dependents, { guard = null, skipRestore = [], copyWhere = null } = {}) {
  const t = b.table;
  const restoreInsert = b.insert
    .replace(`INSERT INTO \`__new_${t}\``, `INSERT INTO \`${t}\``)
    .replace(new RegExp(`FROM \`${t}\`;$`), `FROM \`__bak_${t}\`${copyWhere ? ` WHERE ${copyWhere}` : ''};`);
  const all = [t, ...dependents];
  return join([
    'PRAGMA defer_foreign_keys=ON;',
    guard?.before,
    ...all.map((d) => `CREATE TABLE \`__bak_${d}\` AS SELECT * FROM \`${d}\`;`),
    ...[...dependents].reverse().map((d) => `DELETE FROM \`${d}\`;`),
    `DELETE FROM \`${t}\`;`,
    b.create,
    b.drop,
    b.rename,
    ...b.extra,
    restoreInsert,
    ...dependents.filter((d) => !skipRestore.includes(d)).map((d) => `INSERT INTO \`${d}\` SELECT * FROM \`__bak_${d}\`;`),
    ...all.map((d) => `DROP TABLE \`__bak_${d}\`;`),
    FK_GUARD,
    guard?.after,
  ]);
}

/** Fails the whole migration (CHECK constraint) if any FK violation exists at this point. */
export const FK_GUARD = [
  'CREATE TABLE `__e26_04_fk_guard` (`violations` integer NOT NULL CHECK (`violations` = 0));',
  'INSERT INTO `__e26_04_fk_guard` SELECT count(*) FROM pragma_foreign_key_check;',
  'DROP TABLE `__e26_04_fk_guard`;',
].join(`\n${BP}\n`);

/**
 * Row-preservation guard: records metrics (SQL scalar expressions) before the rebuild and asserts they are unchanged
 * after it, via a CHECK constraint, so that a loss aborts and rolls back the migration instead of being silent.
 */
export function metricGuard(metrics) {
  const rows = Object.entries(metrics);
  return {
    before: [
      'CREATE TABLE `__e26_04_row_guard` (`k` text PRIMARY KEY, `before` integer NOT NULL, `after` integer, CHECK (`after` IS NULL OR `after` = `before`));',
      ...rows.map(([k, expr]) => `INSERT INTO \`__e26_04_row_guard\` VALUES ('${k}', (${expr}), NULL);`),
    ].join(`\n${BP}\n`),
    after: [
      ...rows.map(([k, expr]) => `UPDATE \`__e26_04_row_guard\` SET \`after\` = (${expr}) WHERE \`k\` = '${k}';`),
      'DROP TABLE `__e26_04_row_guard`;',
    ].join(`\n${BP}\n`),
  };
}
