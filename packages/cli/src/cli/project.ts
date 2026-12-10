// The project a kata command works on, read-only (E32-05). Nothing here writes to the project, starts a server or
// talks to the network or to the Studio management API (§22.2).
//
// Project root: the nearest directory, from the working directory upward, that holds the module lock
// (`.studio/modules.lock.json`, any file type, so that a broken lock is reported instead of skipped) or a
// `package.json` declaring `@katastudio/cli` as a dependency (the starter registers the CLI there, E34-00). The walk
// stops at the first directory that contains `.git`, so a project is never found above its repository. `kata init`
// (E32-06) writes the module lock (coreVersion, no modules), so a new project is found by the first marker.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { LOCK_PATH, ModuleLockSchema, type ModuleLock } from '../contracts/lock.ts';
import type { Diagnostic } from '../contracts/output.ts';
import type { z } from 'zod';
import { locate, lstatOrNull, readLocated } from './fs-safe.ts';

export const CLI_PACKAGE_NAME = '@katastudio/cli';
export const PROJECT_MARKERS = [LOCK_PATH, `package.json declaring ${CLI_PACKAGE_NAME}`] as const;
const MAX_PACKAGE_JSON_BYTES = 1024 * 1024;
const MAX_LOCK_BYTES = 8 * 1024 * 1024;
const MAX_LOCK_ISSUES = 20;

function declaresCli(dir: string): boolean {
  const entry = locate(dir, 'package.json');
  if (entry.kind !== 'file') return false;
  const bytes = readLocated(entry, MAX_PACKAGE_JSON_BYTES);
  if (bytes === 'too-large') return false;
  try {
    const pkg = JSON.parse(bytes.toString('utf8')) as Record<string, unknown>;
    return ['dependencies', 'devDependencies'].some((k) => {
      const deps = pkg[k];
      return deps !== null && typeof deps === 'object' && Object.hasOwn(deps, CLI_PACKAGE_NAME);
    });
  } catch {
    return false;
  }
}

