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

// ---------------------------------------------------------------------------------------------------------------
// Domain declarations (E15-01, ADR-007). The same port: the domain analysis (src/domain/) never touches `ts6`. It
// reads an engine-neutral model of the exported declarations, the marker each one is written with (recognized by
// the identity of the declaration the reference resolves to, through import aliases and re-exports, never by its
// name) and the declared type expressions of the marker's type arguments. Nothing is inferred.

/** The markers of the type-only kit `packages/shared/domain-kit.ts` (ADR-007; shape decided in E10-02). */
export const MARKER_NAMES = ['Entity', 'ValueObject', 'State', 'DomainError', 'Operation'] as const;
export type MarkerName = (typeof MARKER_NAMES)[number];

/** The syntactic form of a declaration (a `function` declaration cannot carry a marker; ADR-007). */
export type DeclForm = 'type-alias' | 'interface' | 'class' | 'enum' | 'function' | 'const' | 'let' | 'var' | 'namespace' | 'other';

/** A declaration that a type reference resolved to. `key` is unique per declaration within one Program. */
export interface DeclInfo {
  key: string;
  name: string;
  /** absolute file name */
  fileName: string;
  form: DeclForm;
  /** the declaration has type parameters */
  generic: boolean;
  /** an interface or class with an `extends` / `implements` clause */
  heritage: boolean;
  /** declared in a `.d.ts` file (library types are not followed) */
  ambient: boolean;
}

/**
 * A declared type expression, as written (no inference):
 * - `union`: the members of a union type (parentheses are unwrapped everywhere)
 * - `ref`: a type reference; `target` is null when the name does not resolve to a declaration
 * - `known`: a primitive keyword or a literal type (`value` holds the text of a string literal)
 * - `opaque`: anything else (`any`, `unknown`, type literal, conditional, indexed access, `typeof`, array, …)
 */
export type TypeExpr =
  | { t: 'union'; text: string; members: TypeExpr[] }
  | { t: 'ref'; text: string; target: DeclInfo | null; typeArgs: boolean }
  | { t: 'known'; text: string; value: string | null }
  | { t: 'opaque'; text: string };

export type MarkerUse =
  | { status: 'marker'; marker: MarkerName; via: 'alias' | 'annotation' | 'satisfies'; args: TypeExpr[] }
  /** the top-level reference does not resolve (e.g. imported from a missing module): it may or may not be a marker */
  | { status: 'unresolved'; text: string };

export interface ExportedDecl {
  /** the exported name */
  name: string;
  key: string;
  form: DeclForm;
  /** the declaration's name (or the whole declaration when it has none) */
  range: SourceRange;
  /** the marker the declaration is written with: the body of a type alias, the annotation or `satisfies` of a variable */
  marker: MarkerUse | null;
  /** an interface or class whose heritage clause references a marker (markers are declared with `type`) */
  heritageMarker: boolean;
}

export interface DomainSource {
  /** whether the kit file is in the Program */
  kitFound: boolean;
  /** the declarations exported by one Program file (re-exports of other files' declarations are left out) */
  exportsOf(fileName: string): ExportedDecl[];
  /** the declared body of a non-generic type alias outside `.d.ts` files; null for anything else */
  bodyOf(key: string): TypeExpr | null;
  /**
   * The declared member types of a non-generic interface or class without heritage outside `.d.ts` files: the
   * annotated types of its instance properties (constructor parameter properties included). null when the shape
   * cannot be read from its declaration alone: another form, a merged declaration, a method, accessor, index or call
   * signature, a computed name or a property without a type annotation (never inferred).
   */
  shapeOf(key: string): TypeExpr[] | null;
}

const MAX_TYPE_TEXT = 200;
/** a declared type as one bounded line (outputs carry declared type texts, never values or file contents) */
const typeText = (n: ts.Node, sf: ts.SourceFile): string => {
  const t = n.getText(sf).replace(/\s+/g, ' ').trim();
  return t.length > MAX_TYPE_TEXT ? `${t.slice(0, MAX_TYPE_TEXT - 1)}…` : t;
};

