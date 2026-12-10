import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach } from 'vitest';
import { buildManifest, MANIFEST_FILE, MIGRATIONS_DIR, readMigrations, serializeManifest } from '../src/db/migrations.ts';

const temps: string[] = [];
afterEach(() => {
  for (const d of temps.splice(0)) rmSync(d, { recursive: true, force: true });
});

export function tempDir(): string {
  const d = mkdtempSync(join(tmpdir(), 'kata-mgmt-db-'));
  temps.push(d);
  return d;
}

export function memoryDb(): DatabaseSync {
  return new DatabaseSync(':memory:', { enableForeignKeyConstraints: true });
}

export const committedNames = (): string[] => readMigrations().files.map((f) => f.name);

/** Copies the committed migrations (optionally only the first `count`) into a temp folder with a matching manifest. */
export function copyMigrations(count?: number): string {
  const dir = tempDir();
  const names = committedNames().slice(0, count);
  for (const n of names) cpSync(join(MIGRATIONS_DIR, n), join(dir, n), { recursive: true });
  writeManifest(dir);
  return dir;
}

/** Adds a migration folder (with an empty snapshot) to `dir`. Does not touch the manifest. */
export function addMigration(dir: string, name: string, sql: string): void {
  mkdirSync(join(dir, name));
  writeFileSync(join(dir, name, 'migration.sql'), sql);
  writeFileSync(join(dir, name, 'snapshot.json'), '{}\n');
}

export function writeManifest(dir: string): void {
  writeFileSync(join(dir, MANIFEST_FILE), serializeManifest(buildManifest(readMigrations(dir).files)));
}

/** All user tables (not SQLite's or the migrator's) with their rows in rowid order. */
export function dumpRows(client: DatabaseSync, tables?: readonly string[]): Record<string, unknown[]> {
  const names = tables ?? userTables(client);
  return Object.fromEntries(names.map((t) => [t, client.prepare(`SELECT * FROM "${t}" ORDER BY rowid`).all()]));
}

export function userTables(client: DatabaseSync): string[] {
  return (client.prepare("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '__studio_migrations' ORDER BY name").all() as { name: string }[]).map((r) => r.name);
}

/** The schema as SQLite stores it (every object's SQL), for before/after comparisons. */
export function dumpSchema(client: DatabaseSync): unknown[] {
  return client.prepare('SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY type, name').all();
}

export const listDir = (dir: string): string[] => readdirSync(dir).sort();