/** Absolute path of the project root, or null when the working directory is not inside a kata project. */
export function findProjectRoot(cwd: string): string | null {
  let dir = cwd;
  for (;;) {
    if (lstatOrNull(join(dir, ...LOCK_PATH.split('/'))) !== null || declaresCli(dir)) return dir;
    if (lstatOrNull(join(dir, '.git')) !== null) return null;
    const parent = dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export type LockRead =
  | { kind: 'absent' }
  | { kind: 'present'; lock: ModuleLock }
  | { kind: 'invalid'; diagnostics: Diagnostic[] };

/**
 * Reads `.studio/modules.lock.json` without following symlinks. A lock that exists but cannot be trusted (not a
 * regular file, too large, not JSON, not the ADR-023 schema) is `invalid`: the CLI does not guess what was
 * installed. Diagnostics carry the JSON path and the schema's message only, never a value from the file (ADR-025).
 */
export function readLock(root: string): LockRead {
  const entry = locate(root, LOCK_PATH);
  if (entry.kind === 'missing') return { kind: 'absent' };
  const invalid = (ruleId: string, message: string): LockRead => ({
    kind: 'invalid',
    diagnostics: [{ ruleId, severity: 'error', sourcePath: LOCK_PATH, message }],
  });
  if (entry.kind !== 'file') return invalid('lock/not-a-regular-file', `${LOCK_PATH} or one of its directories is not a regular file or directory (symlinks are not followed)`);
  const bytes = readLocated(entry, MAX_LOCK_BYTES);
  if (bytes === 'too-large') return invalid('lock/too-large', `${LOCK_PATH} is larger than ${MAX_LOCK_BYTES} bytes`);
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return invalid('lock/unreadable', `${LOCK_PATH} is not valid UTF-8 JSON`);
  }
  const parsed = ModuleLockSchema.safeParse(json);
  if (parsed.success) return { kind: 'present', lock: parsed.data };
  const all = parsed.error.issues;
  const issues = all.slice(0, MAX_LOCK_ISSUES);
  const more = all.length - issues.length;
  const fromFile = stringsIn(json);
  return {
    kind: 'invalid',
    diagnostics: [
      ...issues.map((i): Diagnostic => ({
        ruleId: 'lock/invalid',
        severity: 'error',
        sourcePath: LOCK_PATH,
        message: `${LOCK_PATH} does not match the lock schema at ${safeIssuePath(i.path)}: ${safeIssueMessage(i, fromFile)}`,
      })),
      ...(more > 0 ? [{ ruleId: 'lock/invalid', severity: 'error', sourcePath: LOCK_PATH, message: `${more} more schema problems not shown` } satisfies Diagnostic] : []),
    ],
  };
}

// --- value-free lock diagnostics (ADR-025) ---
// A Zod issue can carry text from the file in two places: the path (a record key such as an `inputs` or
// `dependencies.npm` key, or a key the schema does not know) and the message (`Unrecognized key: "<key>"`). Zod's own
// messages never echo a rejected value, but they do echo rejected keys. So the path keeps array indexes and the
// schema's own field names only (any other segment becomes `<key>`), the key-related codes get a fixed message, and
// as a last guard a message that contains any key or string value (of GUARD_MIN_LENGTH or more characters; shorter
// ones would match ordinary words of the schema's messages) from the file is replaced by its code.

type Def = { type?: string; shape?: Record<string, unknown>; element?: unknown; valueType?: unknown; options?: unknown[]; innerType?: unknown; in?: unknown; out?: unknown };

function collectFieldNames(schema: unknown, out: Set<string>, seen: Set<unknown>): Set<string> {
  if (schema === null || typeof schema !== 'object' || seen.has(schema)) return out;
  seen.add(schema);
  const def = (schema as { _zod?: { def?: Def } })._zod?.def;
  if (def === undefined) return out;
  for (const [k, v] of Object.entries(def.shape ?? {})) {
    out.add(k);
    collectFieldNames(v, out, seen);
  }
  for (const child of [def.element, def.valueType, def.innerType, def.in, def.out, ...(def.options ?? [])]) collectFieldNames(child, out, seen);
  return out;
}

const GUARD_MIN_LENGTH = 8;
const LOCK_FIELD_NAMES: ReadonlySet<string> = collectFieldNames(ModuleLockSchema, new Set(), new Set());

/** JSON path with indexes and schema field names only; a key taken from the file is shown as `<key>`. */
export function safeIssuePath(path: readonly PropertyKey[]): string {
  if (path.length === 0) return '(root)';
  return path.map((seg) => (typeof seg === 'number' ? String(seg) : typeof seg === 'string' && LOCK_FIELD_NAMES.has(seg) ? seg : '<key>')).join('.');
}

const KEY_ISSUE_MESSAGES: Readonly<Record<string, string>> = {
  unrecognized_keys: 'unrecognized key (key not shown)',
  invalid_key: 'invalid key in record (key not shown)',
};

/** Schema message without any key or value from the file. */
export function safeIssueMessage(issue: z.core.$ZodIssue, fromFile: ReadonlySet<string>): string {
  const fixed = KEY_ISSUE_MESSAGES[issue.code];
  if (fixed !== undefined) return fixed;
  for (const s of fromFile) if (issue.message.includes(s)) return `schema check failed (${issue.code})`;
  return issue.message;
}

/** Every object key and string value in the parsed file long enough to be meaningful, except the schema's own field names (they are not data). */
function stringsIn(json: unknown): Set<string> {
  const out = new Set<string>();
  const stack: unknown[] = [json];
  while (stack.length > 0) {
    const v = stack.pop();
    if (typeof v === 'string') {
      if (v.length >= GUARD_MIN_LENGTH) out.add(v);
    } else if (Array.isArray(v)) stack.push(...(v as unknown[]));
    else if (v !== null && typeof v === 'object') {
      for (const [k, child] of Object.entries(v)) {
        if (k.length >= GUARD_MIN_LENGTH && !LOCK_FIELD_NAMES.has(k)) out.add(k);
        stack.push(child);
      }
    }
  }
  return out;
}

export interface Revision {
  base: string | null;
  dirty: boolean | null;
}

/**
 * Config that makes `git status` neutral: every content filter Git knows of (from any config scope, the
 * repository's own `.git/config` included) gets an empty clean, smudge and process command and is not required, so no
 * filter program runs. A project received with its `.git` (an archive, a shared folder, a copied workspace) brings
 * its own config, and `kata list` / `kata search` are read-only commands that must not run a program from it. Passed
 * through GIT_CONFIG_COUNT/KEY/VALUE (command-line scope, which wins over every file scope) rather than `-c`, so a
 * filter name containing `=` cannot change what is set. null when the config cannot be read (then status is not run).
 */
function neutralFilterConfig(git: (args: string[]) => { status: number | null; stdout: string }): Array<[string, string]> | null {
  // GIT_CONFIG_COUNT is read from Git 2.31 on; an older Git would ignore it and run the filters.
  const version = /^git version (\d+)\.(\d+)/.exec(git(['--version']).stdout);
  if (version === null || Number(version[1]) * 1000 + Number(version[2]) < 2031) return null;
  const r = git(['config', '-z', '--name-only', '--get-regexp', '^filter\\.']);
  // Exit 1 means "no such key"; anything else is an error.
  if (r.status === 1) return [];
  if (r.status !== 0) return null;
  const names = new Set<string>();
  for (const key of r.stdout.split('\0')) {
    if (key === '') continue;
    const last = key.lastIndexOf('.');
    // `filter.<name>.<var>`; a key without a subsection (`filter.<var>`) defines no filter.
    if (last <= 'filter.'.length) continue;
    names.add(key.slice('filter.'.length, last));
  }
  return [...names].flatMap((n): Array<[string, string]> => [
    [`filter.${n}.clean`, ''],
    [`filter.${n}.smudge`, ''],
    [`filter.${n}.process`, ''],
    [`filter.${n}.required`, 'false'],
  ]);
}

/**
 * HEAD and whether the work tree has uncommitted changes, read with Git without running any program the project's
 * Git config names: optional locks are not taken (so the index is not rewritten and no index hook runs), the
 * filesystem monitor is off, every content filter is neutralised (neutralFilterConfig), submodules are not entered
 * (their own config is not read; changes inside a submodule are not reported) and lazy fetches of a partial clone are
 * refused. Unknown (null) outside Git, before the first commit, when Git is not installed, or when its config cannot be
 * read. With the filters off, a file whose filter would normalise it may be reported as changed (dirty errs towards
 * true).
 */
export function readRevision(root: string | null): Revision {
  if (root === null) return { base: null, dirty: null };
  const git = (args: string[], config: Array<[string, string]> = []) =>
    spawnSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', ...args], {
      cwd: root,
      encoding: 'utf8',
      timeout: 10_000,
      stdio: ['ignore', 'pipe', 'ignore'],
      env: {
        // GIT_CONFIG_PARAMETERS (inherited `-c` settings) is dropped so that only the settings below are in the
        // command-line scope next to the neutralised filters.
        ...Object.fromEntries(Object.entries(process.env).filter(([k]) => k !== 'GIT_CONFIG_PARAMETERS')),
        GIT_OPTIONAL_LOCKS: '0',
        GIT_TERMINAL_PROMPT: '0',
        GIT_NO_LAZY_FETCH: '1',
        GIT_CONFIG_COUNT: String(config.length),
        ...Object.fromEntries(config.flatMap(([k, v], i) => [[`GIT_CONFIG_KEY_${i}`, k], [`GIT_CONFIG_VALUE_${i}`, v]])),
      },
    });
  const head = git(['rev-parse', '--verify', '--quiet', 'HEAD']);
  const base = head.status === 0 && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(head.stdout.trim()) ? head.stdout.trim() : null;
  if (base === null) return { base: null, dirty: null };
  const neutral = neutralFilterConfig((args) => git(args));
  if (neutral === null) return { base, dirty: null };
  const status = git(['status', '--porcelain=v1', '-z', '--ignore-submodules=all'], neutral);
  return { base, dirty: status.status === 0 ? status.stdout.length > 0 : null };
}
