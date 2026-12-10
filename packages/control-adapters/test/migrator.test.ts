// Migrations of the Studio management DB: fresh DB (AT01), idempotent re-run (AT02), upgrade from each earlier
// version with rows (AT03), a failing migration in the middle, and the refusals (changed / removed / reordered /
// unlisted / forbidden migrations, a DB from another version).
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { getTableConfig, type SQLiteTable } from 'drizzle-orm/sqlite-core';
import { describe, expect, it } from 'vitest';
import { readManifest, readMigrations, verifyMigrations } from '../src/db/migrations.ts';
import { applyMigrations, HISTORY_TABLE, MigrationFailedError, MigrationRefusedError, migrationStatus } from '../src/db/migrator.ts';
import { auditEvents, idempotencyKeys, projects, workspaces } from '../src/db/schema.ts';
import { addMigration, committedNames, copyMigrations, dumpRows, dumpSchema, memoryDb, tempDir, userTables, writeManifest } from './helpers.ts';

const FIXTURES = join(import.meta.dirname, 'fixtures', 'upgrade');
const TABLES: SQLiteTable[] = [projects, workspaces, idempotencyKeys, auditEvents];
const NOW = 1796860800000;
const now = () => NOW;

type Row = Record<string, unknown>;
const pragma = (c: ReturnType<typeof memoryDb>, q: string): Row[] => c.prepare(q).all();

describe('committed migrations', () => {
  it('verify against migrations/manifest.json (a changed, removed or unlisted committed migration fails here)', () => {
    const { files, problems } = readMigrations();
    expect(problems).toEqual([]);
    expect(verifyMigrations(files, readManifest())).toEqual([]);
    expect(files.length).toBeGreaterThanOrEqual(2);
  });
});

