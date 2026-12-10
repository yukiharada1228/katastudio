// The analysis of a project (E16-02, design §10.3): Python import edges from CPython's `ast` (python.ts) and the
// correspondence between a committed openapi.json and the TypeScript clients generated from it (contract.ts).
//
// Input: the project root (analyzer-core enumeration: symlinks are not followed, default-ignored directories such as
// .venv, __pycache__ and node_modules are skipped) and the contracts to check ({ openapi, clients }). Without
// `contracts`, every `<python project>/openapi.json` is read with no client.
//
// Python module resolution uses only what the project declares:
// - Python project roots are the directories with a pyproject.toml (the project root when there is none). A module
//   `a.b` is looked up in the root and in `<root>/src` (`a/b/__init__.py` before `a/b.py`, as CPython's finder
//   does); found in both is ambiguous.
// - A module that is not local is standard library when its top-level name is in the parser's
//   `sys.stdlib_module_names` (listed in the report, not an edge), and an external package when the root's uv.lock
//   has a distribution of that name (PEP 503 normalized). Anything else is unresolved: it is never guessed from
//   site-packages, the environment or the network.
// - `importlib.import_module`, `__import__`, `runpy` and `spec_from_file_location` calls are unknown edges
//   (dynamic-expression), even with a literal argument (design §10.3: "動的importは未解決").
// - What the enumeration could not see is never "not found": an unreadable directory, a skipped entry (symlink,
//   case collision, depth limit), a name that is not a valid path, the file limit, and a relevant file whose name
//   cannot be shown in the graph (`<`/`>`, surrounding spaces) are `enumeration-incomplete` warnings (the envelope is
//   partial), and an import that could lead there is an unknown edge (limit-exceeded) instead of an unresolved one.
import { readFileSync, realpathSync } from 'node:fs';
import { resolve } from 'node:path';
import { arrange, countLines, DEFAULT_LIMITS, enumerateFiles, revisionOfFiles, type VisitOrder } from '@katastudio/analyzer-core';
import { compareStrings, safeTextProblem, toContractPath } from '@katastudio/graph-contract';
import { readClient, readOpenApi, type ContractProblem } from './contract.ts';
import { findInterpreter, parsePythonFiles, PYTHON_PARSER_VERSION, type HelperResult } from './python.ts';
import type {
  AnalyzedFile,
  ContractReport,
  Correspondence,
  FileRole,
  HttpMethod,
  ImportTarget,
  PythonDiagnostic,
  PythonImport,
  PythonReport,
  SchemaShape,
  SourceRange,
  SourceRef,
  StdlibImport,
} from './types.ts';

export interface ContractConfig {
  /** project path of the committed openapi.json */
  openapi: string;
  /** project paths of the TypeScript clients generated from it */
  clients?: readonly string[];
}

export interface AnalyzeOptions {
  contracts?: readonly ContractConfig[];
  /**
   * The CPython interpreter to parse with (must be PYTHON_PARSER_VERSION). Default: found by `uv python find`
   * offline. null: do not run Python (Python files are reported as not analyzed).
   */
  python?: string | null;
  /** files above this size are not parsed (`huge`); default analyzer-core DEFAULT_LIMITS.maxFileBytes */
  maxFileBytes?: number;
  /** at most this many project files are enumerated (more: partial); default analyzer-core DEFAULT_LIMITS.maxFiles */
  maxFiles?: number;
  /** visit order of the files (determinism tests); the output must not depend on it */
  order?: VisitOrder;
}

export class PythonInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PythonInputError';
  }
}

