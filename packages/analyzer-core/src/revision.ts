// Stable file enumeration and the revision hash (ADR-014, design §10 "安定したファイル集合とrevision hash").
//
// The revision is a sha256 content hash of the analysed file set, taken from the working tree (uncommitted changes
// included). It is computed from relative POSIX NFC paths and raw file bytes only, so it does not depend on the
// directory the project is checked out to, the order in which the file system lists entries, the OS, or the
// Unicode form the file system reports names in. Same revision => same analyzer input.
//
// Enumeration policy (README "Enumeration policy"):
//   - ignore rules: VCS/dependency/build-output directories, OS metadata (`.DS_Store`, AppleDouble `._*`) and local
//     secret files (`.env*`, `.dev.vars*`) are not listed and not hashed. `.gitignore` is NOT read: analyzers that
//     work from a tsconfig Program use `revisionOfFiles` with the Program's file list instead (E13-03 §7).
//   - symlinks below the root are never followed (neither files nor directories, nor a linked parent directory of a
//     path given to `fileSetFromPaths`): they are listed as skipped and their target is not read, so a link cannot
//     pull files from outside the project into the analysis. Files are opened with O_NOFOLLOW where the OS has it.
//     The root itself may be a symlink (macOS `/tmp`, `/var` are): it is the directory the user chose, and it is
//     resolved once to its real path before anything below it is listed.
//   - names that differ only by case (or only by Unicode normalization) in one directory are all skipped
//     (`case-collision`): the contract rejects such paths and they are ambiguous on case-insensitive file systems.
//   - binary files (a NUL byte in the first 8000 bytes, as git does) and files over `maxFileBytes` are hashed but
//     marked, so analyzers report them as skipped instead of parsing them.
//   - more than `maxFiles` files or directories deeper than `maxDepth` make the result partial (`limitExceeded`).
//     The walk order is canonical, so which files are kept is deterministic too.
// The analyzed code is never imported or executed; files are only read.
import { createHash } from 'node:crypto';
import { closeSync, constants, fstatSync, lstatSync, openSync, readSync, readdirSync, realpathSync, type Stats } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { compareStrings, pathProblem, toContractPath } from '@katastudio/graph-contract';

/** Version tag hashed into every revision. Change it whenever the hashed byte format changes. */
export const REVISION_FORMAT = 'katastudio-revision-v1';

/**
 * Default limits. These are provisional values of this harness, not measured budgets: E17-01 fixes the analysis
 * time/file/memory limits (guess, to be replaced by E17-01's measurements).
 */
export const DEFAULT_LIMITS = {
  maxFiles: 20_000,
  maxDepth: 64,
  maxFileBytes: 1024 * 1024,
} as const;

/** Bytes inspected for a NUL byte to classify a file as binary (git's heuristic uses the same size). */
export const BINARY_SNIFF_BYTES = 8000;

export const DEFAULT_IGNORED_DIRECTORIES: readonly string[] = [
  '.git',
  '.hg',
  '.svn',
  'node_modules',
  '.wrangler',
  'dist',
  'build',
  'coverage',
  '.turbo',
  '.vite',
  '.cache',
  '__pycache__',
  '.venv',
  '.pytest_cache',
  '.mypy_cache',
  '.ruff_cache',
];

const DEFAULT_IGNORED_FILE_NAMES = new Set(['.DS_Store', 'Thumbs.db', 'desktop.ini']);

/** True for names the default rules ignore. Exported for documentation and tests. */
export function isIgnoredByDefault(name: string, type: EntryType): boolean {
  if (type === 'directory') return DEFAULT_IGNORED_DIRECTORIES.includes(name);
  if (DEFAULT_IGNORED_FILE_NAMES.has(name)) return true;
  if (name.startsWith('._')) return true; // AppleDouble files written by macOS tar/cp on non-HFS volumes
  if (name.endsWith('.tsbuildinfo')) return true;
  // local secrets: never hashed (a content hash of a short secret can be brute-forced) and never analysed
  if (name === '.env' || (name.startsWith('.env.') && name !== '.env.example')) return true;
  if (name === '.dev.vars' || name.startsWith('.dev.vars.')) return true;
  return false;
}

export type EntryType = 'file' | 'directory' | 'symlink' | 'other';
export type FileKind = 'text' | 'binary' | 'huge';
export type SkipReason = 'symlink' | 'special' | 'case-collision' | 'depth-limit';
export type ProblemCode = 'invalid-path' | 'outside-root' | 'unreadable' | 'changed-during-read' | 'file-limit';