describe('AT01: all migrations on an empty DB', () => {
  it('succeeds and the schema equals the Drizzle declaration', () => {
    const c = memoryDb();
    const r = applyMigrations(c, { now });
    expect(r).toEqual({ applied: committedNames(), alreadyApplied: [] });
    expect(userTables(c)).toEqual(TABLES.map((t) => getTableConfig(t).name).sort());
    expect(pragma(c, 'PRAGMA integrity_check')).toEqual([{ integrity_check: 'ok' }]);
    expect(pragma(c, 'PRAGMA foreign_key_check')).toEqual([]);

    for (const table of TABLES) {
      const cfg = getTableConfig(table);
      // Columns: names, order, NOT NULL, primary key. A single TEXT primary key is emitted without NOT NULL by
      // drizzle-kit (SQLite then accepts NULL); its `<table>_id_check` CHECK rejects NULL (test/schema.test.ts).
      const cols = pragma(c, `PRAGMA table_info("${cfg.name}")`);
      const compositePk = cfg.primaryKeys[0]?.columns.map((col) => col.name) ?? [];
      expect(cols.map((r) => ({ name: r.name, notnull: r.notnull === 1, pk: r.pk !== 0 })), cfg.name).toEqual(
        cfg.columns.map((col) => ({ name: col.name, notnull: !col.primary && col.notNull, pk: col.primary || compositePk.includes(col.name) })),
      );
      for (const col of cfg.columns.filter((x) => x.primary)) expect(cfg.checks.map((x) => x.name), cfg.name).toContain(`${cfg.name}_${col.name}_check`);
      // Declared indexes: uniqueness, columns, partial.
      const indexes = pragma(c, `PRAGMA index_list("${cfg.name}")`).filter((r) => r.origin === 'c');
      expect(indexes.map((r) => r.name).sort(), cfg.name).toEqual(cfg.indexes.map((i) => i.config.name).sort());
      for (const idx of cfg.indexes) {
        const row = indexes.find((r) => r.name === idx.config.name) as Row;
        expect(row.unique === 1, idx.config.name).toBe(idx.config.unique);
        expect(row.partial === 1, idx.config.name).toBe(idx.config.where !== undefined);
        const idxCols = pragma(c, `PRAGMA index_info("${idx.config.name}")`).map((r) => r.name);
        expect(idxCols, idx.config.name).toEqual(idx.config.columns.map((col) => (col as { name: string }).name));
      }
      // Foreign keys: columns, target, actions.
      const fks = pragma(c, `PRAGMA foreign_key_list("${cfg.name}")`);
      expect(fks.map((r) => ({ from: r.from, table: r.table, to: r.to, onDelete: r.on_delete, onUpdate: r.on_update })), cfg.name).toEqual(
        cfg.foreignKeys.map((fk) => {
          const ref = fk.reference();
          return { from: ref.columns[0]?.name, table: getTableConfig(ref.foreignTable).name, to: ref.foreignColumns[0]?.name, onDelete: fk.onDelete?.toUpperCase(), onUpdate: fk.onUpdate?.toUpperCase() };
        }),
      );
      // CHECK constraints by name in the stored table SQL.
      const tableSql = String((c.prepare("SELECT sql FROM sqlite_schema WHERE type = 'table' AND name = ?").get(cfg.name) as Row).sql);
      for (const chk of cfg.checks) expect(tableSql, chk.name).toContain(`"${chk.name}" CHECK`);
      expect([...tableSql.matchAll(/CONSTRAINT "([^"]+)" CHECK/g)].map((m) => m[1]).sort(), cfg.name).toEqual(cfg.checks.map((chk) => chk.name).sort());
    }

    const history = pragma(c, `SELECT name, sha256, applied_at FROM "${HISTORY_TABLE}" ORDER BY name`);
    expect(history).toEqual(readMigrations().files.map((f) => ({ name: f.name, sha256: f.sha256, applied_at: NOW })));
    expect(migrationStatus(c)).toEqual({ applied: committedNames(), pending: [], problems: [] });
  });
});

describe('AT02: re-applying the same migrations', () => {
  it('changes nothing and adds no history row', () => {
    const c = memoryDb();
    applyMigrations(c, { now });
    const schema = dumpSchema(c);
    const history = dumpRows(c, [HISTORY_TABLE]);
    const changes = c.prepare('SELECT total_changes() AS n').get();
    for (let i = 0; i < 3; i++) {
      expect(applyMigrations(c, { now: () => NOW + 1000 })).toEqual({ applied: [], alreadyApplied: committedNames() });
    }
    expect(dumpSchema(c)).toEqual(schema);
    expect(dumpRows(c, [HISTORY_TABLE])).toEqual(history);
    expect(c.prepare('SELECT total_changes() AS n').get()).toEqual(changes);
  });

  it('a second connection to the same file sees the migrations as applied', () => {
    const path = join(tempDir(), 'm.sqlite');
    const a = new DatabaseSync(path);
    const b = new DatabaseSync(path);
    expect(applyMigrations(a, { now }).applied).toEqual(committedNames());
    expect(applyMigrations(b, { now }).applied).toEqual([]);
    expect(dumpRows(b, [HISTORY_TABLE])[HISTORY_TABLE]).toHaveLength(committedNames().length);
    a.close();
    b.close();
  });
});

describe('AT03: upgrade from an earlier version (fixture rows)', () => {
  const names = committedNames();

  it('every migration has a seed fixture', () => {
    for (const n of names) expect(() => readFileSync(join(FIXTURES, `${n}.sql`)), n).not.toThrow();
  });

  for (let k = 1; k < names.length; k++) {
    it(`from ${names[k - 1]} to ${names[names.length - 1]}: succeeds and keeps the existing rows`, () => {
      const c = memoryDb();
      const old = copyMigrations(k);
      expect(applyMigrations(c, { migrationsDir: old, now }).applied).toEqual(names.slice(0, k));
      for (const n of names.slice(0, k)) c.exec(readFileSync(join(FIXTURES, `${n}.sql`), 'utf8'));
      const before = dumpRows(c);
      expect(Object.values(before).some((rows) => rows.length > 0)).toBe(true);

      expect(migrationStatus(c)).toEqual({ applied: names.slice(0, k), pending: names.slice(k), problems: [] });
      expect(applyMigrations(c, { now })).toEqual({ applied: names.slice(k), alreadyApplied: names.slice(0, k) });

      const after = dumpRows(c, Object.keys(before));
      expect(after).toEqual(before);
      expect(pragma(c, 'PRAGMA foreign_key_check')).toEqual([]);
      // The upgraded DB has the same schema as a fresh one.
      const fresh = memoryDb();
      applyMigrations(fresh, { now });
      expect(dumpSchema(c)).toEqual(dumpSchema(fresh));
      // and accepts the rows of the newer versions.
      for (const n of names.slice(k)) c.exec(readFileSync(join(FIXTURES, `${n}.sql`), 'utf8'));
    });
  }
});

describe('a migration that fails in the middle', () => {
  it('keeps the earlier migrations, rolls the failing one back completely and does not attempt the later ones', () => {
    const dir = copyMigrations();
    const names = committedNames();
    // The first statement succeeds, the second violates the CHECK on projects: the whole migration must vanish.
    addMigration(dir, '20990101000000_breaks', 'CREATE TABLE `half_done` (`id` text PRIMARY KEY);\n--> statement-breakpoint\nINSERT INTO projects (id, name, root_path, template_version, template_hash, created_at, updated_at) VALUES (\'x\', \'x\', \'relative/path\', \'0\', \'sha256:x\', 0, 0);');
    addMigration(dir, '20990101000001_later', 'CREATE TABLE `later` (`id` text PRIMARY KEY);');
    writeManifest(dir);
    const c = memoryDb();
    applyMigrations(c, { migrationsDir: copyMigrations(1), now });

    let error: unknown;
    try {
      applyMigrations(c, { migrationsDir: dir, now });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(MigrationFailedError);
    const f = error as MigrationFailedError;
    expect(f.applied).toEqual(names.slice(1));
    expect(f.failed).toBe('20990101000000_breaks');
    expect(f.notAttempted).toEqual(['20990101000001_later']);
    expect(f.reason).toMatch(/CHECK constraint failed/);
    expect(f.message).not.toMatch(/\n\s+at /); // no stack trace in the message

    expect(userTables(c)).not.toContain('half_done');
    expect(userTables(c)).not.toContain('later');
    expect(c.isTransaction).toBe(false);
    expect(migrationStatus(c, { migrationsDir: dir })).toEqual({ applied: names, pending: ['20990101000000_breaks', '20990101000001_later'], problems: [] });
  });

  it('rolls back a migration that leaves a foreign key violation', () => {
    const dir = copyMigrations();
    addMigration(dir, '20990101000000_dangling', "CREATE TABLE `child` (`id` text PRIMARY KEY, `p` text REFERENCES `projects`(`id`));\n--> statement-breakpoint\nPRAGMA defer_foreign_keys = ON;\n--> statement-breakpoint\nINSERT INTO `child` VALUES ('c', 'missing');");
    writeManifest(dir);
    const c = memoryDb();
    expect(() => applyMigrations(c, { migrationsDir: dir, now })).toThrow(MigrationFailedError);
    expect(userTables(c)).not.toContain('child');
    expect(migrationStatus(c, { migrationsDir: dir }).pending).toEqual(['20990101000000_dangling']);
  });
});

describe('refusals (nothing is applied)', () => {
  const refused = (fn: () => unknown): string[] => {
    try {
      fn();
    } catch (e) {
      if (e instanceof MigrationRefusedError) return [...e.problems];
      throw e;
    }
    throw new Error('expected MigrationRefusedError');
  };

  it('a committed migration changed after the manifest was written', () => {
    const dir = copyMigrations();
    const [first] = committedNames();
    const p = join(dir, first as string, 'migration.sql');
    writeFileSync(p, `${readFileSync(p, 'utf8')}\nCREATE INDEX \`extra\` ON \`projects\` (\`name\`);`);
    const c = memoryDb();
    expect(refused(() => applyMigrations(c, { migrationsDir: dir }))).toEqual([expect.stringContaining('migration.sql differs from manifest.json')]);
    expect(dumpSchema(c)).toEqual([]);
  });

  it('a migration changed after it was applied to the DB (manifest rewritten to match)', () => {
    const dir = copyMigrations();
    const c = memoryDb();
    applyMigrations(c, { migrationsDir: dir, now });
    const [first] = committedNames();
    const p = join(dir, first as string, 'migration.sql');
    writeFileSync(p, `${readFileSync(p, 'utf8')}\n`);
    writeManifest(dir);
    const schema = dumpSchema(c);
    expect(refused(() => applyMigrations(c, { migrationsDir: dir }))).toEqual([expect.stringContaining('the applied migration differs from the file')]);
    expect(migrationStatus(c, { migrationsDir: dir }).problems).toHaveLength(1);
    expect(dumpSchema(c)).toEqual(schema);
  });

  it('a DB with a migration this version does not know (newer Studio)', () => {
    const newer = copyMigrations();
    addMigration(newer, '20990101000000_newer', 'CREATE TABLE `newer` (`id` text PRIMARY KEY);');
    writeManifest(newer);
    const c = memoryDb();
    applyMigrations(c, { migrationsDir: newer, now });
    expect(refused(() => applyMigrations(c, { now }))).toEqual([expect.stringContaining('20990101000000_newer')]);
  });

  it('removed, reordered, unlisted and same-second migrations', () => {
    const names = committedNames();
    const removed = copyMigrations();
    rmSync(join(removed, names[0] as string), { recursive: true });
    expect(refused(() => applyMigrations(memoryDb(), { migrationsDir: removed })).join('\n')).toMatch(/missing from the migrations folder|reordered/);

    const unlisted = copyMigrations();
    addMigration(unlisted, '20990101000000_unlisted', 'CREATE TABLE `u` (`id` text PRIMARY KEY);');
    expect(refused(() => applyMigrations(memoryDb(), { migrationsDir: unlisted }))).toEqual([expect.stringContaining('not in manifest.json')]);

    const sameSecond = copyMigrations();
    addMigration(sameSecond, '20990101000000_a', 'CREATE TABLE `a` (`id` text PRIMARY KEY);');
    addMigration(sameSecond, '20990101000000_b', 'CREATE TABLE `b` (`id` text PRIMARY KEY);');
    writeManifest(sameSecond);
    expect(refused(() => applyMigrations(memoryDb(), { migrationsDir: sameSecond }))).toEqual([expect.stringContaining('same time prefix')]);

    const stray = copyMigrations();
    writeFileSync(join(stray, 'notes.sql'), 'DROP TABLE projects;');
    expect(refused(() => applyMigrations(memoryDb(), { migrationsDir: stray }))).toEqual([expect.stringContaining('unexpected entry')]);
  });

  it.each([
    ['DROP TABLE', 'DROP TABLE `audit_events`;'],
    ['table rebuild', 'CREATE TABLE `__new_projects` (`id` text PRIMARY KEY);'],
    ['PRAGMA foreign_keys', 'PRAGMA foreign_keys=OFF;'],
    ['REPLACE', "INSERT OR REPLACE INTO audit_events (id, actor, action, result, created_at) VALUES ('e', 'user', 'a', 'succeeded', 0);"],
    ['DELETE', 'DELETE FROM `audit_events`;'],
    ['DELETE in a CTE', 'WITH x AS (SELECT 1) DELETE FROM audit_events;'],
    ['comment-split keyword', 'DROP/**/TABLE `audit_events`;'],
    ['table rename', 'ALTER TABLE `audit_events` RENAME TO `old_events`;'],
    ['COMMIT', 'CREATE TABLE `e` (`x` text);\n--> statement-breakpoint\nCOMMIT;\n--> statement-breakpoint\nCREATE TABLE `f` (`y` integer CHECK (`y` > 5));'],
    ['END', 'CREATE TABLE `e` (`x` text); END TRANSACTION; CREATE TABLE `f` (`y` text);'],
    ['BEGIN', 'BEGIN; CREATE TABLE `e` (`x` text);'],
    ['ROLLBACK', 'CREATE TABLE `e` (`x` text); rollback;'],
    ['SAVEPOINT', 'SAVEPOINT s; CREATE TABLE `e` (`x` text); RELEASE s;'],
    ['RELEASE after a comment', 'CREATE TABLE `e` (`x` text); /* c */ RELEASE SAVEPOINT s;'],
  ])('a migration with %s (ADR-016 condition 3)', (_label, sql) => {
    const dir = copyMigrations();
    addMigration(dir, '20990101000000_forbidden', sql);
    writeManifest(dir);
    const c = memoryDb();
    applyMigrations(c, { migrationsDir: copyMigrations(), now });
    const schema = dumpSchema(c);
    expect(refused(() => applyMigrations(c, { migrationsDir: dir }))).toEqual([expect.stringContaining('never applied automatically')]);
    expect(dumpSchema(c)).toEqual(schema);
  });

  it('an ON CONFLICT ROLLBACK clause is not a transaction control statement', () => {
    const dir = copyMigrations();
    addMigration(dir, '20990101000000_conflict', 'CREATE TABLE `x` (`id` text PRIMARY KEY ON CONFLICT ROLLBACK);');
    writeManifest(dir);
    expect(applyMigrations(memoryDb(), { migrationsDir: dir, now }).applied).toContain('20990101000000_conflict');
  });

  it('an FK ON DELETE clause alone is not a DELETE statement', () => {
    const dir = copyMigrations();
    addMigration(dir, '20990101000000_fk', 'CREATE TABLE `x` (`id` text PRIMARY KEY, `p` text REFERENCES `projects`(`id`) ON UPDATE RESTRICT ON DELETE RESTRICT);');
    writeManifest(dir);
    expect(applyMigrations(memoryDb(), { migrationsDir: dir, now }).applied).toContain('20990101000000_fk');
  });
});
