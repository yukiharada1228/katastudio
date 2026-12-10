// The narrow port over the TypeScript 6 classic Compiler API (ADR-052). Everything that touches `ts6` is here, so
// that a later engine (TypeScript 7 once its API is stable) replaces this file only:
//   - loadProject: parse the tsconfig and build a Program (huge files are not parsed)
//   - collectImports: walk one source file and return every dependency occurrence of the E10-01 spec
//   - resolveModule: `ts.resolveModuleName` with the Program's options and the usage's resolution mode
//   - syntaxErrors: the syntactic diagnostics of one file
// The analyzed code is read as text and parsed; it is never imported, evaluated or type-checked by running it.
import { statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'ts6';
import type { DependencyEdgeKind } from '@katastudio/graph-contract';
import type { SourceRange } from './types.ts';

/** The engine identity, for the analyzer version and the README (ADR-052 pins typescript@6.0.3 as `ts6`). */
export const ENGINE_VERSION: string = ts.version;

export class ProjectConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProjectConfigError';
  }
}

export interface LoadedProject {
  /** absolute config path */
  configPath: string;
  options: ts.CompilerOptions;
  program: ts.Program;
  /** absolute file names of the Program's own (non-library) source files, in the requested visit order */
  sourceFiles: string[];
  /** absolute file names that were larger than maxFileBytes and were given an empty source instead of parsed */
  hugeFiles: Set<string>;
  /** `ts.resolveModuleName` with the Program's options, cache and the usage's resolution mode */
  resolveModule(specifier: string, from: ts.SourceFile, usage: ts.StringLiteralLike | null): { fileName: string; external: boolean } | null;
}

export interface LoadOptions {
  maxFileBytes: number;
  /** rearranges the root file names before the Program is built (visit-order determinism tests) */
  arrange?: (fileNames: string[]) => string[];
}

const formatDiagnostic = (d: ts.Diagnostic): string => ts.flattenDiagnosticMessageText(d.messageText, ' ');

export function loadProject(configPath: string, options: LoadOptions): LoadedProject {
  let configError: string | null = null;
  const parsed = ts.getParsedCommandLineOfConfigFile(configPath, {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (d) => {
      configError = formatDiagnostic(d);
    },
  });
  if (!parsed || configError !== null) throw new ProjectConfigError(`cannot read the tsconfig: ${configError ?? 'unknown error'}`);
  // errors such as "No inputs were found" are configuration errors, not analysis results
  const fatal = parsed.errors.filter((d) => d.category === ts.DiagnosticCategory.Error);
  if (fatal.length) throw new ProjectConfigError(`invalid tsconfig: ${fatal.map(formatDiagnostic).join('; ')}`);
  // the Program is only parsed and asked for syntax errors; nothing is emitted
  const compilerOptions: ts.CompilerOptions = { ...parsed.options, noEmit: true };

  const host = ts.createCompilerHost(compilerOptions, true);
  const hugeFiles = new Set<string>();
  const baseGetSourceFile = host.getSourceFile.bind(host);
  host.getSourceFile = (fileName, languageVersion, onError, shouldCreate) => {
    let size = 0;
    try {
      size = statSync(fileName).size;
    } catch {
      // missing: let the base host report it
    }
    if (size > options.maxFileBytes) {
      hugeFiles.add(resolve(fileName));
      return ts.createSourceFile(fileName, '', languageVersion, true);
    }
    return baseGetSourceFile(fileName, languageVersion, onError, shouldCreate);
  };

  const rootNames = options.arrange ? options.arrange([...parsed.fileNames]) : [...parsed.fileNames];
  const program = ts.createProgram({ rootNames, options: compilerOptions, host, ...(parsed.projectReferences ? { projectReferences: parsed.projectReferences } : {}) });
  const cache = ts.createModuleResolutionCache(dirname(configPath), (f) => (ts.sys.useCaseSensitiveFileNames ? f : f.toLowerCase()), compilerOptions);

  const own = program
    .getSourceFiles()
    .filter((sf) => !program.isSourceFileDefaultLibrary(sf) && !program.isSourceFileFromExternalLibrary(sf))
    .map((sf) => resolve(sf.fileName));
  const order = options.arrange ? options.arrange(own) : own;

  return {
    configPath,
    options: compilerOptions,
    program,
    sourceFiles: order,
    hugeFiles,
    resolveModule(specifier, from, usage) {
      const mode = usage ? program.getModeForUsageLocation(from, usage) : undefined;
      const r = ts.resolveModuleName(specifier, from.fileName, compilerOptions, host, cache, undefined, mode).resolvedModule;
      return r ? { fileName: resolve(r.resolvedFileName), external: r.isExternalLibraryImport === true } : null;
    },
  };
}

