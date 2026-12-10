// Extraction of the schema report of a project (E14-01). The input is the project root and, optionally, the
// schema entries (project-relative files or directories, like drizzle.config's `schema`); by default every
// TypeScript source of the root (analyzer-core enumeration: no symlinks, default-ignored directories skipped).
// Files reached from the entries through relative imports are parsed too (column helpers in another file).
//
// A file with syntax errors is `failed`. When a failed file imports drizzle-orm, its tables are not known, so the
// whole report is `failed` (no table is reported rather than a schema with a table silently missing).
import { realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { arrange, countLines, DEFAULT_LIMITS, enumerateFiles, revisionOfFiles, type VisitOrder } from '@katastudio/analyzer-core';
import { compareStrings, toContractPath } from '@katastudio/graph-contract';
import { importSpecifiers, isTsSource, loadSchemaProgram, syntaxErrors, type SourceFile } from './engine.ts';
import { readSchema } from './read.ts';
import type { DbDiagnostic, DbRelation, DbSchemaReport, DbTable, ExtractedFile, SourceRange } from './types.ts';

export interface ExtractOptions {
  /** project-relative schema files or directories (default: the whole root) */
  schema?: readonly string[];
  /** files above this size are not parsed (`huge`); default analyzer-core DEFAULT_LIMITS.maxFileBytes */
  maxFileBytes?: number;
  /** visit order of the files (determinism tests); the output must not depend on it */
  order?: VisitOrder;
}

export class SchemaInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SchemaInputError';
  }
}

const compareRange = (a: SourceRange, b: SourceRange): number =>
  a.startLine - b.startLine || a.startColumn - b.startColumn || a.endLine - b.endLine || a.endColumn - b.endColumn;

const DIAGNOSTIC_ORDER = (a: DbDiagnostic, b: DbDiagnostic): number =>
  compareStrings(a.source?.path ?? '', b.source?.path ?? '') ||
  compareRange(a.source?.range ?? { startLine: 0, startColumn: 0, endLine: 0, endColumn: 0 }, b.source?.range ?? { startLine: 0, startColumn: 0, endLine: 0, endColumn: 0 }) ||
  compareStrings(a.code, b.code) ||
  compareStrings(a.message, b.message) ||
  compareStrings(a.table?.path ?? '', b.table?.path ?? '') ||
  compareStrings(a.table?.variable ?? '', b.table?.variable ?? '') ||
  compareStrings(a.column ?? '', b.column ?? '') ||
  compareStrings(a.severity, b.severity);

const tableOrder = (a: DbTable, b: DbTable): number => compareStrings(a.source.path, b.source.path) || compareStrings(a.variable, b.variable);
const relationOrder = (a: DbRelation, b: DbRelation): number =>
  compareStrings(a.owner.path, b.owner.path) || compareStrings(a.owner.variable, b.owner.variable) || compareStrings(a.key, b.key) || compareRange(a.source.range, b.source.range);

const isDrizzle = (spec: string): boolean => spec === 'drizzle-orm' || spec.startsWith('drizzle-orm/');

