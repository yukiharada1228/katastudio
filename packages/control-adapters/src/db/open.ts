// Opening the Studio management DB (E26-01).
//
// The DB lives in Studio's data folder on the user's PC, outside every project folder (threat model §5). Only the
// user may read or write it (T-31): the folder is created 0700 and the file 0600, and an existing folder or file
// that others can access, that is a symbolic link, or that belongs to another OS user is refused rather than
// silently changed. SQLite creates its journal files with the permissions of the DB file.
//
// Opening runs no DDL: applying migrations is the separate, explicit operation of ./migrator.ts. Foreign keys are
// enforced on every connection (node:sqlite enables them by default; set explicitly here).
import { closeSync, lstatSync, mkdirSync, openSync, type Stats } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { drizzle, type NodeSQLiteDatabase } from 'drizzle-orm/node-sqlite';

export const MANAGEMENT_DB_FILENAME = 'management.sqlite';
/** Wait for another connection's write lock instead of failing at once. */
export const BUSY_TIMEOUT_MS = 5000;

export class UnsafeDataPathError extends Error {
  readonly path: string;
  readonly reason: string;
  constructor(path: string, reason: string) {
    super(`refusing to use ${path}: ${reason}`);
    this.name = 'UnsafeDataPathError';
    this.path = path;
    this.reason = reason;
  }
}

function lstatOrUndefined(path: string): Stats | undefined {
  try {
    return lstatSync(path);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw e;
  }
}

function assertPrivate(path: string, st: Stats, kind: 'directory' | 'file'): void {
  if (st.isSymbolicLink()) throw new UnsafeDataPathError(path, 'it is a symbolic link');
  if (kind === 'directory' ? !st.isDirectory() : !st.isFile()) throw new UnsafeDataPathError(path, `it is not a ${kind}`);
  const uid = process.getuid?.();
  if (uid !== undefined && st.uid !== uid) throw new UnsafeDataPathError(path, 'it belongs to another user');
  if ((st.mode & 0o077) !== 0) {
    throw new UnsafeDataPathError(path, `other users can access it (mode ${(st.mode & 0o777).toString(8)}; expected ${kind === 'directory' ? '700' : '600'})`);
  }
}

/** Creates the data folder (0700) if needed and checks that only the current user can access it. */
export function ensurePrivateDataDir(dataDir: string): void {
  if (!lstatOrUndefined(dataDir)) mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  assertPrivate(dataDir, lstatSync(dataDir), 'directory');
}

export interface ManagementDb {
  readonly path: string;
  readonly client: DatabaseSync;
  readonly db: NodeSQLiteDatabase;
  close(): void;
}

/** Opens (creating if needed) `<dataDir>/management.sqlite`. Does not apply migrations. */
export function openManagementDb(dataDir: string): ManagementDb {
  ensurePrivateDataDir(dataDir);
  const path = join(dataDir, MANAGEMENT_DB_FILENAME);
  if (!lstatOrUndefined(path)) closeSync(openSync(path, 'wx', 0o600));
  assertPrivate(path, lstatSync(path), 'file');
  const client = new DatabaseSync(path, { enableForeignKeyConstraints: true, timeout: BUSY_TIMEOUT_MS });
  return { path, client, db: drizzle({ client }), close: () => client.close() };
}