const declFormOf = (d: ts.Declaration): DeclForm => {
  if (ts.isTypeAliasDeclaration(d)) return 'type-alias';
  if (ts.isInterfaceDeclaration(d)) return 'interface';
  if (ts.isClassDeclaration(d) || ts.isClassExpression(d)) return 'class';
  if (ts.isEnumDeclaration(d)) return 'enum';
  if (ts.isFunctionDeclaration(d)) return 'function';
  if (ts.isModuleDeclaration(d)) return 'namespace';
  if (ts.isVariableDeclaration(d) && ts.isVariableDeclarationList(d.parent)) {
    const f = d.parent.flags;
    return f & ts.NodeFlags.Const ? 'const' : f & ts.NodeFlags.Let ? 'let' : 'var';
  }
  return 'other';
};

/** Opens the domain view of a loaded project. `kitFileName` is the absolute path of `packages/shared/domain-kit.ts`. */
export function openDomainSource(project: LoadedProject, kitFileName: string): DomainSource {
  const { program } = project;
  const checker = program.getTypeChecker();
  const declarations = new Map<string, ts.Declaration>();
  const keyOf = (d: ts.Declaration): string => `${resolve(d.getSourceFile().fileName)}:${d.pos}`;
  const resolveSymbol = (s: ts.Symbol): ts.Symbol => (s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s);

  // the kit's markers, by the symbol each export resolves to (so a shim with `export type * from` works too)
  const kitSf = program.getSourceFile(kitFileName);
  const kitModule = kitSf ? checker.getSymbolAtLocation(kitSf) : undefined;
  const markers = new Map<ts.Symbol, MarkerName>();
  for (const s of kitModule ? checker.getExportsOfModule(kitModule) : []) {
    const name = MARKER_NAMES.find((m) => m === s.getName());
    if (name) markers.set(resolveSymbol(s), name);
  }

  const symbols = new Map<string, ts.Symbol>();
  const infoOf = (d: ts.Declaration, s: ts.Symbol): DeclInfo => {
    const key = keyOf(d);
    declarations.set(key, d);
    symbols.set(key, s);
    const generic =
      (ts.isTypeAliasDeclaration(d) || ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d) || ts.isFunctionDeclaration(d)) && !!d.typeParameters?.length;
    const heritage = (ts.isInterfaceDeclaration(d) || ts.isClassDeclaration(d)) && !!d.heritageClauses?.length;
    return { key, name: s.getName(), fileName: resolve(d.getSourceFile().fileName), form: declFormOf(d), generic, heritage, ambient: d.getSourceFile().isDeclarationFile };
  };

  /** the symbol and declaration a type name resolves to, or null when it does not resolve to a declaration */
  const targetOf = (name: ts.EntityName | ts.Expression): { symbol: ts.Symbol; decl: ts.Declaration } | null => {
    const at = ts.isQualifiedName(name) ? name.right : ts.isPropertyAccessExpression(name) ? name.name : name;
    const s = checker.getSymbolAtLocation(at);
    if (!s) return null;
    const t = resolveSymbol(s);
    const d = t.declarations?.[0];
    return d ? { symbol: t, decl: d } : null;
  };

  const exprOf = (n: ts.TypeNode): TypeExpr => {
    const sf = n.getSourceFile();
    if (ts.isParenthesizedTypeNode(n)) return exprOf(n.type);
    if (ts.isUnionTypeNode(n)) return { t: 'union', text: typeText(n, sf), members: n.types.map(exprOf) };
    if (ts.isTypeReferenceNode(n)) {
      const target = targetOf(n.typeName);
      return { t: 'ref', text: typeText(n, sf), target: target ? infoOf(target.decl, target.symbol) : null, typeArgs: !!n.typeArguments?.length };
    }
    if (ts.isLiteralTypeNode(n)) {
      const value = ts.isStringLiteral(n.literal) || ts.isNoSubstitutionTemplateLiteral(n.literal) ? n.literal.text : null;
      return { t: 'known', text: typeText(n, sf), value };
    }
    const opaque = n.kind === ts.SyntaxKind.AnyKeyword || n.kind === ts.SyntaxKind.UnknownKeyword;
    if (!opaque && n.kind >= ts.SyntaxKind.FirstKeyword && n.kind <= ts.SyntaxKind.LastKeyword) return { t: 'known', text: typeText(n, sf), value: null };
    return { t: 'opaque', text: typeText(n, sf) };
  };

  const markerOf = (node: ts.TypeNode | undefined, via: 'alias' | 'annotation' | 'satisfies'): MarkerUse | null => {
    let n = node;
    while (n && ts.isParenthesizedTypeNode(n)) n = n.type;
    if (!n || !ts.isTypeReferenceNode(n)) return null;
    const target = targetOf(n.typeName);
    if (!target) return { status: 'unresolved', text: typeText(n, n.getSourceFile()) };
    const marker = markers.get(target.symbol);
    return marker ? { status: 'marker', marker, via, args: (n.typeArguments ?? []).map(exprOf) } : null;
  };

  const declaredMarker = (d: ts.Declaration): MarkerUse | null => {
    if (ts.isTypeAliasDeclaration(d)) return markerOf(d.type, 'alias');
    if (ts.isVariableDeclaration(d)) {
      if (d.type) return markerOf(d.type, 'annotation');
      let init = d.initializer;
      while (init && ts.isParenthesizedExpression(init)) init = init.expression;
      if (init && ts.isSatisfiesExpression(init)) return markerOf(init.type, 'satisfies');
    }
    return null;
  };

  const heritageMarker = (d: ts.Declaration): boolean => {
    if (!ts.isInterfaceDeclaration(d) && !ts.isClassDeclaration(d)) return false;
    for (const clause of d.heritageClauses ?? [])
      for (const t of clause.types) {
        const target = targetOf(t.expression);
        if (target && markers.has(target.symbol)) return true;
      }
    return false;
  };

  return {
    kitFound: !!kitSf,
    exportsOf(fileName) {
      const sf = program.getSourceFile(fileName);
      const mod = sf ? checker.getSymbolAtLocation(sf) : undefined;
      if (!sf || !mod) return [];
      const out: ExportedDecl[] = [];
      for (const s of checker.getExportsOfModule(mod)) {
        // `export { a as b }` of a local declaration: the local declaration, under the exported name
        for (const d of resolveSymbol(s).declarations ?? []) {
          if (d.getSourceFile() !== sf) continue; // a re-export of another file's declaration
          const key = keyOf(d);
          declarations.set(key, d);
          const name = ts.getNameOfDeclaration(d);
          out.push({
            name: s.getName(),
            key,
            form: declFormOf(d),
            range: name ? rangeOf(sf, name.getStart(sf), name.getEnd()) : nodeRange(sf, d),
            marker: declaredMarker(d),
            heritageMarker: heritageMarker(d),
          });
        }
      }
      return out;
    },
    bodyOf(key) {
      const d = declarations.get(key);
      if (!d || !ts.isTypeAliasDeclaration(d) || d.typeParameters?.length || d.getSourceFile().isDeclarationFile) return null;
      return exprOf(d.type);
    },
    shapeOf(key) {
      const d = declarations.get(key);
      if (!d || (!ts.isInterfaceDeclaration(d) && !ts.isClassDeclaration(d))) return null;
      if (d.typeParameters?.length || d.heritageClauses?.length || d.getSourceFile().isDeclarationFile) return null;
      // a merged declaration (interface + interface, class + interface, a namespace) may add members elsewhere
      if ((symbols.get(key)?.declarations?.length ?? 0) !== 1) return null;
      const out: TypeExpr[] = [];
      const isStatic = (m: ts.Node): boolean => ts.canHaveModifiers(m) && !!ts.getModifiers(m)?.some((x) => x.kind === ts.SyntaxKind.StaticKeyword);
      for (const m of d.members as ts.NodeArray<ts.Node>) {
        if (ts.isClassStaticBlockDeclaration(m) || isStatic(m) || ts.isSemicolonClassElement(m)) continue; // not part of the instance type
        if (ts.isPropertySignature(m) || ts.isPropertyDeclaration(m)) {
          if (!m.type || ts.isComputedPropertyName(m.name) || ts.isPrivateIdentifier(m.name)) return null;
          out.push(exprOf(m.type));
          continue;
        }
        if (ts.isConstructorDeclaration(m)) {
          for (const p of m.parameters) {
            if (!ts.isParameterPropertyDeclaration(p, m)) continue;
            if (!p.type) return null;
            out.push(exprOf(p.type));
          }
          continue;
        }
        return null;
      }
      return out;
    },
  };
}

export type { SourceFile } from 'ts6';
