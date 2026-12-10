// Loads one fixture with the TypeScript 6 classic Compiler API (ADR-052) and returns its import graph.
// The analyzed code is never imported or executed. `overrides` replaces or adds file contents in memory
// (negative injections and scenario overlays), so the fixture on disk is never modified.
import { readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import ts from 'typescript';

export interface Edge {
  readonly from: string;
  /** project-relative file, `external:<package>`, or null when unresolved */
  readonly to: string | null;
  readonly specifier: string;
  /**
   * `import`/`reexport`: declarations; `dynamic`: import(); `require`: `import x = require()`;
   * `import-type`: a type position `import('...').T`; `jsdoc-import`: a JSDoc `@import` tag;
   * `reference`: a triple-slash `/// <reference path>` directive.
   */
  readonly kind: 'import' | 'reexport' | 'dynamic' | 'require' | 'import-type' | 'jsdoc-import' | 'reference';
  /**
   * true only when the edge is erased from the emitted JavaScript, i.e. the module is not loaded at runtime:
   * `import type {…}` / `export type {…}` (type-only on the clause), `import('...')` in a type position,
   * JSDoc `@import` and `/// <reference path>`. `import { type X }` with only inline `type` modifiers is NOT
   * type-only: under verbatimModuleSyntax and Node type stripping it becomes `import {} from '...'`, which
   * still loads (and runs) the module.
   */
  readonly typeOnly: boolean;
  readonly line: number;
}

export interface Project {
  readonly root: string;
  readonly program: ts.Program;
  readonly checker: ts.TypeChecker;
  /** production source files (project-relative, sorted); test/ is excluded */
  readonly files: readonly string[];
  readonly edges: readonly Edge[];
  readonly diagnostics: readonly string[];
  readonly abs: (rel: string) => string;
  readonly rel: (abs: string) => string;
}

const toPosix = (p: string) => p.split(sep).join('/');

export function listFiles(root: string, dir = ''): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(root, dir)).sort()) {
    if (name === 'node_modules') continue;
    const p = dir ? `${dir}/${name}` : name;
    if (statSync(join(root, p)).isDirectory()) out.push(...listFiles(root, p));
    else out.push(p);
  }
  return out;
}

const packageOf = (spec: string) => (spec.startsWith('@') ? spec.split('/').slice(0, 2).join('/') : spec.split('/')[0]!);

