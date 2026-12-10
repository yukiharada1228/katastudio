// The Python parser port: CPython's own `ast`, run on a pinned interpreter as a separate process (E16-02 decision,
// recorded in ADR-009 / ADR-052). The TypeScript side never parses Python itself, so there is one grammar: the one of
// the CPython version the analyzer pins (PYTHON_PARSER_VERSION).
//
// - The interpreter is found with `uv python find` (offline, no project, no config, no downloads) or given by the
//   caller. uv is only used to locate an already installed interpreter: it never syncs, installs or reads the
//   analyzed project's configuration.
// - The helper (python/extract_imports.py, part of this package) runs as `python -I -S -B -X utf8`: isolated mode (no
//   PYTHON* variables, no user site, the script's and the current directory are not on sys.path), no site module, no
//   bytecode written, an empty environment and a temporary working directory. It only calls `ast.parse` on bytes
//   the analyzer passes on stdin, so the analyzed code is never imported or executed and the helper reads no file.
// - The result is deterministic for a CPython major.minor: the analyzer refuses an interpreter of another version
//   instead of silently parsing with another grammar.
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import type { SourceRange } from './types.ts';

/** CPython major.minor whose grammar the analyzer uses (the starter-python template pins 3.14, ADR-009). */
export const PYTHON_PARSER_VERSION = '3.14';

export const HELPER_PATH = fileURLToPath(new URL('../python/extract_imports.py', import.meta.url));

const TIMEOUT_MS = 60_000;
const MAX_OUTPUT_BYTES = 256 * 1024 * 1024;

export interface HelperImport {
  kind: 'import' | 'from';
  module: string | null;
  level: number;
  names: string[];
  typeOnly: boolean;
  range: SourceRange;
}

export interface HelperDynamic {
  callee: string;
  literal: string | null;
  typeOnly: boolean;
  range: SourceRange;
}

export type HelperFile =
  | { path: string; ok: true; imports: HelperImport[]; dynamic: HelperDynamic[] }
  | { path: string; ok: false; error: { kind: string; line: number } };

export interface HelperResult {
  version: string;
  stdlib: Set<string>;
  files: Map<string, HelperFile>;
}

export type ParseOutcome = { ok: true; result: HelperResult } | { ok: false; message: string };

/** Environment for the subprocesses: only what is needed to find the user's home (uv's data directory) and run. */
function minimalEnv(keys: readonly string[]): Record<string, string> {
  const env: Record<string, string> = {};
  for (const k of keys) {
    const v = process.env[k];
    if (v !== undefined) env[k] = v;
  }
  return env;
}

const UV_ENV_KEYS = ['PATH', 'HOME', 'USERPROFILE', 'LOCALAPPDATA', 'APPDATA', 'SystemRoot', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'UV_PYTHON_INSTALL_DIR'];
const PYTHON_ENV_KEYS = ['SystemRoot'];

const found = new Map<string, string | null>();

/** The path of an installed CPython `version` found by uv without network access, or null. Cached per process. */
export function findInterpreter(version: string = PYTHON_PARSER_VERSION): string | null {
  if (found.has(version)) return found.get(version) ?? null;
  const r = spawnSync('uv', ['python', 'find', '--no-project', '--no-config', '--offline', '--no-python-downloads', version], {
    cwd: tmpdir(),
    env: minimalEnv(UV_ENV_KEYS),
    encoding: 'utf8',
    timeout: TIMEOUT_MS,
    windowsHide: true,
  });
  const path = r.status === 0 ? r.stdout.trim().split(/\r?\n/)[0] ?? '' : '';
  const result = path.length > 0 ? path : null;
  found.set(version, result);
  return result;
}

const isRange = (r: unknown): r is SourceRange =>
  typeof r === 'object' && r !== null && ['startLine', 'startColumn', 'endLine', 'endColumn'].every((k) => Number.isInteger((r as Record<string, unknown>)[k]));

function checkFile(f: unknown): HelperFile | null {
  if (typeof f !== 'object' || f === null) return null;
  const o = f as Record<string, unknown>;
  if (typeof o.path !== 'string') return null;
  if (o.ok === false) {
    const e = o.error as Record<string, unknown> | undefined;
    if (!e || typeof e.kind !== 'string' || !Number.isInteger(e.line)) return null;
    return { path: o.path, ok: false, error: { kind: e.kind, line: e.line as number } };
  }
  if (o.ok !== true || !Array.isArray(o.imports) || !Array.isArray(o.dynamic)) return null;
  for (const i of o.imports as Record<string, unknown>[])
    if (!(i.kind === 'import' || i.kind === 'from') || !(i.module === null || typeof i.module === 'string') || !Number.isInteger(i.level) || !Array.isArray(i.names) || !isRange(i.range)) return null;
  for (const d of o.dynamic as Record<string, unknown>[]) if (typeof d.callee !== 'string' || !(d.literal === null || typeof d.literal === 'string') || !isRange(d.range)) return null;
  return o as unknown as HelperFile;
}

/**
 * Parses the given files (project path -> bytes) with CPython's `ast` on `interpreter`. Fails (no partial result)
 * when the interpreter cannot run the helper or is not CPython PYTHON_PARSER_VERSION.
 */
export function parsePythonFiles(interpreter: string, files: readonly { path: string; data: Buffer }[]): ParseOutcome {
  const input = JSON.stringify({ files: files.map((f) => ({ path: f.path, data: f.data.toString('base64') })) });
  const r = spawnSync(interpreter, ['-I', '-S', '-B', '-X', 'utf8', HELPER_PATH], {
    cwd: tmpdir(),
    env: minimalEnv(PYTHON_ENV_KEYS),
    input,
    encoding: 'utf8',
    timeout: TIMEOUT_MS,
    maxBuffer: MAX_OUTPUT_BYTES,
    windowsHide: true,
  });
  if (r.error) return { ok: false, message: `the Python interpreter could not be run (${r.error.name})` };
  if (r.status !== 0) return { ok: false, message: `the Python parser helper exited with status ${String(r.status ?? r.signal)}` };
  let out: unknown;
  try {
    out = JSON.parse(r.stdout);
  } catch {
    return { ok: false, message: 'the Python parser helper did not return JSON' };
  }
  const o = out as Record<string, unknown>;
  const v = o.version;
  if (!Array.isArray(v) || v.length < 2 || !v.every(Number.isInteger) || !Array.isArray(o.stdlib) || !Array.isArray(o.files))
    return { ok: false, message: 'the Python parser helper returned an unexpected shape' };
  const version = `${String(v[0])}.${String(v[1])}`;
  if (version !== PYTHON_PARSER_VERSION)
    return { ok: false, message: `the interpreter is CPython ${version}; the analyzer parses with CPython ${PYTHON_PARSER_VERSION} only` };
  const parsed = new Map<string, HelperFile>();
  for (const f of o.files) {
    const c = checkFile(f);
    if (!c) return { ok: false, message: 'the Python parser helper returned an unexpected file entry' };
    parsed.set(c.path, c);
  }
  for (const f of files) if (!parsed.has(f.path)) return { ok: false, message: 'the Python parser helper skipped a file' };
  return { ok: true, result: { version, stdlib: new Set((o.stdlib as unknown[]).filter((s): s is string => typeof s === 'string')), files: parsed } };
}