const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const DOTTED = /^\.*[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/;
const show = (s: string): string => (IDENT.test(s) ? s : '(non-identifier)');
const showPath = (s: string): string => (/^\/[A-Za-z0-9_\-./{}]*$/.test(s) ? s : '(unprintable path)');
/** A project path as diagnostic text: as is when the graph can show it, else JSON-quoted with `<`/`>` escaped. */
export const showFile = (p: string): string => (safeTextProblem(p) === null ? p : JSON.stringify(p).replace(/</g, '\\u003c').replace(/>/g, '\\u003e'));
/** Names of the files whose path the graph could not show and the analyzer would read. */
const isRelevantName = (p: string): boolean => /\.py$/.test(p) || /(?:^|\/)(?:pyproject\.toml|uv\.lock|\.python-version|openapi\.json)$/.test(p);

const compareRange = (a: SourceRange, b: SourceRange): number =>
  a.startLine - b.startLine || a.startColumn - b.startColumn || a.endLine - b.endLine || a.endColumn - b.endColumn;
const NO_RANGE: SourceRange = { startLine: 0, startColumn: 0, endLine: 0, endColumn: 0 };
const diagnosticOrder = (a: PythonDiagnostic, b: PythonDiagnostic): number =>
  compareStrings(a.source?.path ?? '', b.source?.path ?? '') ||
  compareRange(a.source?.range ?? NO_RANGE, b.source?.range ?? NO_RANGE) ||
  compareStrings(a.code, b.code) ||
  compareStrings(a.message, b.message) ||
  compareStrings(a.severity, b.severity);

const dirOf = (p: string): string => (p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '');
const join = (...parts: string[]): string => parts.filter((x) => x !== '').join('/');
/** PEP 503 name normalization (also applied to import names, whose `_` corresponds to `-`). */
const normalizeDist = (s: string): string => s.toLowerCase().replace(/[-_.]+/g, '-');

/** Distribution names of a uv.lock (`[[package]]` tables, `name = "..."`). */
export function lockPackages(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/^\[\[package\]\]\r?\nname = "([^"\r\n]+)"/gm)) if (m[1]) out.push(m[1]);
  return out.sort(compareStrings);
}

const METHOD_ORDER = (a: { method: string; pattern: string }, b: { method: string; pattern: string }): number => compareStrings(a.pattern, b.pattern) || compareStrings(a.method, b.method);

