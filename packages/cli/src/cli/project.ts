// The project a kata command works on, read-only (E32-05). Nothing here writes to the project, starts a server or
// talks to the network or to the Studio management API (§22.2).
//
// Project root: the nearest directory, from the working directory upward, that holds the module lock
// (`.studio/modules.lock.json`, any file type, so that a broken lock is reported instead of skipped) or a
// `package.json` declaring `@katastudio/cli` as a dependency (the starter registers the CLI there, E34-00). The walk
// stops at the first directory that contains `.git`, so a project is never found above its repository. `kata init`
// (E32-06) may add a marker of its own; it then extends PROJECT_MARKERS rather than changing this rule.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { LOCK_PATH, ModuleLockSchema, type ModuleLock } from '../contracts/lock.ts';
import type { Diagnostic } from '../contracts/output.ts';
import { validate } from '../contracts/issues.ts';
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
  const parsed = validate(ModuleLockSchema, json);
  if (parsed.ok) return { kind: 'present', lock: parsed.value };
  const issues = parsed.issues.slice(0, MAX_LOCK_ISSUES);
  const more = parsed.issues.length - issues.length;
  return {
    kind: 'invalid',
    diagnostics: [
      ...issues.map((i): Diagnostic => ({
        ruleId: 'lock/invalid',
        severity: 'error',
        sourcePath: LOCK_PATH,
        message: `${LOCK_PATH} does not match the lock schema at ${i.path || '(root)'}: ${i.message}`,
      })),
      ...(more > 0 ? [{ ruleId: 'lock/invalid', severity: 'error', sourcePath: LOCK_PATH, message: `${more} more schema problems not shown` } satisfies Diagnostic] : []),
    ],
  };
}

export interface Revision {
  base: string | null;
  dirty: boolean | null;
}

/**
 * HEAD and whether the work tree has uncommitted changes, read with Git without taking optional locks and with the
 * filesystem monitor disabled (a repository's fsmonitor setting would otherwise run a configured program). Unknown
 * (null) outside Git, before the first commit, or when Git is not installed.
 */
export function readRevision(root: string | null): Revision {
  if (root === null) return { base: null, dirty: null };
  const git = (args: string[]) =>
    spawnSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', ...args], {
      cwd: root,
      encoding: 'utf8',
      timeout: 10_000,
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
    });
  const head = git(['rev-parse', '--verify', '--quiet', 'HEAD']);
  const base = head.status === 0 && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(head.stdout.trim()) ? head.stdout.trim() : null;
  if (base === null) return { base: null, dirty: null };
  const status = git(['status', '--porcelain=v1', '-z']);
  return { base, dirty: status.status === 0 ? status.stdout.length > 0 : null };
}
