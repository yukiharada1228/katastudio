// File access that never follows a symlink and never leaves the directory it was given (ADR-023, ADR-025;
// security considerations of E32-05: refuse path traversal, symlinks and reserved names). Paths are checked with the
// contract's syntactic rules first; then every segment is lstat-ed, so a symlinked file or ancestor is reported
// instead of being read.
import { createHash } from 'node:crypto';
import { closeSync, lstatSync, openSync, readSync, type Stats } from 'node:fs';
import { join } from 'node:path';
import { relativePathProblem } from '../contracts/paths.ts';

export type SafeEntry =
  | { kind: 'file'; absolute: string; size: number }
  | { kind: 'missing' }
  | { kind: 'not-a-regular-file' }
  | { kind: 'invalid-path' };

/** lstat that returns null for a missing entry. */
export function lstatOrNull(p: string): Stats | null {
  try {
    return lstatSync(p);
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code === 'ENOENT' || code === 'ENOTDIR') return null;
    throw e;
  }
}

/** Resolves `rel` (project- or registry-relative POSIX path) under `root` without following any symlink. */
export function locate(root: string, rel: string): SafeEntry {
  if (relativePathProblem(rel) !== null) return { kind: 'invalid-path' };
  const segments = rel.split('/');
  let current = root;
  for (const [i, segment] of segments.entries()) {
    current = join(current, segment);
    const st = lstatOrNull(current);
    if (st === null) return { kind: 'missing' };
    const last = i === segments.length - 1;
    if (st.isSymbolicLink()) return { kind: 'not-a-regular-file' };
    if (!last && !st.isDirectory()) return { kind: 'missing' };
    if (last && !st.isFile()) return { kind: 'not-a-regular-file' };
    if (last) return { kind: 'file', absolute: current, size: st.size };
  }
  return { kind: 'invalid-path' };
}

/** Reads a whole file located by {@link locate}, refusing files larger than `maxBytes`. */
export function readLocated(entry: { absolute: string; size: number }, maxBytes: number): Buffer | 'too-large' {
  if (entry.size > maxBytes) return 'too-large';
  const fd = openSync(entry.absolute, 'r');
  try {
    const chunks: Buffer[] = [];
    let total = 0;
    const buf = Buffer.alloc(64 * 1024);
    for (;;) {
      const n = readSync(fd, buf, 0, buf.length, null);
      if (n === 0) break;
      total += n;
      if (total > maxBytes) return 'too-large';
      chunks.push(Buffer.from(buf.subarray(0, n)));
    }
    return Buffer.concat(chunks, total);
  } finally {
    closeSync(fd);
  }
}

/** SHA-256 of a file's exact bytes, read in chunks (no size limit, nothing kept in memory). */
export function sha256File(absolute: string): string {
  const hash = createHash('sha256');
  const fd = openSync(absolute, 'r');
  try {
    const buf = Buffer.alloc(64 * 1024);
    for (;;) {
      const n = readSync(fd, buf, 0, buf.length, null);
      if (n === 0) break;
      hash.update(buf.subarray(0, n));
    }
  } finally {
    closeSync(fd);
  }
  return hash.digest('hex');
}

export const sha256 = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');