export function analyzePython(root: string, options: AnalyzeOptions = {}): PythonReport {
  const realRoot = realpathSync(resolve(root));
  const maxFileBytes = options.maxFileBytes ?? DEFAULT_LIMITS.maxFileBytes;
  const order = options.order;
  const diagnostics: PythonDiagnostic[] = [];
  const diag = (d: Omit<PythonDiagnostic, 'operation'> & { operation?: PythonDiagnostic['operation'] }) => diagnostics.push({ operation: null, ...d });

  const contractPath = (raw: string, what: string): string => {
    const c = toContractPath(raw);
    if (!c.ok) throw new PythonInputError(`invalid ${what} path ${showFile(raw)}: ${c.problem.message}`);
    const unsafe = safeTextProblem(c.path);
    if (unsafe) throw new PythonInputError(`invalid ${what} path ${showFile(c.path)}: ${unsafe.message}`);
    return c.path;
  };
  const configured = options.contracts?.map((c) => ({ openapi: contractPath(c.openapi, 'openapi'), clients: [...new Set((c.clients ?? []).map((x) => contractPath(x, 'client')))].sort(compareStrings) }));

  // the file set ---------------------------------------------------------------------------------------------------
  const enumerated = enumerateFiles(realRoot, { maxFiles: options.maxFiles ?? DEFAULT_LIMITS.maxFiles });
  // the parts of the project that were not seen: imports that could lead there are unknown, never "not found"
  const blindPrefixes = new Set<string>();
  let blindEverywhere = false;
  const decode = (p: string): string => {
    if (!p.startsWith('"')) return p;
    try {
      return String(JSON.parse(p)).normalize('NFC');
    } catch {
      return p;
    }
  };
  for (const s of enumerated.skipped) {
    blindPrefixes.add(s.path);
    if (s.reason !== 'symlink' && s.reason !== 'special')
      diag({ code: 'enumeration-incomplete', severity: 'warning', message: `${showFile(s.path)} was not enumerated (${s.reason}); imports that could lead there are unknown.`, source: null });
  }
  for (const pr of enumerated.problems) {
    const p = decode(pr.path);
    if (pr.code === 'file-limit' || p === '.') blindEverywhere = true;
    else blindPrefixes.add(p);
    diag({ code: 'enumeration-incomplete', severity: 'warning', message: `${showFile(p)}: ${pr.code} (${pr.message}); imports that could lead there are unknown.`, source: null });
  }
  const visible = enumerated.files.filter((f) => {
    if (safeTextProblem(f.path) === null) return true;
    if (isRelevantName(f.path)) {
      blindPrefixes.add(f.path);
      diag({ code: 'enumeration-incomplete', severity: 'warning', message: `${showFile(f.path)} was not analyzed: its name cannot be shown in the graph (markup or surrounding spaces); imports that could lead there are unknown.`, source: null });
    }
    return false;
  });
  const enumerationIncomplete = blindEverywhere || diagnostics.some((d) => d.code === 'enumeration-incomplete');
  /** whether a module at `p` (`p.py`, `p/__init__.py`, anything below `p`) could be in a part that was not seen */
  const blindAt = (p: string, everywhere = true): boolean =>
    (everywhere && blindEverywhere) || [...blindPrefixes].some((b) => b === p || b === `${p}.py` || b.startsWith(`${p}/`) || p.startsWith(`${b}/`) || (p === '' && b !== ''));
  const fsPathOf = new Map(visible.map((f) => [f.path, f.fsPath]));
  const all = [...fsPathOf.keys()];
  const exists = (p: string): boolean => fsPathOf.has(p);
  const dirs = new Set<string>();
  for (const p of all) for (let d = dirOf(p); d !== ''; d = dirOf(d)) dirs.add(d);
  const dirExists = (d: string): boolean => d === '' || dirs.has(d);

  const pyFiles = all.filter((p) => p.endsWith('.py'));
  const markerRoots = all.filter((p) => p === 'pyproject.toml' || p.endsWith('/pyproject.toml')).map(dirOf).sort(compareStrings);
  const rootOf = (p: string): string => markerRoots.filter((r) => r === '' || p.startsWith(`${r}/`)).sort((a, b) => b.length - a.length)[0] ?? '';
  const pythonRoots = [...new Set([...markerRoots, ...pyFiles.map(rootOf)])].sort(compareStrings);

  const contracts = configured ?? markerRoots.filter((r) => exists(join(r, 'openapi.json'))).map((r) => ({ openapi: join(r, 'openapi.json'), clients: [] as string[] }));

  const roles = new Map<string, FileRole>();
  for (const p of pyFiles) roles.set(p, 'python');
  for (const r of pythonRoots) for (const f of ['pyproject.toml', 'uv.lock', '.python-version']) if (exists(join(r, f))) roles.set(join(r, f), 'python-project');
  for (const c of contracts) {
    for (const [p, role] of [[c.openapi, 'openapi'], ...c.clients.map((x) => [x, 'client'])] as [string, FileRole][]) {
      if (exists(p)) roles.set(p, role);
      else diag({ code: 'contract.file-missing', severity: 'error', message: `${showFile(p)} (the ${role === 'openapi' ? 'OpenAPI document' : 'TypeScript client'} of a contract) does not exist, is ignored or is behind a symlink.`, source: null });
    }
  }

  const paths = [...roles.keys()].sort(compareStrings);
  const rev = revisionOfFiles(realRoot, paths, { maxFileBytes });
  const kinds = new Map(rev.files.map((f) => [f.path, f.kind]));
  const skippedPaths = rev.skipped.map((s) => s.path);
  const unreadable = new Set(rev.problems.filter((p) => p.code === 'unreadable').map((p) => p.path));
  const files = new Map<string, AnalyzedFile>();
  const texts = new Map<string, Buffer>();
  for (const p of order ? arrange(paths, order) : paths) {
    const role = roles.get(p) as FileRole;
    const reason = skippedPaths.some((s) => p === s || p.startsWith(`${s}/`)) ? 'symlink' : unreadable.has(p) ? 'unreadable' : kinds.get(p) === 'huge' ? 'huge' : kinds.get(p) === 'binary' ? 'binary' : null;
    if (reason) {
      files.set(p, { path: p, role, status: 'skipped', reason, lineCount: null });
      diag({ code: 'file-skipped', severity: 'warning', message: `${showFile(p)} was not analyzed (${reason}).`, source: null });
      continue;
    }
    const data = readFileSync(fsPathOf.get(p) as string);
    texts.set(p, data);
    files.set(p, { path: p, role, status: 'analyzed', reason: null, lineCount: countLines(data.toString('utf8')) });
  }
  const textOf = (p: string): string | null => texts.get(p)?.toString('utf8') ?? null;
  const fail = (p: string, reason: string) => {
    const f = files.get(p);
    if (f) files.set(p, { ...f, status: 'failed', reason });
  };
  const lineRange = (p: string, line: number): SourceRange | null => {
    const n = files.get(p)?.lineCount ?? 0;
    if (n === 0) return null;
    const l = Math.min(Math.max(1, line), n);
    return { startLine: l, startColumn: 1, endLine: l, endColumn: 1 };
  };

  // Python ---------------------------------------------------------------------------------------------------------
  const toParse = pyFiles.filter((p) => texts.has(p));
  let parsed: HelperResult | null = null;
  if (toParse.length > 0) {
    const interpreter = options.python === undefined ? findInterpreter(PYTHON_PARSER_VERSION) : options.python;
    const outcome = interpreter === null ? { ok: false as const, message: `no CPython ${PYTHON_PARSER_VERSION} interpreter was found (uv python find, offline)` } : parsePythonFiles(interpreter, (order ? arrange(toParse, order) : toParse).map((p) => ({ path: p, data: texts.get(p) as Buffer })));
    if (outcome.ok) parsed = outcome.result;
    else {
      for (const p of toParse) fail(p, 'interpreter-unavailable');
      diag({ code: 'python.interpreter-unavailable', severity: 'error', message: `Python files were not analyzed: ${outcome.message}. Install it with \`uv python install ${PYTHON_PARSER_VERSION}\`.`, source: null });
    }
  }
  for (const r of pythonRoots) {
    const pinFile = join(r, '.python-version');
    const pin = textOf(pinFile)?.split(/\r?\n/)[0]?.trim() ?? null;
    const pinRange = lineRange(pinFile, 1);
    if (pin && /^\d+\.\d+/.test(pin) && !(pin === PYTHON_PARSER_VERSION || pin.startsWith(`${PYTHON_PARSER_VERSION}.`)))
      diag({
        code: 'python.version-differs',
        severity: 'warning',
        message: `${pinFile} pins another Python than the analyzer's parser (CPython ${PYTHON_PARSER_VERSION}); syntax that differs between the versions may be reported wrongly.`,
        source: pinRange ? { path: pinFile, range: pinRange } : null,
      });
  }

  const locks = new Map<string, Map<string, string>>();
  for (const r of pythonRoots) {
    const text = textOf(join(r, 'uv.lock'));
    locks.set(r, new Map((text === null ? [] : lockPackages(text)).map((n) => [normalizeDist(n), n])));
  }

  const imports: PythonImport[] = [];
  const stdlibImports: StdlibImport[] = [];
  const pkgFile = (dir: string): string | null => (exists(join(dir, '__init__.py')) ? join(dir, '__init__.py') : null);
  /** the module file of `parts` below `base`: the package's __init__.py, else the .py, else a namespace directory */
  const lookup = (base: string, parts: string[]): { file: string } | { namespace: true } | null => {
    const p = join(base, ...parts);
    const init = pkgFile(p);
    if (init) return { file: init };
    if (exists(`${p}.py`)) return { file: `${p}.py` };
    if (parts.length > 0 && dirExists(p)) return { namespace: true };
    return null;
  };

  const resolveAbsolute = (r: string, module: string): ImportTarget | { status: 'stdlib' } => {
    const parts = module.split('.');
    const top = parts[0] as string;
    const hits: string[] = [];
    let namespace = false;
    let localTop = false;
    for (const base of [r, join(r, 'src')]) {
      if (base !== r && !dirExists(base)) continue;
      const l = lookup(base, parts);
      if (l && 'file' in l) hits.push(l.file);
      else if (l) namespace = true;
      if (lookup(base, [top])) localTop = true;
    }
    if (hits.length === 1) return { status: 'resolved', kind: 'file', path: hits[0] as string };
    if (hits.length > 1) return { status: 'ambiguous', candidates: hits.sort(compareStrings) };
    if (namespace) return { status: 'unknown', reason: 'unsupported-syntax' };
    const bases = [r, join(r, 'src')];
    if (localTop) return bases.some((b) => blindAt(join(b, ...parts))) ? { status: 'unknown', reason: 'limit-exceeded' } : { status: 'unresolved', reason: 'module-not-found' };
    // a hidden local directory or file of that name (an unreadable `svc/`) would shadow the standard library
    if (bases.some((b) => blindAt(join(b, top), false))) return { status: 'unknown', reason: 'limit-exceeded' };
    if (parsed?.stdlib.has(top)) return { status: 'stdlib' };
    const dist = locks.get(r)?.get(normalizeDist(top));
    if (dist) return { status: 'resolved', kind: 'external', packageName: dist };
    if (blindEverywhere) return { status: 'unknown', reason: 'limit-exceeded' };
    return { status: 'unresolved', reason: 'package-not-installed' };
  };

  for (const p of [...toParse].sort(compareStrings)) {
    const result = parsed?.files.get(p);
    if (!result) continue;
    if (!result.ok) {
      fail(p, 'parse-error');
      const range = lineRange(p, result.error.line);
      diag({ code: 'parse-error', severity: 'error', message: `${showFile(p)}: ${show(result.error.kind)} at line ${String(range?.startLine ?? 1)} (CPython ${parsed?.version ?? PYTHON_PARSER_VERSION} ast)`, source: range ? { path: p, range } : null });
      continue;
    }
    const r = rootOf(p);
    const add = (i: Omit<PythonImport, 'path'>) => {
      if (i.target.status === 'resolved' && i.target.kind === 'file' && i.target.path === p) return; // `from . import x` in the package itself
      imports.push({ path: p, ...i });
    };
    /** `from <package> import a, b`: the names that are modules of the package (or all names of a namespace package) */
    const submodules = (dir: string, spec: string, names: string[], typeOnly: boolean, source: SourceRef, namespace: boolean): void => {
      for (const n of names) {
        if (n === '*' || !IDENT.test(n)) continue;
        const sub = /\.$/.test(spec) ? `${spec}${n}` : `${spec}.${n}`;
        const l = lookup(dir, [n]);
        if (l && 'file' in l) add({ specifier: sub, form: 'submodule', typeOnly, callee: null, target: { status: 'resolved', kind: 'file', path: l.file }, source });
        else if (!l && blindAt(join(dir, n))) add({ specifier: sub, form: 'submodule', typeOnly, callee: null, target: { status: 'unknown', reason: 'limit-exceeded' }, source });
        else if (namespace) add({ specifier: sub, form: 'submodule', typeOnly, callee: null, target: l ? { status: 'unknown', reason: 'unsupported-syntax' } : { status: 'unresolved', reason: 'module-not-found' }, source });
      }
    };
    for (const im of result.imports) {
      const source: SourceRef = { path: p, range: im.range };
      if (im.kind === 'import' || im.level === 0) {
        const module = im.module as string;
        const t = resolveAbsolute(r, module);
        if (t.status === 'stdlib') stdlibImports.push({ path: p, module, source });
        else add({ specifier: module, form: im.kind, typeOnly: im.typeOnly, callee: null, target: t, source });
        if (im.kind === 'from' && t.status === 'resolved' && t.kind === 'file' && t.path.endsWith('/__init__.py')) submodules(dirOf(t.path), module, im.names, im.typeOnly, source, false);
        else if (im.kind === 'from' && t.status === 'unknown') {
          const base = [r, join(r, 'src')].find((b) => dirExists(join(b, ...module.split('.')))) ?? r;
          submodules(join(base, ...module.split('.')), module, im.names, im.typeOnly, source, true);
        }
        continue;
      }
      // relative import: the package of the importing file, then level - 1 parents (not above the Python root)
      let base = dirOf(p);
      let above = false;
      for (let i = 1; i < im.level; i++) {
        if (base === r || base === '') above = true;
        base = dirOf(base);
      }
      if (r !== '' && base !== r && !base.startsWith(`${r}/`)) above = true;
      const spec = `${'.'.repeat(im.level)}${im.module ?? ''}`;
      if (above) {
        add({ specifier: spec, form: 'from', typeOnly: im.typeOnly, callee: null, target: { status: 'unresolved', reason: 'module-not-found' }, source });
        continue;
      }
      const parts = im.module ? im.module.split('.') : [];
      const l = parts.length === 0 ? (pkgFile(base) ? { file: pkgFile(base) as string } : { namespace: true as const }) : lookup(base, parts);
      if (l && 'file' in l) {
        add({ specifier: spec, form: 'from', typeOnly: im.typeOnly, callee: null, target: { status: 'resolved', kind: 'file', path: l.file }, source });
        if (l.file.endsWith('/__init__.py') || l.file === '__init__.py') submodules(dirOf(l.file), spec, im.names, im.typeOnly, source, false);
      } else if (l) {
        if (parts.length > 0) add({ specifier: spec, form: 'from', typeOnly: im.typeOnly, callee: null, target: { status: 'unknown', reason: 'unsupported-syntax' }, source });
        submodules(join(base, ...parts), spec, im.names, im.typeOnly, source, true);
      } else
        add({ specifier: spec, form: 'from', typeOnly: im.typeOnly, callee: null, target: blindAt(join(base, ...parts)) ? { status: 'unknown', reason: 'limit-exceeded' } : { status: 'unresolved', reason: 'module-not-found' }, source });
    }
    for (const d of result.dynamic) {
      const literal = d.literal !== null && DOTTED.test(d.literal) && d.literal.length <= 256 ? d.literal : null;
      add({ specifier: literal, form: 'dynamic', typeOnly: d.typeOnly, callee: d.callee, target: { status: 'unknown', reason: 'dynamic-expression' }, source: { path: p, range: d.range } });
    }

  }
  for (const p of toParse) if (files.get(p)?.status === 'analyzed' && !parsed?.files.get(p)) fail(p, 'interpreter-unavailable');

  // contracts ------------------------------------------------------------------------------------------------------
  const contractReports: ContractReport[] = [];
  for (const c of contracts) {
    const report: ContractReport = { openapi: c.openapi, clients: c.clients, readable: false, operations: [], schemas: [], clientOperations: [], clientSchemas: [], correspondences: [] };
    contractReports.push(report);
    const problem = (path: string, code: PythonDiagnostic['code'], pr: ContractProblem) =>
      diag({ code, severity: pr.severity, message: `${path}: ${pr.message}`, source: pr.range ? { path, range: pr.range } : null });

    const openapiText = textOf(c.openapi);
    if (openapiText !== null) {
      const o = readOpenApi(c.openapi, openapiText);
      for (const pr of o.problems) problem(c.openapi, pr.severity === 'error' ? 'contract.openapi-invalid' : 'contract.openapi-unsupported', pr);
      if (!o.ok) fail(c.openapi, 'parse-error');
      report.readable = o.ok;
      report.operations = o.ops.map((x) => ({ method: x.method, pattern: x.pattern, operationId: x.operationId, source: { path: c.openapi, range: x.range } })).sort(METHOD_ORDER);
      report.schemas = o.schemas.map((s) => ({ name: s.name, properties: s.properties, source: { path: c.openapi, range: s.range } })).sort((a, b) => compareStrings(a.name, b.name));
    }
    if (c.clients.length === 0)
      diag({ code: 'contract.no-client', severity: 'info', message: `${c.openapi}: no TypeScript client is checked against this contract.`, source: null });

    for (const client of c.clients) {
      const text = textOf(client);
      if (text === null) continue;
      const cr = readClient(client, text);
      if (cr.syntaxError) {
        fail(client, 'parse-error');
        diag({ code: 'contract.client-parse-error', severity: 'error', message: `${client}: the TypeScript client has syntax errors; it is not compared with the contract.`, source: { path: client, range: cr.syntaxError } });
        continue;
      }
      if (!cr.recognized) {
        diag({ code: 'contract.client-unrecognized', severity: 'warning', message: `${client}: no \`paths\` declaration of the generated-client form (openapi-typescript) was found; it is not compared with the contract.`, source: null });
        continue;
      }
      for (const pr of cr.problems) problem(client, 'contract.client-unrecognized', pr);
      report.clientOperations.push(...cr.ops.map((x) => ({ client, method: x.method, pattern: x.pattern, operationId: x.operationId, source: { path: client, range: x.range } })));
      report.clientSchemas.push(...cr.schemas.map((s) => ({ client, name: s.name, properties: s.properties, source: { path: client, range: s.range } })));
      if (!report.readable) continue;
      compareContract(report, client, diag);
    }
    report.clientOperations.sort((a, b) => compareStrings(a.client, b.client) || METHOD_ORDER(a, b));
    report.clientSchemas.sort((a, b) => compareStrings(a.client, b.client) || compareStrings(a.name, b.name));
    report.correspondences.sort((a, b) => compareStrings(a.client, b.client) || METHOD_ORDER(a, b));
  }

  if (pyFiles.length === 0 && contracts.length === 0)
    diag({ code: 'python.no-target', severity: 'info', message: 'no Python file and no OpenAPI contract: the optional Python service is not part of this project (nothing to analyze).', source: null });

  const revisionPartial = rev.partial || !rev.stable || enumerationIncomplete;
  if (revisionPartial)
    diag({ code: 'revision-partial', severity: 'warning', message: 'the revision hash does not cover the whole input (limits, unreadable files or a change while hashing).', source: null });

  const byImport = (a: PythonImport, b: PythonImport): number =>
    compareStrings(a.path, b.path) || compareRange(a.source.range, b.source.range) || compareStrings(a.form, b.form) || compareStrings(a.specifier ?? '', b.specifier ?? '');
  return {
    revision: rev.revision,
    revisionPartial,
    parser: parsed ? parsed.version : null,
    files: [...files.values()].sort((a, b) => compareStrings(a.path, b.path)),
    pythonRoots,
    imports: imports.sort(byImport),
    stdlibImports: stdlibImports.sort((a, b) => compareStrings(a.path, b.path) || compareRange(a.source.range, b.source.range) || compareStrings(a.module, b.module)),
    contracts: contractReports.sort((a, b) => compareStrings(a.openapi, b.openapi)),
    diagnostics: diagnostics.sort(diagnosticOrder),
  };
}