export interface EnumeratedFile {
  /** Project-relative POSIX NFC path (graph-contract `RelPathSchema`). */
  path: string;
  /** Absolute path on this machine, with the names as the file system reports them. Never put it in output. */
  fsPath: string;
  size: number;
}

export interface SkippedEntry {
  path: string;
  type: EntryType;
  reason: SkipReason;
}

export interface EnumerationProblem {
  code: ProblemCode;
  /** The contract path when there is one, otherwise the JSON-escaped NFC name relative to the root. */
  path: string;
  message: string;
}

export interface FileSet {
  files: EnumeratedFile[];
  skipped: SkippedEntry[];
  problems: EnumerationProblem[];
  /** More files than `maxFiles`, or directories deeper than `maxDepth`: the result must be reported as partial. */
  limitExceeded: boolean;
  maxFiles: number;
}

export interface HashedFile {
  path: string;
  size: number;
  kind: FileKind;
  /** sha256 of the raw bytes, 64 lowercase hex. */
  sha256: string;
}

export interface RevisionResult {
  /** `sha256:<64 hex>` (graph-contract `RevisionSchema`). */
  revision: string;
  files: HashedFile[];
  skipped: SkippedEntry[];
  problems: EnumerationProblem[];
  limitExceeded: boolean;
  /** limitExceeded, or any problem. An analyzer must then emit `status: partial` (or `failed`). */
  partial: boolean;
  /** False when a file changed while it was hashed: compute again before trusting the revision (§10). */
  stable: boolean;
}

export interface EnumerateOptions {
  maxFiles?: number;
  maxDepth?: number;
  /** Extra ignore rule, applied after the default rules. `path` is the contract path of the entry. */
  ignore?: (path: string, type: EntryType) => boolean;
  /** Apply the default ignore rules (default true). */
  defaultIgnores?: boolean;
  /**
   * Test hook: rearranges the names `readdir` returned before the walk sorts them. The result must not depend on
   * it; the determinism tests pass reversed and shuffled orders here.
   */
  reorder?: (names: string[]) => string[];
}

export interface HashOptions {
  maxFileBytes?: number;
}

const typeOf = (st: Stats): EntryType => (st.isSymbolicLink() ? 'symlink' : st.isDirectory() ? 'directory' : st.isFile() ? 'file' : 'other');
const escapeName = (s: string): string => JSON.stringify(s);
const byPath = <T extends { path: string }>(a: T, b: T): number => compareStrings(a.path, b.path);
const caseKey = (s: string): string => s.toLowerCase();