/** One dependency occurrence in a source file, before resolution. */
export interface RawImport {
  kind: DependencyEdgeKind;
  /** the `type` keyword on the whole declaration (`import type`, `export type`, `import type x = require()`) */
  clauseTypeOnly: boolean;
  /** the literal specifier node; null for a reference directive or a non-literal argument */
  literal: ts.StringLiteralLike | null;
  /** the specifier text; null when the argument is not a string literal */
  specifier: string | null;
  range: SourceRange;
}

export function rangeOf(sf: ts.SourceFile, start: number, end: number): SourceRange {
  const s = sf.getLineAndCharacterOfPosition(start);
  const e = sf.getLineAndCharacterOfPosition(Math.max(start, end));
  return { startLine: s.line + 1, startColumn: s.character + 1, endLine: e.line + 1, endColumn: e.character + 1 };
}

const nodeRange = (sf: ts.SourceFile, n: ts.Node): SourceRange => rangeOf(sf, n.getStart(sf), n.getEnd());

/**
 * Every dependency of the E10-01 extractor (spikes/e10-01/src/project.ts, docs/framework/conventions.md §4):
 * import / export…from declarations, `import()` calls, `import x = require()`, type-position `import('…')`,
 * JSDoc `@import` and `/// <reference path>`. A literal `require('…')` call is recorded as `require` too (C6 forbids
 * it, but it loads the module at runtime), whatever the number of arguments; a non-literal or missing first
 * argument of `import(…)` / `require(…)` gives a null specifier (reported as unknown, never skipped).
 */
export function collectImports(sf: ts.SourceFile): RawImport[] {
  const out: RawImport[] = [];
  const add = (kind: DependencyEdgeKind, clauseTypeOnly: boolean, literal: ts.StringLiteralLike, at: ts.Node) =>
    out.push({ kind, clauseTypeOnly, literal, specifier: literal.text, range: nodeRange(sf, at) });
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n)) {
      // only the clause-level `import type` is erased; `import { type X }` keeps a side-effect import (E10-01)
      if (ts.isStringLiteral(n.moduleSpecifier)) add('import', n.importClause?.isTypeOnly === true, n.moduleSpecifier, n);
    } else if (ts.isExportDeclaration(n)) {
      if (n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) add('reexport', n.isTypeOnly, n.moduleSpecifier, n);
    } else if (ts.isImportEqualsDeclaration(n)) {
      if (ts.isExternalModuleReference(n.moduleReference) && ts.isStringLiteralLike(n.moduleReference.expression))
        add('require', n.isTypeOnly, n.moduleReference.expression, n);
    } else if (ts.isImportTypeNode(n)) {
      if (ts.isLiteralTypeNode(n.argument) && ts.isStringLiteralLike(n.argument.literal)) add('import-type', true, n.argument.literal, n);
    } else if (ts.isCallExpression(n)) {
      const isImport = n.expression.kind === ts.SyntaxKind.ImportKeyword;
      // every `require(…)` call counts, whatever its arity: Node ignores extra arguments and still loads the first
      const isRequire = ts.isIdentifier(n.expression) && n.expression.text === 'require';
      if (isImport || isRequire) {
        const kind: DependencyEdgeKind = isImport ? 'dynamic' : 'require';
        const a = n.arguments[0];
        if (a && ts.isStringLiteralLike(a)) add(kind, false, a, n);
        else out.push({ kind, clauseTypeOnly: false, literal: null, specifier: null, range: nodeRange(sf, n) });
      }
    }
    // JSDoc is not visited by forEachChild; `@import` tags are dependencies too (type-only)
    for (const doc of (n as { jsDoc?: readonly ts.JSDoc[] }).jsDoc ?? [])
      for (const tag of doc.tags ?? []) if (ts.isJSDocImportTag(tag) && ts.isStringLiteralLike(tag.moduleSpecifier)) add('jsdoc-import', true, tag.moduleSpecifier, tag);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  for (const ref of sf.referencedFiles)
    out.push({ kind: 'reference', clauseTypeOnly: true, literal: null, specifier: ref.fileName, range: rangeOf(sf, ref.pos, ref.end) });
  return out;
}

export function syntaxErrors(program: ts.Program, sf: ts.SourceFile): { range: SourceRange; message: string }[] {
  return program.getSyntacticDiagnostics(sf).map((d) => ({
    range: rangeOf(sf, d.start ?? 0, (d.start ?? 0) + (d.length ?? 0)),
    message: `TS${d.code}: ${formatDiagnostic(d)}`,
  }));
}

/** Whether a bare specifier matches a tsconfig `paths` key (so an unresolved one is a broken alias, not a package). */
export function matchesPathsAlias(options: ts.CompilerOptions, specifier: string): boolean {
  for (const key of Object.keys(options.paths ?? {})) {
    const star = key.indexOf('*');
    if (star < 0) {
      if (key === specifier) return true;
      continue;
    }
    const prefix = key.slice(0, star);
    const suffix = key.slice(star + 1);
    if (specifier.length >= prefix.length + suffix.length && specifier.startsWith(prefix) && specifier.endsWith(suffix)) return true;
  }
  return false;
}

export type { SourceFile } from 'ts6';
