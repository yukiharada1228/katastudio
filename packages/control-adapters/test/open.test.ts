// Opening the management DB: private folder and file (threat model T-31), refusals, and no DDL on open.
import { chmodSync, mkdirSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { applyMigrations } from '../src/db/migrator.ts';
import { MANAGEMENT_DB_FILENAME, openManagementDb, UnsafeDataPathError } from '../src/db/open.ts';
import { dumpSchema, tempDir } from './helpers.ts';

const mode = (p: string) => statSync(p).mode & 0o777;

describe.skipIf(process.platform === 'win32')('openManagementDb', () => {
  it('creates the data folder 0700 and the DB file 0600, and runs no DDL', () => {
    const dataDir = join(tempDir(), 'nested', 'data');
    const m = openManagementDb(dataDir);
    try {
      expect(mode(dataDir)).toBe(0o700);
      expect(m.path).toBe(join(dataDir, MANAGEMENT_DB_FILENAME));
      expect(mode(m.path)).toBe(0o600);
      expect(dumpSchema(m.client)).toEqual([]);
      expect(m.client.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
      // SQLite's journal files get the DB file's permissions.
      applyMigrations(m.client, { now: () => 0 });
      m.client.exec('BEGIN');
      m.client.exec("INSERT INTO audit_events (id, actor, action, result, created_at) VALUES ('e', 'user', 'a', 'succeeded', 0)");
      for (const f of readdirSync(dataDir)) expect(mode(join(dataDir, f)) & 0o077, f).toBe(0);
      m.client.exec('COMMIT');
    } finally {
      m.close();
    }
  });

  it('reopens an existing DB', () => {
    const dataDir = join(tempDir(), 'data');
    const a = openManagementDb(dataDir);
    applyMigrations(a.client, { now: () => 0 });
    a.close();
    const b = openManagementDb(dataDir);
    expect(applyMigrations(b.client).applied).toEqual([]);
    b.close();
  });

  it('refuses a folder or file that other users can access, a symlink, or a non-file', () => {
    const open = (dir: string) => () => openManagementDb(dir);
    const wide = join(tempDir(), 'wide');
    mkdirSync(wide, { mode: 0o700 });
    chmodSync(wide, 0o755);
    expect(open(wide)).toThrow(UnsafeDataPathError);
    expect(open(wide)).toThrow(/other users can access it \(mode 755/);

    const fileWide = join(tempDir(), 'filewide');
    mkdirSync(fileWide, { mode: 0o700 });
    writeFileSync(join(fileWide, MANAGEMENT_DB_FILENAME), '', { mode: 0o644 });
    chmodSync(join(fileWide, MANAGEMENT_DB_FILENAME), 0o644);
    expect(open(fileWide)).toThrow(/other users can access it \(mode 644/);

    const real = join(tempDir(), 'real');
    mkdirSync(real, { mode: 0o700 });
    const link = join(tempDir(), 'link');
    symlinkSync(real, link);
    expect(open(link)).toThrow(/symbolic link/);

    const fileLinkDir = join(tempDir(), 'filelink');
    mkdirSync(fileLinkDir, { mode: 0o700 });
    const target = join(fileLinkDir, 'elsewhere.sqlite');
    writeFileSync(target, '', { mode: 0o600 });
    symlinkSync(target, join(fileLinkDir, MANAGEMENT_DB_FILENAME));
    expect(open(fileLinkDir)).toThrow(/symbolic link/);

    const dirAsFile = join(tempDir(), 'dirasfile');
    mkdirSync(join(dirAsFile, MANAGEMENT_DB_FILENAME), { recursive: true, mode: 0o700 });
    chmodSync(dirAsFile, 0o700);
    expect(open(dirAsFile)).toThrow(/not a file/);
  });
});