/** Lists the project's files in a canonical order (see the policy at the top of this file). */
export function enumerateFiles(root: string, options: EnumerateOptions = {}): FileSet {
  const absRoot = realRootOf(root);
  const maxFiles = options.maxFiles ?? DEFAULT_LIMITS.maxFiles;
  const maxDepth = options.maxDepth ?? DEFAULT_LIMITS.maxDepth;
  const useDefaults = options.defaultIgnores ?? true;
  const files: EnumeratedFile[] = [];
  const skipped: SkippedEntry[] = [];
  const problems: EnumerationProblem[] = [];
  let limitExceeded = false;
  let stopped = false;

  const walk = (dirFs: string, dirRel: string, depth: number): void => {
    let names: string[];
    try {
      names = readdirSync(dirFs);
    } catch (e) {
      problems.push({ code: 'unreadable', path: dirRel || '.', message: `cannot read directory: ${(e as NodeJS.ErrnoException).code ?? 'error'}` });
      return;
    }
    if (options.reorder) names = options.reorder([...names]);
    const entries: { raw: string; name: string; rel: string; type: EntryType }[] = [];
    for (const raw of names) {
      const name = raw.normalize('NFC');
      const rel = dirRel ? `${dirRel}/${name}` : name;
      let type: EntryType;
      try {
        type = typeOf(lstatSync(join(dirFs, raw)));
      } catch (e) {
        problems.push({ code: 'unreadable', path: escapeName(rel), message: `cannot stat: ${(e as NodeJS.ErrnoException).code ?? 'error'}` });
        continue;
      }
      // a symlink named like an ignored directory (`node_modules -> ...`) is ignored like the directory
      const ignored =
        type === 'directory' ? isIgnoredByDefault(name, 'directory') : isIgnoredByDefault(name, 'file') || (type === 'symlink' && isIgnoredByDefault(name, 'directory'));
      if (useDefaults && ignored) continue;
      const problem = pathProblem(rel);
      if (problem) {
        problems.push({ code: 'invalid-path', path: escapeName(rel), message: problem.message });
        continue;
      }
      if (options.ignore?.(rel, type)) continue;
      entries.push({ raw, name, rel, type });
    }
    entries.sort((a, b) => compareStrings(a.name, b.name) || compareStrings(a.raw, b.raw));
    const groups = new Map<string, number>();
    for (const e of entries) groups.set(caseKey(e.name), (groups.get(caseKey(e.name)) ?? 0) + 1);
    for (const e of entries) {
      if (stopped) return;
      if ((groups.get(caseKey(e.name)) ?? 0) > 1) {
        skipped.push({ path: e.rel, type: e.type, reason: 'case-collision' });
        continue;
      }
      if (e.type === 'symlink') skipped.push({ path: e.rel, type: e.type, reason: 'symlink' });
      else if (e.type === 'other') skipped.push({ path: e.rel, type: e.type, reason: 'special' });
      else if (e.type === 'directory') {
        if (depth + 1 > maxDepth) {
          skipped.push({ path: e.rel, type: e.type, reason: 'depth-limit' });
          limitExceeded = true;
        } else walk(join(dirFs, e.raw), e.rel, depth + 1);
      } else {
        if (files.length >= maxFiles) {
          limitExceeded = true;
          stopped = true;
          problems.push({ code: 'file-limit', path: e.rel, message: `more than ${maxFiles} files; the rest is not analysed` });
          return;
        }
        const fsPath = join(dirFs, e.raw);
        files.push({ path: e.rel, fsPath, size: lstatSync(fsPath).size });
      }
    }
  };

  walk(absRoot, '', 0);
  return { files: files.sort(byPath), skipped: skipped.sort(byPath), problems: sortProblems(problems), limitExceeded, maxFiles };
}

/** The real path of the root (the root itself may be a symlink); the resolved path when it does not exist. */
function realRootOf(root: string): string {
  const abs = resolve(root);
  try {
    return realpathSync(abs);
  } catch {
    return abs;
  }
}

/** The path of `abs` relative to `base` when it lies strictly inside it, else null (lexical check). */
function inside(base: string, abs: string): string | null {
  const rel = relative(base, abs);
  return rel === '' || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) ? null : rel;
}

/**
 * Builds a file set from an explicit list (for example the source files of a tsconfig Program, as E13-03 §7
 * recommends). Paths may be absolute or relative to `root` (or to its real path, when the root is a symlink); they
 * must lie inside it. Symlinks are not followed: every directory between the root and the file is checked with
 * lstat, and a path that runs through a linked directory is not read; the link is listed as skipped (reason
 * `symlink`), as `enumerateFiles` lists it. A link as the file itself is skipped the same way. This does not rely
 * on the caller passing real paths (with `preserveSymlinks` TypeScript reports link paths).
 */