export function loadProject(rootIn: string, overrides: ReadonlyMap<string, string> = new Map()): Project {
  const root = resolve(rootIn);
  const rel = (abs: string) => toPosix(relative(root, abs));
  const abs = (r: string) => resolve(root, r);
  const absOverrides = new Map([...overrides].map(([k, v]) => [abs(k), v]));

  const cfgPath = join(root, 'tsconfig.json');
  const cfg = ts.readConfigFile(cfgPath, ts.sys.readFile);
  const parsed = ts.parseJsonConfigFileContent(cfg.config, ts.sys, root);
  const extra = [...absOverrides.keys()].filter((f) => f.endsWith('.ts') && !parsed.fileNames.includes(f));
  const rootNames = [...parsed.fileNames, ...extra].sort();

  const host = ts.createCompilerHost(parsed.options, true);
  const baseGet = host.getSourceFile.bind(host);
  host.getSourceFile = (fileName, lang, onError, create) => {
    const o = absOverrides.get(resolve(fileName));
    return o !== undefined ? ts.createSourceFile(fileName, o, lang, true) : baseGet(fileName, lang, onError, create);
  };
  const baseExists = host.fileExists.bind(host);
  host.fileExists = (f) => absOverrides.has(resolve(f)) || baseExists(f);
  const baseRead = host.readFile.bind(host);
  host.readFile = (f) => absOverrides.get(resolve(f)) ?? baseRead(f);
  // directories that exist only in the overlay (a new context) must be visible to module resolution
  const overlayDirs = new Set<string>();
  for (const f of absOverrides.keys()) for (let d = dirname(f); d.startsWith(root) && !overlayDirs.has(d); d = dirname(d)) overlayDirs.add(d);
  const baseDirExists = host.directoryExists?.bind(host);
  host.directoryExists = (d) => overlayDirs.has(resolve(d)) || (baseDirExists ? baseDirExists(d) : ts.sys.directoryExists(d));

  const program = ts.createProgram({ rootNames, options: parsed.options, host });
  const checker = program.getTypeChecker();
  const cache = ts.createModuleResolutionCache(root, (x) => x, parsed.options);

  const files = rootNames.map(rel).filter((f) => !f.startsWith('test/')).sort();
  const edges: Edge[] = [];
  for (const file of files) {
    const sf = program.getSourceFile(abs(file))!;
    const resolveSpec = (lit: ts.StringLiteralLike): string | null => {
      const spec = lit.text;
      const mode = program.getModeForUsageLocation(sf, lit);
      const r = ts.resolveModuleName(spec, sf.fileName, parsed.options, host, cache, undefined, mode).resolvedModule;
      if (!r) return null;
      if (r.isExternalLibraryImport || r.resolvedFileName.includes(`${sep}node_modules${sep}`)) return `external:${packageOf(spec)}`;
      return rel(r.resolvedFileName);
    };
    const add = (lit: ts.StringLiteralLike, kind: Edge['kind'], typeOnly: boolean) => {
      const spec = lit.text;
      const builtin = spec.startsWith('node:');
      edges.push({
        from: file,
        to: builtin ? `external:${spec}` : resolveSpec(lit),
        specifier: spec,
        kind,
        typeOnly,
        line: sf.getLineAndCharacterOfPosition(lit.getStart(sf)).line + 1,
      });
    };
    const visit = (n: ts.Node): void => {
      if (ts.isImportDeclaration(n) && ts.isStringLiteral(n.moduleSpecifier)) {
        // only the clause-level `import type` is erased; `import { type X }` keeps a side-effect import
        add(n.moduleSpecifier, 'import', !!n.importClause?.isTypeOnly);
      } else if (ts.isExportDeclaration(n) && n.moduleSpecifier && ts.isStringLiteral(n.moduleSpecifier)) {
        add(n.moduleSpecifier, 'reexport', n.isTypeOnly);
      } else if (ts.isImportEqualsDeclaration(n) && ts.isExternalModuleReference(n.moduleReference) && ts.isStringLiteralLike(n.moduleReference.expression)) {
        add(n.moduleReference.expression, 'require', n.isTypeOnly);
      } else if (ts.isImportTypeNode(n) && ts.isLiteralTypeNode(n.argument) && ts.isStringLiteralLike(n.argument.literal)) {
        add(n.argument.literal, 'import-type', true);
      } else if (ts.isCallExpression(n) && n.expression.kind === ts.SyntaxKind.ImportKeyword) {
        const a = n.arguments[0];
        if (a && ts.isStringLiteralLike(a)) add(a, 'dynamic', false);
        else
          edges.push({ from: file, to: null, specifier: '<non-literal>', kind: 'dynamic', typeOnly: false, line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1 });
      }
      // JSDoc is not visited by forEachChild; `@import` tags are dependencies too (type-only)
      for (const doc of (n as { jsDoc?: readonly ts.JSDoc[] }).jsDoc ?? [])
        for (const tag of doc.tags ?? []) if (ts.isJSDocImportTag(tag) && ts.isStringLiteralLike(tag.moduleSpecifier)) add(tag.moduleSpecifier, 'jsdoc-import', true);
      ts.forEachChild(n, visit);
    };
    for (const ref of sf.referencedFiles) {
      const target = resolve(dirname(sf.fileName), ref.fileName);
      edges.push({ from: file, to: program.getSourceFile(target) ? rel(target) : null, specifier: ref.fileName, kind: 'reference', typeOnly: true, line: sf.getLineAndCharacterOfPosition(ref.pos).line + 1 });
    }
    visit(sf);
  }
  const diagnostics = ts
    .getPreEmitDiagnostics(program)
    .map((d) => `${d.file ? rel(d.file.fileName) : '-'}: TS${d.code} ${ts.flattenDiagnosticMessageText(d.messageText, ' ')}`);
  return { root, program, checker, files, edges, diagnostics, abs, rel };
}

