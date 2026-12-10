// Read-only snapshot of the project and the registry for a plan (E32-02 scope: "dry-run makes no change to the
// project, the database or external services"). Nothing here writes, creates, renames or locks anything, starts a
// process or opens the network: it lists directories, lstat-s entries and reads regular files opened with
// O_NOFOLLOW. The Git revision is read by the caller (the CLI already does so without optional locks and with Git's
// programs neutralised, packages/cli/src/cli/project.ts) and passed in.
//
// Each path is walked segment by segment from the root (docs/spikes/E32-12.md §3.1): every segment must be the exact
// name on disk (a name equal only after case folding or NFC normalization is a collision: on APFS/NTFS it is the
// same file, on a case-sensitive volume it becomes one when the project is cloned to macOS or Windows), no segment
// may be a symlink, every ancestor must be a directory and the path itself, if it exists, a regular file.
import { closeSync, constants, fstatSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { foldPath, pathProblem } from './paths.ts';
import { PACKAGE_JSON_PATH, snapshotRequest, type PlanOptions } from './plan.ts';
import type { Resolution } from './resolver.ts';
import type { PathState, ProjectSnapshot } from './types.ts';

const MAX_PACKAGE_JSON_BYTES = 1024 * 1024;

function errno(e: unknown): string | undefined {
  return (e as NodeJS.ErrnoException).code;
}

/** Names in `dir`; null when it does not exist; 'unreadable' on any other error (e.g. EACCES). */
function listOrNull(dir: string): string[] | null | 'unreadable' {
  try {
    return readdirSync(dir);
  } catch (e) {
    if (errno(e) === 'ENOENT' || errno(e) === 'ENOTDIR') return null;
    return 'unreadable';
  }
}

/** Locates `rel` under `root` without following symlinks; returns the absolute path of a regular file or a state. */
function locate(root: string, rel: string): { kind: 'file'; absolute: string } | Exclude<PathState, { kind: 'file' }> {
  if (pathProblem(rel) !== null) return { kind: 'unsafe', reason: 'invalid-path' };
  const segments = rel.split('/');
  let current = root;
  for (const [i, segment] of segments.entries()) {
    const names = listOrNull(current);
    if (names === null) return { kind: 'missing' };
    if (names === 'unreadable') return { kind: 'unsafe', reason: 'unreadable' };
    if (!names.includes(segment)) {
      const folded = foldPath(segment);
      return names.some((n) => foldPath(n) === folded) ? { kind: 'unsafe', reason: 'case-collision-on-disk' } : { kind: 'missing' };
    }
    current = join(current, segment);
    let st;
    try {
      st = lstatSync(current);
    } catch (e) {
      if (errno(e) === 'ENOENT') return { kind: 'missing' };
      return { kind: 'unsafe', reason: 'unreadable' };
    }
    if (st.isSymbolicLink()) return { kind: 'unsafe', reason: 'symlink' };
    const last = i === segments.length - 1;
    if (!last && !st.isDirectory()) return { kind: 'unsafe', reason: 'ancestor-not-directory' };
    if (last && !st.isFile()) return { kind: 'unsafe', reason: 'not-regular-file' };
  }
  return { kind: 'file', absolute: current };
}

/** Reads a regular file without following a symlink at the last segment, up to `maxBytes` (or no limit). */
function readNoFollow(absolute: string, maxBytes = Infinity): Buffer | 'too-large' | 'unreadable' {
  let fd: number;
  try {
    fd = openSync(absolute, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch {
    return 'unreadable';
  }
  try {
    if (!fstatSync(fd).isFile()) return 'unreadable';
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
  } catch {
    return 'unreadable';
  } finally {
    closeSync(fd);
  }
}

function hashNoFollow(absolute: string): string | null {
  let fd: number;
  try {
    fd = openSync(absolute, constants.O_RDONLY | constants.O_NOFOLLOW);
  } catch {
    return null;
  }
  try {
    if (!fstatSync(fd).isFile()) return null;
    const hash = createHash('sha256');
    const buf = Buffer.alloc(64 * 1024);
    for (;;) {
      const n = readSync(fd, buf, 0, buf.length, null);
      if (n === 0) break;
      hash.update(buf.subarray(0, n));
    }
    return hash.digest('hex');
  } catch {
    return null;
  } finally {
    closeSync(fd);
  }
}

/** State of one project path: missing, a regular file with its SHA-256, or why it is unsafe. */
export function readPathState(root: string, rel: string): PathState {
  const located = locate(root, rel);
  if (located.kind !== 'file') return located;
  const sha = hashNoFollow(located.absolute);
  return sha === null ? { kind: 'unsafe', reason: 'unreadable' } : { kind: 'file', sha256: sha };
}

/** npm dependency names and versions of the root package.json (dependencies first, then devDependencies). */
export function readNpmDependencies(root: string): ProjectSnapshot['npmDependencies'] {
  const located = locate(root, PACKAGE_JSON_PATH);
  if (located.kind === 'missing') return 'missing';
  if (located.kind !== 'file') return 'unreadable';
  const bytes = readNoFollow(located.absolute, MAX_PACKAGE_JSON_BYTES);
  if (typeof bytes === 'string') return 'unreadable';
  let pkg: unknown;
  try {
    pkg = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return 'unreadable';
  }
  if (pkg === null || typeof pkg !== 'object' || Array.isArray(pkg)) return 'unreadable';
  const out: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const field of ['dependencies', 'devDependencies']) {
    const deps = (pkg as Record<string, unknown>)[field];
    if (deps === undefined) continue;
    if (deps === null || typeof deps !== 'object' || Array.isArray(deps)) return 'unreadable';
    for (const [name, version] of Object.entries(deps)) {
      if (typeof version !== 'string') return 'unreadable';
      if (!Object.hasOwn(out, name)) out[name] = version;
    }
  }
  return out;
}

export interface SnapshotInput {
  projectRoot: string;
  /** Root of the registry the resolution came from (`<name>/<version>/<source>` below it, ADR-023 (1)). */
  registryRoot: string;
  baseRevision: string | null;
  resolution: Resolution;
  lockPath: PlanOptions['lockPath'];
}

/** Everything buildAddPlan needs to know about the project and the registry. Read-only. */
export function takeSnapshot(input: SnapshotInput): ProjectSnapshot {
  const request = snapshotRequest(input.resolution, { lockPath: input.lockPath });
  const paths: Record<string, PathState> = {};
  for (const p of request.paths) paths[p] = readPathState(input.projectRoot, p);
  const sources: Record<string, string | null> = {};
  for (const s of request.sources) {
    const state = readPathState(input.registryRoot, `${s.module}/${s.version}/${s.source}`);
    sources[s.key] = state.kind === 'file' ? state.sha256 : null;
  }
  return { baseRevision: input.baseRevision, paths, npmDependencies: readNpmDependencies(input.projectRoot), sources };
}