const shapeText = (props: NonNullable<SchemaShape['properties']>): Map<string, boolean> => new Map(props.map((p) => [p.name, p.required]));

/** Compares one client with the contract's openapi.json: operations (method + path, operationId) and object schemas. */
function compareContract(report: ContractReport, client: string, diag: (d: Omit<PythonDiagnostic, 'operation'> & { operation?: PythonDiagnostic['operation'] }) => void): void {
  const key = (o: { method: HttpMethod; pattern: string }) => `${o.method} ${o.pattern}`;
  const server = new Map(report.operations.map((o) => [key(o), o]));
  const mine = report.clientOperations.filter((o) => o.client === client);
  const declared = new Map(mine.map((o) => [key(o), o]));
  const label = (o: { method: HttpMethod; pattern: string }) => `${o.method} ${showPath(o.pattern)}`;
  for (const o of mine) {
    const s = server.get(key(o));
    const corr: Correspondence = { method: o.method, pattern: o.pattern, client, status: s ? 'matched' : 'only-in-client', openapi: s?.source ?? null, declaration: o.source };
    report.correspondences.push(corr);
    if (!s) {
      diag({ code: 'contract.operation-not-in-openapi', severity: 'error', message: `${client} declares ${label(o)}, which ${report.openapi} does not have: a call would not match the Python service.`, source: o.source });
      continue;
    }
    if (o.operationId !== null && s.operationId !== null && o.operationId !== s.operationId)
      diag({
        code: 'contract.operation-id-mismatch',
        severity: 'error',
        message: `${label(o)}: the client names the operation ${show(o.operationId)}, ${report.openapi} names it ${show(s.operationId)}; regenerate the client.`,
        source: o.source,
        operation: { openapi: report.openapi, method: s.method, pattern: s.pattern },
      });
  }
  for (const s of report.operations)
    if (!declared.has(key(s))) {
      report.correspondences.push({ method: s.method, pattern: s.pattern, client, status: 'only-in-openapi', openapi: s.source, declaration: null });
      diag({
        code: 'contract.operation-not-in-client',
        severity: 'warning',
        message: `${report.openapi} has ${label(s)}, which ${client} does not declare: the client is older than the contract; regenerate it.`,
        source: s.source,
        operation: { openapi: report.openapi, method: s.method, pattern: s.pattern },
      });
    }

  const serverSchemas = new Map(report.schemas.map((s) => [s.name, s]));
  const clientSchemas = report.clientSchemas.filter((s) => s.client === client);
  const clientNames = new Set(clientSchemas.map((s) => s.name));
  for (const s of report.schemas)
    if (!clientNames.has(s.name)) diag({ code: 'contract.schema-not-in-client', severity: 'warning', message: `${report.openapi} has the schema ${show(s.name)}, which ${client} does not declare; regenerate the client.`, source: s.source });
  for (const cs of clientSchemas) {
    const s = serverSchemas.get(cs.name);
    if (!s) {
      diag({ code: 'contract.schema-not-in-openapi', severity: 'error', message: `${client} declares the schema ${show(cs.name)}, which ${report.openapi} does not have.`, source: cs.source });
      continue;
    }
    if (!s.properties || !cs.properties) continue;
    const a = shapeText(s.properties);
    const b = shapeText(cs.properties);
    const problems: string[] = [];
    for (const [n, req] of a) {
      if (!b.has(n)) problems.push(`${show(n)} is missing in the client`);
      else if (b.get(n) !== req) problems.push(`${show(n)} is ${req ? 'required' : 'optional'} in the contract but ${req ? 'optional' : 'required'} in the client`);
    }
    for (const n of b.keys()) if (!a.has(n)) problems.push(`${show(n)} is not in the contract`);
    if (problems.length)
      diag({ code: 'contract.schema-mismatch', severity: 'error', message: `the schema ${show(cs.name)} differs between ${report.openapi} and ${client}: ${problems.join('; ')}.`, source: cs.source });
  }
}
