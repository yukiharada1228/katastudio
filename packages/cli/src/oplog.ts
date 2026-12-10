// The kata operation log (E37-06, ADR-030): evidence that a kata command really ran, without recording the PTY.
// Every invocation of a contract command inside a project appends one JSON line to `.studio/logs/operations.jsonl`
// with the operationId, the command, the redacted arguments, the status and exit code, dryRun, planDigest, the time,
// the duration and who invoked it (a Claude Code Bash tool, a hook, an interactive terminal, or something else).
//
// Decisions (ADR-030, delegated; docs/planning/delegation.md):
// - Local only. Nothing is sent anywhere; there is no network code here. Outside a project there is no log.
// - Arguments are kept by an allowlist, not by guessing what a secret looks like: option names the command declares,
//   command names and module names of the design's catalog are kept verbatim; a hex digest (Git commit, SHA-256) is
//   kept only as the value of an option the command declares with `valueKind: 'digest'` (none does yet), because a
//   40/64-character hex string may equally be a credential (classic GitHub tokens, API keys, HMAC secrets). Every
//   other value (queries, paths, hex strings elsewhere, unknown options and the value that follows them) becomes
//   `[redacted]`. A last guard
//   (scrubSecrets) still removes secret-looking content from what is kept. Environment variables are never recorded;
//   only the invoker markers below are read by name. Variables whose names start with ANTHROPIC_ or CLAUDE_ are
//   never read for their value (kata does not read Claude Code's credentials, ADR-050), except the session ID.
// - JSON Lines, one record per line, appended with one write() on a descriptor opened with O_APPEND, so concurrent
//   kata processes do not interleave lines. A line is at most OPLOG_MAX_LINE_BYTES.
// - Size limit and rotation: before appending, if the current file plus the line would exceed the limit, the file is
//   renamed to operations.1.jsonl (replacing the previous generation). With one writer the current file therefore
//   never exceeds the limit and the log never exceeds twice the limit. Concurrent writers may each pass the check
//   before either writes, so the file can exceed the limit by the lines in flight (each at most one line), and two
//   concurrent rotations can drop one generation; lines are never corrupted.
// - Permissions (threat model T-31): `.studio/logs/` is created 0700 and the files 0600; an existing log file with
//   wider permissions is narrowed to 0600. Symlinks are never followed (`.studio`, `.studio/logs` and the files are
//   lstat-ed, the file is opened with O_NOFOLLOW). `.studio/logs/.gitignore` (`*`) keeps the log out of Git.
// - A failure to write the log never changes the command's result; the frame prints a warning to stderr.
// - The record is evidence for evaluation (ADR-030), not a security control: anything that runs as the user can edit
//   the log or set the invoker markers.
import { closeSync, constants, fchmodSync, fstatSync, lstatSync, mkdirSync, openSync, readSync, renameSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { COMMAND_STATUSES, EXIT_CODE_VALUES } from './contracts/exit-codes.ts';
import { COMMANDS } from './contracts/output.ts';
import { MODULE_CATALOG } from './registry/catalog.ts';

export const OPLOG_DIR = '.studio/logs';
export const OPLOG_FILE = 'operations.jsonl';
export const OPLOG_ROTATED_FILE = 'operations.1.jsonl';
/** Size limit of the current file (bytes). The rotated generation is at most the same size. */
export const OPLOG_MAX_BYTES = 1024 * 1024;
export const OPLOG_MAX_LINE_BYTES = 4096;
export const OPLOG_RECORD_VERSION = 1;
const MAX_ARGS = 64;
const MAX_ARG_LENGTH = 200;
export const REDACTED = '[redacted]';
export const UNKNOWN_OPTION = '[unknown-option]';

/** Environment variable a hook handler sets when it runs kata (E37-03): `KATA_INVOKER=hook`. Other values are ignored. */
export const INVOKER_ENV = 'KATA_INVOKER';
/** Set to "1" by Claude Code in the environment of the commands its Bash tool runs (observed, see ADR-030 FIND). */
export const CLAUDE_CODE_ENV = 'CLAUDECODE';
/** Claude Code's session ID in the same environment (observed, see ADR-030 FIND). An identifier, not a credential. */
export const CLAUDE_SESSION_ENV = 'CLAUDE_CODE_SESSION_ID';

export const INVOKER_KINDS = ['hook', 'claude-code', 'terminal', 'non-interactive'] as const;
export type InvokerKind = (typeof INVOKER_KINDS)[number];

const SESSION_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;

export const OperationRecordSchema = z.strictObject({
  v: z.literal(OPLOG_RECORD_VERSION),
  ts: z.iso.datetime(),
  operationId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  command: z.enum(COMMANDS),
  args: z.array(z.string().max(MAX_ARG_LENGTH + 20)).max(MAX_ARGS + 1),
  status: z.enum(COMMAND_STATUSES),
  exitCode: z.union(EXIT_CODE_VALUES.map((c) => z.literal(c)) as [z.ZodLiteral<number>, ...z.ZodLiteral<number>[]]),
  dryRun: z.boolean(),
  planDigest: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  durationMs: z.int().min(0),
  invoker: z.strictObject({
    kind: z.enum(INVOKER_KINDS),
    /** stdin is a terminal. */
    tty: z.boolean(),
    claudeSessionId: z.string().regex(SESSION_ID_PATTERN).nullable(),
  }),
});
export type OperationRecord = z.infer<typeof OperationRecordSchema>;
export type Invoker = OperationRecord['invoker'];

export type ProcessEnv = Readonly<Record<string, string | undefined>>;

/**
 * Who ran kata. A hook marker wins over Claude Code's marker (hook processes inherit Claude Code's environment), and
 * Claude Code's marker wins over the terminal (its Bash tool may give the command a terminal). `!` commands a person
 * types into Claude Code also carry Claude Code's marker; the log cannot tell those apart.
 */
export function detectInvoker(env: ProcessEnv, stdinIsTTY: boolean): Invoker {
  const session = env[CLAUDE_SESSION_ENV];
  const claudeSessionId = session !== undefined && SESSION_ID_PATTERN.test(session) ? session : null;
  const kind: InvokerKind = env[INVOKER_ENV] === 'hook' ? 'hook' : env[CLAUDE_CODE_ENV] === '1' ? 'claude-code' : stdinIsTTY ? 'terminal' : 'non-interactive';
  return { kind, tty: stdinIsTTY, claudeSessionId };
}

// --- redaction ---

export interface ArgSpec {
  /** Options the command accepts (its own and the global ones), by long name. */
  options: Readonly<Record<string, { type: 'boolean' | 'string'; short?: string; valueKind?: 'digest' }>>;
  /** Values that may be recorded verbatim (command names, module names). */
  safeValues: ReadonlySet<string>;
}

const DIGEST = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;
const SECRET_NAME = /(?:token|secret|passw(?:or)?d|pwd|api[-_]?key|access[-_]?key|private[-_]?key|credential|auth|cookie|session|bearer|signature|salt|dsn)/i;
/** Never read for their value: Claude Code's and Anthropic's variables (ADR-050). */
const UNREAD_ENV = /^(?:ANTHROPIC_|CLAUDE_)/i;
const TOKEN_PATTERNS: RegExp[] = [
  /\b[a-z][a-z0-9+.-]*:\/\/[^\s/@]+@/gi, // URL with user information
  /\bsk-(?:ant-)?[A-Za-z0-9_-]{8,}/g, // Anthropic / OpenAI style keys
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{8,}/g, // GitHub tokens
  /\bgithub_pat_[A-Za-z0-9_]{8,}/g,
  /\bxox[abposr]-[A-Za-z0-9-]{8,}/g, // Slack
  /\b(?:AKIA|ASIA)[A-Z0-9]{12,}/g, // AWS access key ID
  /\bAIza[A-Za-z0-9_-]{20,}/g, // Google API key
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, // JWT
  /\bBearer\s+\S+/gi,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
];

/**
 * The last guard over text that is about to be recorded: removes values of secret-looking environment variables
 * (8 characters or longer) and secret-looking patterns. Returns REDACTED when anything was found, so that no part of
 * a partly matched secret survives.
 */
export function scrubSecrets(text: string, env: ProcessEnv): string {
  for (const [name, value] of Object.entries(env)) {
    if (UNREAD_ENV.test(name) || !SECRET_NAME.test(name) || value === undefined || value.length < 8) continue;
    if (text.includes(value)) return REDACTED;
  }
  for (const p of TOKEN_PATTERNS) {
    p.lastIndex = 0;
    if (p.test(text)) return REDACTED;
  }
  return text;
}

/** `digestAllowed`: the token is the value of an option declared with `valueKind: 'digest'`. */
function keepValue(token: string, spec: ArgSpec, env: ProcessEnv, digestAllowed: boolean): string {
  if (token.length > MAX_ARG_LENGTH) return REDACTED;
  if (!spec.safeValues.has(token) && !(digestAllowed && DIGEST.test(token))) return REDACTED;
  return scrubSecrets(token, env);
}

/**
 * The arguments as they may be recorded. Known option names are kept (never their value unless the value is safe, or
 * a hex digest of an option declared with `valueKind: 'digest'`); unknown options become UNKNOWN_OPTION and the next
 * token, when it does not start with `-`, is taken as their value and always becomes REDACTED (whether the unknown
 * option takes a value cannot be known); every other value that is not a command name or a safe value becomes
 * REDACTED. Works on the raw argv, so a command line that failed to parse is recorded the same way.
 */
export function redactArgs(argv: readonly string[], spec: ArgSpec, env: ProcessEnv): string[] {
  const shorts = new Map(Object.entries(spec.options).flatMap(([name, o]) => (o.short ? [[o.short, name] as const] : [])));
  const out: string[] = [];
  // What the next token is: an option's value (digest allowed or not), the value of an unknown option, or free.
  let next: 'free' | 'value' | 'digest-value' | 'unknown-value' = 'free';
  let onlyValues = false;
  for (const token of argv) {
    if (out.length >= MAX_ARGS) {
      out.push(`[+${argv.length - MAX_ARGS} more]`);
      break;
    }
    const expected = next;
    next = 'free';
    if (expected === 'unknown-value' && !onlyValues && (token === '-' || !token.startsWith('-'))) {
      out.push(REDACTED);
      continue;
    }
    if (onlyValues || token === '-' || !token.startsWith('-') || expected === 'value' || expected === 'digest-value') {
      out.push(keepValue(token, spec, env, expected === 'digest-value'));
      continue;
    }
    if (token === '--') {
      onlyValues = true;
      out.push(token);
      continue;
    }
    const eq = token.indexOf('=');
    const rawName = eq === -1 ? token : token.slice(0, eq);
    const name = rawName.startsWith('--') ? rawName.slice(2) : rawName.length === 2 ? (shorts.get(rawName.slice(1)) ?? null) : null;
    const option = name !== null && Object.hasOwn(spec.options, name) ? spec.options[name] : undefined;
    if (option === undefined) {
      out.push(UNKNOWN_OPTION);
      // The value of an unknown option is always redacted: `=value`, or the next token unless it is an option.
      if (eq !== -1) out.push(REDACTED);
      else next = 'unknown-value';
      continue;
    }
    const digestAllowed = option.valueKind === 'digest';
    if (eq === -1) {
      out.push(rawName);
      if (option.type === 'string') next = digestAllowed ? 'digest-value' : 'value';
    } else out.push(`${rawName}=${keepValue(token.slice(eq + 1), spec, env, digestAllowed)}`);
  }
  return out;
}

/** Command names and the module names of the design's catalog: the values a log may show verbatim. */
export function defaultSafeValues(extra: Iterable<string> = []): Set<string> {
  return new Set<string>([...COMMANDS, 'help', ...MODULE_CATALOG.map((m) => m.name), ...extra]);
}

// --- writing ---

export type AppendResult = { ok: true; rotated: boolean } | { ok: false; reason: string };

const O_NOFOLLOW = constants.O_NOFOLLOW ?? 0;

/** Ensures `dir` is a real directory (not a symlink) and creates it 0700 if missing. Returns false if unsafe. */
function ensureDirectory(dir: string): 'created' | 'exists' | 'unsafe' {
  let st;
  try {
    st = lstatSync(dir);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
    try {
      mkdirSync(dir, { mode: 0o700 });
      return 'created';
    } catch (e2) {
      // Another kata process created it in between: check what is there now.
      if ((e2 as NodeJS.ErrnoException).code !== 'EEXIST') throw e2;
      st = lstatSync(dir);
    }
  }
  return st.isDirectory() && !st.isSymbolicLink() ? 'exists' : 'unsafe';
}

function lstatFile(p: string): { size: number } | null | 'unsafe' {
  try {
    const st = lstatSync(p);
    return st.isFile() ? { size: st.size } : 'unsafe';
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}

/** One JSON line for the record, shrunk to OPLOG_MAX_LINE_BYTES by dropping the arguments if needed. */
export function serializeRecord(record: OperationRecord): string {
  const line = `${JSON.stringify(record)}\n`;
  if (Buffer.byteLength(line) <= OPLOG_MAX_LINE_BYTES) return line;
  return `${JSON.stringify({ ...record, args: ['[truncated]'] })}\n`;
}

/**
 * Appends one record to the project's operation log. Never throws: every failure is reported as `{ ok: false }` with
 * a short reason (an errno code or a fixed word, never a path or a value), so that the caller can warn and go on.
 */
export function appendOperation(projectRoot: string, record: OperationRecord, options: { maxBytes?: number } = {}): AppendResult {
  const maxBytes = options.maxBytes ?? OPLOG_MAX_BYTES;
  try {
    const checked = OperationRecordSchema.safeParse(record);
    if (!checked.success) return { ok: false, reason: 'invalid-record' };
    const studio = join(projectRoot, '.studio');
    const logs = join(projectRoot, ...OPLOG_DIR.split('/'));
    if (ensureDirectory(studio) === 'unsafe') return { ok: false, reason: 'unsafe-path' };
    const logsState = ensureDirectory(logs);
    if (logsState === 'unsafe') return { ok: false, reason: 'unsafe-path' };
    const ignore = join(logs, '.gitignore');
    const ignoreState = lstatFile(ignore);
    if (ignoreState === null) {
      try {
        writeFileSync(ignore, '# kata operation log (E37-06): local only, never committed\n*\n', { flag: 'wx', mode: 0o600 });
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      }
    }

    const line = Buffer.from(serializeRecord(checked.data));
    const file = join(logs, OPLOG_FILE);
    const current = lstatFile(file);
    if (current === 'unsafe' || lstatFile(join(logs, OPLOG_ROTATED_FILE)) === 'unsafe') return { ok: false, reason: 'unsafe-path' };
    let rotated = false;
    if (current !== null && current.size + line.length > maxBytes) {
      try {
        renameSync(file, join(logs, OPLOG_ROTATED_FILE));
        rotated = true;
      } catch (e) {
        // Another kata process rotated it first.
        if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e;
      }
    }
    const fd = openSync(file, constants.O_WRONLY | constants.O_APPEND | constants.O_CREAT | O_NOFOLLOW, 0o600);
    try {
      const st = fstatSync(fd);
      if (!st.isFile()) return { ok: false, reason: 'unsafe-path' };
      if ((st.mode & 0o077) !== 0) fchmodSync(fd, 0o600);
      const written = writeSync(fd, line);
      if (written !== line.length) return { ok: false, reason: 'short-write' };
    } finally {
      closeSync(fd);
    }
    return { ok: true, rotated };
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    return { ok: false, reason: typeof code === 'string' && /^E[A-Z]+$/.test(code) ? code : 'error' };
  }
}

// --- reading (for `kata inspect`, E32-08) ---

export interface RecentOperations {
  /** Newest first. */
  operations: OperationRecord[];
  /** Lines that were not valid records (damaged or edited by hand); they are skipped, never shown. */
  skippedLines: number;
}

function readBounded(p: string, maxBytes: number): Buffer | null {
  const st = lstatFile(p);
  if (st === null || st === 'unsafe') return null;
  const fd = openSync(p, constants.O_RDONLY | O_NOFOLLOW);
  try {
    const size = Math.min(fstatSync(fd).size, maxBytes);
    const buf = Buffer.alloc(size);
    let off = 0;
    while (off < size) {
      const n = readSync(fd, buf, off, size - off, off);
      if (n === 0) break;
      off += n;
    }
    return buf.subarray(0, off);
  } finally {
    closeSync(fd);
  }
}

/** The most recent `limit` operations of the project's log (current and rotated file). Symlinks are not followed. */
export function readRecentOperations(projectRoot: string, limit = 20): RecentOperations {
  const logs = join(projectRoot, ...OPLOG_DIR.split('/'));
  for (const dir of [join(projectRoot, '.studio'), logs]) {
    try {
      const st = lstatSync(dir);
      if (!st.isDirectory()) return { operations: [], skippedLines: 0 };
    } catch {
      return { operations: [], skippedLines: 0 };
    }
  }
  const operations: OperationRecord[] = [];
  let skippedLines = 0;
  // Read a little more than the limit allows, so that a concurrent writer's extra lines are still read whole.
  const readLimit = OPLOG_MAX_BYTES * 2;
  for (const name of [OPLOG_ROTATED_FILE, OPLOG_FILE]) {
    const bytes = readBounded(join(logs, name), readLimit);
    if (bytes === null) continue;
    for (const line of bytes.toString('utf8').split('\n')) {
      if (line === '') continue;
      try {
        const parsed = OperationRecordSchema.safeParse(JSON.parse(line));
        if (parsed.success) operations.push(parsed.data);
        else skippedLines++;
      } catch {
        skippedLines++;
      }
    }
  }
  return { operations: operations.reverse().slice(0, Math.max(0, limit)), skippedLines };
}