export function fileSetFromPaths(root: string, paths: readonly string[], options: { maxFiles?: number } = {}): FileSet {
  const absRoot = resolve(root);
  const realRoot = realRootOf(root);
  const maxFiles = options.maxFiles ?? DEFAULT_LIMITS.maxFiles;
  const candidates: { path: string; fsPath: string; type: EntryType; size: number }[] = [];
  const skipped: SkippedEntry[] = [];
  const problems: EnumerationProblem[] = [];
  const seen = new Set<string>();
  const skippedLinks = new Set<string>();
  for (const p of paths) {
    const abs = resolve(absRoot, p);
    const rel = inside(realRoot, abs) ?? inside(absRoot, abs);
    if (rel === null) {
      problems.push({ code: 'outside-root', path: escapeName(p.normalize('NFC')), message: 'file is outside the project root' });
      continue;
    }
    const contract = toContractPath(rel);
    if (!contract.ok) {
      problems.push({ code: 'invalid-path', path: escapeName(rel.normalize('NFC')), message: contract.problem.message });
      continue;
    }
    if (seen.has(contract.path)) continue;
    seen.add(contract.path);
    // walk from the real root, one name at a time, so that no symlink (file or parent directory) is followed
    const segments = rel.split(sep);
    let fsPath = realRoot;
    let blocked = false;
    for (let i = 0; i < segments.length - 1 && !blocked; i++) {
      fsPath = join(fsPath, segments[i] ?? '');
      let st: Stats;
      try {
        st = lstatSync(fsPath);
      } catch (e) {
        problems.push({ code: 'unreadable', path: contract.path, message: `cannot stat: ${(e as NodeJS.ErrnoException).code ?? 'error'}` });
        blocked = true;
        break;
      }
      if (st.isDirectory()) continue;
      blocked = true;
      const ancestor = contract.path.split('/').slice(0, i + 1).join('/');
      if (st.isSymbolicLink()) {
        if (!skippedLinks.has(ancestor)) skipped.push({ path: ancestor, type: 'symlink', reason: 'symlink' });
        skippedLinks.add(ancestor);
      } else problems.push({ code: 'unreadable', path: contract.path, message: 'a parent of the file is not a directory' });
    }
    if (blocked) continue;
    fsPath = join(fsPath, segments[segments.length - 1] ?? '');
    let st: Stats;
    try {
      st = lstatSync(fsPath);
    } catch (e) {
      problems.push({ code: 'unreadable', path: contract.path, message: `cannot stat: ${(e as NodeJS.ErrnoException).code ?? 'error'}` });
      continue;
    }
    if (st.isSymbolicLink()) {
      if (skippedLinks.has(contract.path)) continue;
      skippedLinks.add(contract.path);
    }
    candidates.push({ path: contract.path, fsPath, type: typeOf(st), size: st.size });
  }
  candidates.sort(byPath);
  const groups = new Map<string, number>();
  for (const c of candidates) groups.set(caseKey(c.path), (groups.get(caseKey(c.path)) ?? 0) + 1);
  const files: EnumeratedFile[] = [];
  let limitExceeded = false;
  for (const c of candidates) {
    if ((groups.get(caseKey(c.path)) ?? 0) > 1) skipped.push({ path: c.path, type: c.type, reason: 'case-collision' });
    else if (c.type === 'symlink') skipped.push({ path: c.path, type: c.type, reason: 'symlink' });
    else if (c.type !== 'file') skipped.push({ path: c.path, type: c.type, reason: 'special' });
    else if (files.length >= maxFiles) {
      limitExceeded = true;
      problems.push({ code: 'file-limit', path: c.path, message: `more than ${maxFiles} files; the rest is not analysed` });
      break;
    } else files.push({ path: c.path, fsPath: c.fsPath, size: c.size });
  }
  return { files, skipped: skipped.sort(byPath), problems: sortProblems(problems), limitExceeded, maxFiles };
}

function sortProblems(list: EnumerationProblem[]): EnumerationProblem[] {
  return list.sort((a, b) => compareStrings(a.path, b.path) || compareStrings(a.code, b.code) || compareStrings(a.message, b.message));
}

const CHUNK = 1024 * 1024;

