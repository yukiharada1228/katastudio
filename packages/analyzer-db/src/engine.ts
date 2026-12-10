// The narrow port over the TypeScript 6 classic Compiler API (ADR-052, `ts6` = typescript@6.0.3, as in
// packages/analyzer-ts). This file builds the Program and answers symbol questions; read.ts walks the AST shapes of
// Drizzle declarations. Nothing else in the package imports `ts6`.
//
// The Program is built for parsing and name binding only:
// - no lib, no `types`, no tsconfig of the analyzed project: the result does not depend on the project's compiler
//   settings or on what is installed in its node_modules;
// - only relative specifiers that resolve to a TypeScript source file inside the root (not through a symlink) are
//   followed. Triple-slash `/// <reference path>` / `<reference types>` / `<reference lib>` directives are never
//   followed, and the host itself refuses (getSourceFile / fileExists / readFile) any file outside the root, under
//   node_modules or reached through a symlink, so no other route of the Program can read such a file. Bare specifiers (`drizzle-orm/sqlite-core`) are never resolved: a Drizzle function is recognized by the
//   specifier text of the import that binds it, so the analysis is the same whether drizzle-orm is installed or not.
// The analyzed code is read as text and parsed; it is never imported, evaluated or type-checked by running it.
import { realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import ts from 'ts6';
import type { SourceRange } from './types.ts';

/** The engine identity (ADR-052 pins typescript@6.0.3 as `ts6`). */
export const ENGINE_VERSION: string = ts.version;

export { ts };

const TS_SOURCE = /\.(?:ts|tsx|mts|cts)$/;
export const isTsSource = (p: string): boolean => TS_SOURCE.test(p) && !/\.d\.(?:ts|mts|cts)$/.test(p) && !/\.d\.[^.]+\.ts$/.test(p);

const COMPILER_OPTIONS: ts.CompilerOptions = {
  noEmit: true,
  noLib: true,
  types: [],
  allowJs: false,
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.ESNext,
  moduleResolution: ts.ModuleResolutionKind.Bundler,
  allowImportingTsExtensions: true,
  jsx: ts.JsxEmit.Preserve,
};

export interface SchemaProgram {
  program: ts.Program;
  checker: ts.TypeChecker;
  /** absolute names of the Program's source files, in the requested visit order */
  sourceFiles: string[];
  /** absolute names of files larger than maxFileBytes (given an empty source instead of parsed) */
  hugeFiles: Set<string>;
}

export interface LoadOptions {
  maxFileBytes: number;
  /** rearranges file names (visit-order determinism tests) */
  arrange?: (fileNames: string[]) => string[];
}

/** Builds the Program from absolute root file names under `realRoot`. */
export function loadSchemaProgram(realRoot: string, rootNames: string[], options: LoadOptions): SchemaProgram {
  const host = ts.createCompilerHost(COMPILER_OPTIONS, true);
  const hugeFiles = new Set<string>();
  const inside = (abs: string): boolean => {
    const r = relative(realRoot, abs);
    return r !== '' && !r.startsWith('..') && !isAbsolute(r) && !r.split(sep).includes('node_modules');
  };
  // a file the Program may read: inside the root, not under node_modules, and not reached through a symlink
  const allowed = (fileName: string): boolean => {
    const abs = resolve(fileName);
    if (!inside(abs)) return false;
    try {
      return realpathSync(abs) === abs;
    } catch {
      return false;
    }
  };
  const baseGetSourceFile = host.getSourceFile.bind(host);
  const baseFileExists = host.fileExists.bind(host);
  const baseReadFile = host.readFile.bind(host);
  host.fileExists = (fileName) => allowed(fileName) && baseFileExists(fileName);
  host.readFile = (fileName) => (allowed(fileName) ? baseReadFile(fileName) : undefined);
  // `/// <reference types>` is never resolved (the analysis must not depend on what is installed anywhere)
  host.resolveTypeReferenceDirectiveReferences = (refs) => refs.map(() => ({ resolvedTypeReferenceDirective: undefined }));
  host.getSourceFile = (fileName, languageVersion, onError, shouldCreate) => {
    // `/// <reference path>` and any other route: a file outside the root is never parsed
    if (!allowed(fileName)) return undefined;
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
  host.resolveModuleNameLiterals = (literals, containingFile) =>
    literals.map((lit) => {
      const spec = lit.text;
      if (!/^\.\.?(?:\/|$)/.test(spec)) return { resolvedModule: undefined };
      const r = ts.resolveModuleName(spec, containingFile, COMPILER_OPTIONS, host).resolvedModule;
      if (!r || !isTsSource(r.resolvedFileName)) return { resolvedModule: undefined };
      const abs = resolve(r.resolvedFileName);
      let real: string;
      try {
        real = realpathSync(abs);
      } catch {
        return { resolvedModule: undefined };
      }
      // a symlinked file or directory is not followed (analyzer-core enumeration policy)
      if (real !== abs || !inside(abs)) return { resolvedModule: undefined };
      return { resolvedModule: { ...r, isExternalLibraryImport: false } };
    });

  const roots = options.arrange ? options.arrange([...rootNames]) : [...rootNames];
  const program = ts.createProgram({ rootNames: roots, options: COMPILER_OPTIONS, host });
  const own = program
    .getSourceFiles()
    .filter((sf) => !program.isSourceFileDefaultLibrary(sf))
    .map((sf) => resolve(sf.fileName));
  return { program, checker: program.getTypeChecker(), sourceFiles: options.arrange ? options.arrange(own) : own, hugeFiles };
}

export function rangeOf(sf: ts.SourceFile, start: number, end: number): SourceRange {
  const s = sf.getLineAndCharacterOfPosition(start);
  const e = sf.getLineAndCharacterOfPosition(Math.max(start, end));
  return { startLine: s.line + 1, startColumn: s.character + 1, endLine: e.line + 1, endColumn: e.character + 1 };
}

export const nodeRange = (n: ts.Node): SourceRange => {
  const sf = n.getSourceFile();
  return rangeOf(sf, n.getStart(sf), n.getEnd());
};

export function syntaxErrors(program: ts.Program, sf: ts.SourceFile): { range: SourceRange; message: string }[] {
  return program.getSyntacticDiagnostics(sf).map((d) => ({
    range: rangeOf(sf, d.start ?? 0, (d.start ?? 0) + (d.length ?? 0)),
    message: `TS${d.code}: ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`,
  }));
}

/** Module specifiers of the import declarations of a file (also for a file with syntax errors: the parser recovers). */
export function importSpecifiers(sf: ts.SourceFile): string[] {
  const out: string[] = [];
  for (const st of sf.statements)
    if ((ts.isImportDeclaration(st) || ts.isExportDeclaration(st)) && st.moduleSpecifier && ts.isStringLiteral(st.moduleSpecifier)) out.push(st.moduleSpecifier.text);
  return out;
}

/** A binding imported from a bare module: `import { x as y } from 'm'` gives { module: 'm', name: 'x' }. */
export interface ExternalBinding {
  module: string;
  /** the exported name, or '*' for a namespace import */
  name: string;
}

function bindingOfDeclaration(decl: ts.Declaration): ExternalBinding | null {
  if (ts.isImportSpecifier(decl)) {
    const mod = decl.parent.parent.parent.moduleSpecifier;
    if (ts.isStringLiteral(mod)) return { module: mod.text, name: (decl.propertyName ?? decl.name).text };
  } else if (ts.isNamespaceImport(decl)) {
    const mod = decl.parent.parent.moduleSpecifier;
    if (ts.isStringLiteral(mod)) return { module: mod.text, name: '*' };
  } else if (ts.isExportSpecifier(decl)) {
    const mod = decl.parent.parent.moduleSpecifier;
    if (mod && ts.isStringLiteral(mod)) return { module: mod.text, name: (decl.propertyName ?? decl.name).text };
  }
  return null;
}

const isBare = (m: string): boolean => !/^\.\.?(?:\/|$)/.test(m) && !m.startsWith('/');

/**
 * Follows the alias chain of an identifier (imports, re-exports through relative modules) and returns the first
 * binding to a bare module, e.g. `sqliteTable` imported from `drizzle-orm/sqlite-core` directly or through a local
 * re-export. null when the identifier is not bound to a bare module.
 */
export function externalBindingOf(checker: ts.TypeChecker, id: ts.Identifier): ExternalBinding | null {
  let sym = checker.getSymbolAtLocation(id);
  for (let i = 0; sym && i < 16; i++) {
    if (!(sym.flags & ts.SymbolFlags.Alias)) return null;
    for (const d of sym.declarations ?? []) {
      const b = bindingOfDeclaration(d);
      if (b && isBare(b.module)) return b;
    }
    const next: ts.Symbol | undefined = checker.getImmediateAliasedSymbol(sym);
    if (!next || next === sym) return null;
    sym = next;
  }
  return null;
}

/** The declaration an identifier refers to, through imports and re-exports of the Program; null when unknown. */
export function declarationOf(checker: ts.TypeChecker, id: ts.Identifier): ts.Declaration | null {
  let sym = checker.getSymbolAtLocation(id);
  if (!sym) return null;
  if (sym.flags & ts.SymbolFlags.Alias) {
    const target = checker.getAliasedSymbol(sym);
    if (!target || target.flags & ts.SymbolFlags.Alias || !target.declarations?.length) return null;
    sym = target;
  }
  return sym.valueDeclaration ?? sym.declarations?.[0] ?? null;
}

/** The symbol of an identifier (not following aliases), for "is this the callback's parameter" checks. */
export const symbolOf = (checker: ts.TypeChecker, id: ts.Identifier): ts.Symbol | undefined => checker.getSymbolAtLocation(id);

/** The declaration of the value of a shorthand property (`{ users }`), through imports; null when unknown. */
export function shorthandValueDeclaration(checker: ts.TypeChecker, p: ts.ShorthandPropertyAssignment): ts.Declaration | null {
  let sym = checker.getShorthandAssignmentValueSymbol(p);
  if (!sym) return null;
  if (sym.flags & ts.SymbolFlags.Alias) {
    const target = checker.getAliasedSymbol(sym);
    if (!target || target.flags & ts.SymbolFlags.Alias || !target.declarations?.length) return null;
    sym = target;
  }
  return sym.valueDeclaration ?? sym.declarations?.[0] ?? null;
}

/** Whether a variable declaration is exported from its module (`export const`, or a later `export { x }`). */
export function isExported(checker: ts.TypeChecker, decl: ts.VariableDeclaration): boolean {
  const sf = decl.getSourceFile();
  const mod = checker.getSymbolAtLocation(sf);
  const own = ts.isIdentifier(decl.name) ? checker.getSymbolAtLocation(decl.name) : undefined;
  if (!mod || !own) return false;
  return checker.getExportsOfModule(mod).some((e) => e === own || (e.flags & ts.SymbolFlags.Alias && checker.getAliasedSymbol(e) === own));
}

/** The exports of the module a namespace import refers to (`import * as schema from './schema'`), or null. */
export function namespaceExports(checker: ts.TypeChecker, id: ts.Identifier): Map<string, ts.Declaration> | null {
  const sym = checker.getSymbolAtLocation(id);
  if (!sym || !(sym.flags & ts.SymbolFlags.Alias)) return null;
  const decl = sym.declarations?.[0];
  if (!decl || !ts.isNamespaceImport(decl)) return null;
  const mod = checker.getAliasedSymbol(sym);
  if (!mod || !(mod.flags & ts.SymbolFlags.ValueModule)) return null;
  const out = new Map<string, ts.Declaration>();
  for (const e of checker.getExportsOfModule(mod)) {
    let s = e;
    if (s.flags & ts.SymbolFlags.Alias) s = checker.getAliasedSymbol(s);
    const d = s.valueDeclaration ?? s.declarations?.[0];
    if (d) out.set(e.name, d);
  }
  return out;
}

export type { SourceFile } from 'ts6';
