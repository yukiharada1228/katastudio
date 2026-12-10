// Run-time guard of the migrator against transaction control inside a migration (BEGIN/END/COMMIT/ROLLBACK/
// SAVEPOINT/RELEASE). verifyMigrations refuses these statements (test/migrator.test.ts); here that check is
// bypassed so that the SQLite authorizer of the migrator is what stops them, and the migration must still be
// applied completely or not at all.
import { describe, expect, it, vi } from 'vitest';
import { applyMigrations, MigrationFailedError, migrationStatus } from '../src/db/migrator.ts';
import { addMigration, copyMigrations, memoryDb, userTables, writeManifest } from './helpers.ts';

vi.mock('../src/db/migrations.ts', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/db/migrations.ts')>();
  return {
    ...actual,
    verifyMigrations: (...args: Parameters<typeof actual.verifyMigrations>) => actual.verifyMigrations(...args).filter((p) => !p.includes('transaction control')),
  };
});

const now = () => 1796860800000;

describe('transaction control inside a migration (static check bypassed)', () => {
  it.each([
    ['COMMIT', 'CREATE TABLE `e` (`x` text);\n--> statement-breakpoint\nCOMMIT;\n--> statement-breakpoint\nCREATE TABLE `f` (`y` integer CHECK (`y` > 5));\n--> statement-breakpoint\nINSERT INTO `f` VALUES (1);'],
    ['END', 'CREATE TABLE `e` (`x` text); END; CREATE TABLE `f` (`y` text);'],
    ['ROLLBACK', 'CREATE TABLE `e` (`x` text); ROLLBACK; CREATE TABLE `f` (`y` text);'],
    ['BEGIN', 'CREATE TABLE `e` (`x` text); BEGIN; CREATE TABLE `f` (`y` text);'],
    ['SAVEPOINT', 'CREATE TABLE `e` (`x` text); SAVEPOINT s; CREATE TABLE `f` (`y` text); RELEASE s;'],
    ['RELEASE', 'CREATE TABLE `e` (`x` text); RELEASE s; CREATE TABLE `f` (`y` text);'],
  ])('%s is denied and the migration is rolled back completely', (_label, sql) => {
    const dir = copyMigrations();
    addMigration(dir, '20990101000000_txn', sql);
    writeManifest(dir);
    const c = memoryDb();
    expect(migrationStatus(c, { migrationsDir: dir }).problems).toEqual([]);

    let error: unknown;
    try {
      applyMigrations(c, { migrationsDir: dir, now });
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(MigrationFailedError);
    const f = error as MigrationFailedError;
    expect(f.failed).toBe('20990101000000_txn');
    expect(f.reason).toMatch(/not authorized/);
    expect(c.isTransaction).toBe(false);
    expect(userTables(c)).not.toContain('e');
    expect(userTables(c)).not.toContain('f');
    expect(userTables(c)).toContain('projects');
    expect(migrationStatus(c, { migrationsDir: dir }).pending).toEqual(['20990101000000_txn']);

    // The authorizer is removed afterwards: transaction control works again on this connection.
    c.exec('BEGIN; SAVEPOINT a; RELEASE a; COMMIT;');
  });
});