/** Hashes one file in chunks and classifies it. Returns null when it cannot be read. */
function hashFile(fsPath: string, maxFileBytes: number): { sha256: string; size: number; kind: FileKind; changed: boolean } | null {
  let fd: number;
  let before: Stats;
  try {
    before = lstatSync(fsPath);
    if (!before.isFile()) return null;
    // O_NOFOLLOW: a file swapped for a link after the lstat is not opened (POSIX; Windows has no such flag)
    fd = openSync(fsPath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  } catch {
    return null;
  }
  try {
    const opened = fstatSync(fd);
    if (!opened.isFile() || opened.ino !== before.ino || opened.dev !== before.dev) {
      closeSync(fd);
      return null;
    }
  } catch {
    closeSync(fd);
    return null;
  }
  const hash = createHash('sha256');
  const buf = Buffer.allocUnsafe(CHUNK);
  let size = 0;
  let sawNul = false;
  try {
    for (;;) {
      const n = readSync(fd, buf, 0, CHUNK, null);
      if (n === 0) break;
      if (size < BINARY_SNIFF_BYTES && buf.subarray(0, Math.min(n, BINARY_SNIFF_BYTES - size)).includes(0)) sawNul = true;
      hash.update(buf.subarray(0, n));
      size += n;
    }
  } finally {
    closeSync(fd);
  }
  let changed: boolean;
  try {
    const after = lstatSync(fsPath);
    changed = after.size !== size || after.mtimeMs !== before.mtimeMs || after.ino !== before.ino || before.size !== size;
  } catch {
    changed = true;
  }
  const kind: FileKind = size > maxFileBytes ? 'huge' : sawNul ? 'binary' : 'text';
  return { sha256: hash.digest('hex'), size, kind, changed };
}

/** The entries the revision is computed from. Only paths, content hashes, skip reasons and limits enter it. */
export interface RevisionInput {
  files: readonly { path: string; sha256: string }[];
  skipped?: readonly { path: string; reason: SkipReason }[];
  problems?: readonly { path: string; code: ProblemCode }[];
  /** Set when the set was truncated at `maxFiles` (the limit is hashed so a different limit is a different set). */
  fileLimit?: number | null;
}

/**
 * The revision of a set of entries. Independent of the order of the arrays (they are sorted by UTF-16 code units,
 * not by locale). Hashed bytes, one line per entry (paths cannot contain line breaks, graph-contract `pathProblem`):
 *   katastudio-revision-v1\n
 *   f <sha256 hex> <path>\n      for each file, by path
 *   s <reason> <path>\n          for each skipped entry, by path
 *   p <code> <path>\n            for each problem, by path then code
 *   limit <maxFiles>\n           only when the file limit was hit
 */
export function revisionFromEntries(input: RevisionInput): string {
  const lines: string[] = [REVISION_FORMAT];
  const files = [...input.files].sort(byPath);
  for (let i = 1; i < files.length; i++)
    if (files[i]?.path === files[i - 1]?.path) throw new Error(`duplicate path in revision input: ${files[i]?.path}`);
  for (const f of files) {
    if (!/^[0-9a-f]{64}$/.test(f.sha256)) throw new Error(`invalid sha256 for ${f.path}`);
    lines.push(`f ${f.sha256} ${f.path}`);
  }
  for (const s of [...(input.skipped ?? [])].sort((a, b) => byPath(a, b) || compareStrings(a.reason, b.reason))) lines.push(`s ${s.reason} ${s.path}`);
  for (const p of [...(input.problems ?? [])].sort((a, b) => byPath(a, b) || compareStrings(a.code, b.code))) lines.push(`p ${p.code} ${p.path}`);
  if (input.fileLimit != null) lines.push(`limit ${input.fileLimit}`);
  return `sha256:${createHash('sha256').update(`${lines.join('\n')}\n`, 'utf8').digest('hex')}`;
}

/** Hashes every file of a set and returns the revision with the per-file kinds. */
export function hashFileSet(set: FileSet, options: HashOptions = {}): RevisionResult {
  const maxFileBytes = options.maxFileBytes ?? DEFAULT_LIMITS.maxFileBytes;
  const files: HashedFile[] = [];
  const problems = [...set.problems];
  let stable = true;
  for (const f of set.files) {
    const h = hashFile(f.fsPath, maxFileBytes);
    if (!h) {
      problems.push({ code: 'unreadable', path: f.path, message: 'cannot read file' });
      continue;
    }
    if (h.changed) {
      stable = false;
      problems.push({ code: 'changed-during-read', path: f.path, message: 'file changed while it was hashed; compute the revision again' });
    }
    files.push({ path: f.path, size: h.size, kind: h.kind, sha256: h.sha256 });
  }
  const sortedProblems = sortProblems(problems);
  const revision = revisionFromEntries({ files, skipped: set.skipped, problems: sortedProblems, fileLimit: set.limitExceeded ? set.maxFiles : null });
  return { revision, files, skipped: set.skipped, problems: sortedProblems, limitExceeded: set.limitExceeded, partial: set.limitExceeded || sortedProblems.length > 0, stable };
}

/** Enumerates `root` and hashes it: the revision of the working tree (uncommitted changes included). */
export function computeRevision(root: string, options: EnumerateOptions & HashOptions = {}): RevisionResult {
  return hashFileSet(enumerateFiles(root, options), options);
}

/** The revision of an explicit file list (for example a tsconfig Program's source files). */
export function revisionOfFiles(root: string, paths: readonly string[], options: { maxFiles?: number } & HashOptions = {}): RevisionResult {
  return hashFileSet(fileSetFromPaths(root, paths, options), options);
}

/** Line count as graph-contract `files[].lineCount` defines it: LF, CRLF and CR end lines; a final newline adds none. */
export function countLines(text: string): number {
  if (text.length === 0) return 0;
  const breaks = text.match(/\r\n|\r|\n/g)?.length ?? 0;
  return /(?:\r\n|\r|\n)$/.test(text) ? breaks : breaks + 1;
}