/** Reads the Drizzle schema of the project at `root` statically. Throws SchemaInputError for an invalid `schema`. */
export function extractDbSchema(root: string, options: ExtractOptions = {}): DbSchemaReport {
  const realRoot = realpathSync(resolve(root));
  const maxFileBytes = options.maxFileBytes ?? DEFAULT_LIMITS.maxFileBytes;
  const order = options.order;

  const relOf = (abs: string): string | null => {
    const r = relative(realRoot, abs);
    if (r === '' || r.startsWith('..') || isAbsolute(r) || r.split(sep).includes('node_modules')) return null;
    const c = toContractPath(r);
    return c.ok ? c.path : null;
  };

  // entries ------------------------------------------------------------------------------------------------------
  const prefixes: string[] = [];
  for (const raw of options.schema ?? ['.']) {
    if (raw === '.' || raw === '') {
      prefixes.push('');
      continue;
    }
    const c = toContractPath(raw.replace(/\/+$/, ''));
    if (!c.ok) throw new SchemaInputError(`invalid schema entry ${JSON.stringify(raw)}: ${c.problem.message}`);
    let st;
    try {
      st = statSync(resolve(realRoot, c.path));
    } catch {
      throw new SchemaInputError(`schema entry not found: ${c.path}`);
    }
    prefixes.push(st.isDirectory() ? `${c.path}/` : c.path);
  }
  const enumerated = enumerateFiles(realRoot);
  const rootFiles = enumerated.files
    .map((f) => f.path)
    .filter((p) => isTsSource(p) && prefixes.some((pre) => pre === '' || p === pre || (pre.endsWith('/') && p.startsWith(pre))))
    .map((p) => resolve(realRoot, p));

  // program ------------------------------------------------------------------------------------------------------
  const sp = loadSchemaProgram(realRoot, rootFiles, { maxFileBytes, ...(order ? { arrange: (names: string[]) => arrange(names, order) } : {}) });
  const files = new Map<string, ExtractedFile>();
  const sources = new Map<string, SourceFile>();
  let failed = false;
  for (const abs of sp.sourceFiles) {
    const rel = relOf(abs);
    const sf = sp.program.getSourceFile(abs);
    if (rel === null || !sf) continue;
    if (sp.hugeFiles.has(abs)) {
      files.set(rel, { path: rel, status: 'skipped', reason: 'huge', lineCount: null, error: null });
      continue;
    }
    const first = syntaxErrors(sp.program, sf)[0];
    if (first) {
      files.set(rel, { path: rel, status: 'failed', reason: 'parse-error', lineCount: countLines(sf.text), error: first });
      if (importSpecifiers(sf).some(isDrizzle)) failed = true;
      continue;
    }
    files.set(rel, { path: rel, status: 'analyzed', reason: null, lineCount: countLines(sf.text), error: null });
    sources.set(rel, sf);
  }

  // revision (and files that turn out to be binary, unreadable or behind a symlink) ----------------------------------
  const paths = [...files.keys()].sort(compareStrings);
  const rev = revisionOfFiles(realRoot, paths, { maxFileBytes });
  const skippedPrefixes = rev.skipped.map((s) => s.path);
  const kinds = new Map(rev.files.map((f) => [f.path, f.kind]));
  const unreadable = new Set(rev.problems.filter((p) => p.code === 'unreadable').map((p) => p.path));
  for (const f of files.values()) {
    if (f.status === 'skipped') continue;
    const reason = skippedPrefixes.some((s) => f.path === s || f.path.startsWith(`${s}/`))
      ? 'symlink'
      : unreadable.has(f.path)
        ? 'unreadable'
        : kinds.get(f.path) === 'binary'
          ? 'binary'
          : null;
    if (reason) {
      files.set(f.path, { path: f.path, status: 'skipped', reason, lineCount: null, error: null });
      sources.delete(f.path);
    }
  }

  // schema -------------------------------------------------------------------------------------------------------
  const pathBySf = new Map<SourceFile, string>([...sources].map(([p, sf]) => [sf, p]));
  const visit = order ? arrange([...sources.keys()], order) : [...sources.keys()].sort(compareStrings);
  const read = failed
    ? { tables: [], relations: [], diagnostics: [] }
    : readSchema({ checker: sp.checker, pathOf: (sf) => pathBySf.get(sf) ?? null }, visit.map((p) => sources.get(p) as SourceFile));

  const diagnostics: DbDiagnostic[] = [...read.diagnostics];
  for (const f of files.values()) {
    if (f.status === 'failed' && f.error)
      diagnostics.push({ code: 'parse-error', severity: 'error', message: `${f.path}: ${f.error.message}`, source: { path: f.path, range: f.error.range }, table: null, column: null });
    else if (f.status === 'skipped')
      diagnostics.push({ code: 'file-skipped', severity: 'warning', message: `${f.path} was not analyzed (${f.reason ?? 'skipped'}).`, source: null, table: null, column: null });
  }
  const revisionPartial = rev.partial || !rev.stable;
  if (revisionPartial)
    diagnostics.push({ code: 'revision-partial', severity: 'warning', message: 'the revision hash does not cover the whole input (limits, unreadable files or a change while hashing).', source: null, table: null, column: null });

  // the same SQL table name declared twice (drizzle-kit would see one of them)
  const byName = new Map<string, DbTable[]>();
  for (const t of read.tables) byName.set(t.tableName, [...(byName.get(t.tableName) ?? []), t]);
  for (const [name, list] of byName)
    if (list.length > 1)
      for (const t of list)
        diagnostics.push({ code: 'db.duplicate-table-name', severity: 'warning', message: `the table name ${/^[A-Za-z_][A-Za-z0-9_$]*$/.test(name) ? name : '(non-identifier)'} is declared ${list.length} times`, source: t.source, table: { path: t.source.path, variable: t.variable }, column: null });

  return {
    revision: rev.revision,
    revisionPartial,
    failed,
    files: [...files.values()].sort((a, b) => compareStrings(a.path, b.path)),
    tables: [...read.tables].sort(tableOrder),
    relations: [...read.relations].sort(relationOrder),
    diagnostics: diagnostics.sort(DIAGNOSTIC_ORDER),
  };
}
