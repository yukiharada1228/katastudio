// Prototype of the ADR-019 db policy check (type-aware, TypeScript compiler API).
// The production checker is E29-02 (ESLint rules) + E29-04 (exception registry) + E29-05 (db:policy).
import path from 'node:path';
import ts from 'typescript';
import { classifySqlTemplate, type InterpolationKind } from './sql-form.ts';

export type Status = 'violation' | 'unresolved' | 'excepted';

export interface Finding {
  ruleId: string;
  severity: 'error';
  status: Status;
  api: string;
  message: string;
  sourcePath: string;
  sourceRange: { start: { line: number; column: number }; end: { line: number; column: number } };
  exceptionId?: string;
}

export interface PolicyConfig {
  /** path prefixes (relative to root) where Drizzle persistence code may live: sql tags allowed here only */
  persistence: string[];
  /** path prefixes of Drizzle schema files: sql tags allowed, DB-clock defaults allowed */
  schema: string[];
  /** path prefixes of the composition root: the only place that may import drizzle-orm/d1 and pass the D1 binding */
  compositionRoot: string[];
}

/** Members of a Drizzle database object that application code may use (deny by default). */
export const DB_ALLOWED_MEMBERS: ReadonlySet<string> = new Set([
  'select', 'selectDistinct', 'insert', 'update', 'delete', 'with', '$with', '$count', 'query', 'batch',
]);

/** drizzle-orm entry points application code may import (all others are drivers or internals). */
const DRIZZLE_ALLOWED_ENTRIES: ReadonlySet<string> = new Set(['drizzle-orm', 'drizzle-orm/sqlite-core']);
const DRIZZLE_COMPOSITION_ENTRIES: ReadonlySet<string> = new Set(['drizzle-orm/d1']);
/** database drivers that must never be imported by application code (exception registry only). */
const DRIVER_MODULES: readonly string[] = [
  'node:sqlite', 'sqlite', 'sqlite3', 'better-sqlite3', 'bun:sqlite', '@libsql/client', '@miniflare/d1', 'miniflare',
  'pg', 'postgres', 'mysql2', '@neondatabase/serverless', 'wrangler',
];
const SQL_NAMESPACE_ALLOWED: ReadonlySet<string> = new Set(['placeholder', 'param']);
/**
 * drizzle-orm members that turn a builder/table/subquery into an SQL value or compose SQL chunks: with
 * them a subquery would pass as an `SQL` interpolation (indistinguishable by type), so they are forbidden.
 */
const SQL_CONVERTING_MEMBERS: ReadonlySet<string> = new Set(['getSQL', 'append']);
/** functions that load a module by name (besides `import`): require, module.require, process.getBuiltinModule */
const MODULE_LOADERS: ReadonlySet<string> = new Set(['require', 'getBuiltinModule']);
/** names whose value is a module loader; any use other than a direct call with a literal is unresolved */
const LOADER_NAMES: ReadonlySet<string> = new Set(['require', 'getBuiltinModule', 'createRequire']);

const nameOf = (e: ts.Expression): string | undefined =>
  ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : undefined;

function isFromPackage(decl: ts.Declaration, pkg: string): boolean {
  return decl.getSourceFile().fileName.replaceAll('\\', '/').includes(`/node_modules/${pkg}/`);
}

export function checkProject(rootDir: string, tsconfigPath: string, config: PolicyConfig): Finding[] {
  const parsed = ts.getParsedCommandLineOfConfigFile(tsconfigPath, {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n')); },
  });
  if (!parsed) throw new Error(`cannot read ${tsconfigPath}`);
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options });
  const checker = program.getTypeChecker();
  const findings: Finding[] = [];

  const rel = (f: string): string => path.relative(rootDir, f).replaceAll('\\', '/');
  const under = (file: string, prefixes: string[]): boolean => prefixes.some((p) => file === p || file.startsWith(p.endsWith('/') ? p : `${p}/`));

  const resolve = (sym: ts.Symbol | undefined): ts.Symbol | undefined => {
    if (sym && sym.flags & ts.SymbolFlags.Alias) return checker.getAliasedSymbol(sym);
    return sym;
  };
  const isDrizzleExport = (sym: ts.Symbol | undefined, name: string): boolean => {
    const s = resolve(sym);
    return !!s && s.getName() === name && (s.declarations ?? []).some((d) => isFromPackage(d, 'drizzle-orm'));
  };

  /** walks the class hierarchy and union/intersection members */
  const typeMatches = (type: ts.Type, pred: (name: string, decl: ts.Declaration) => boolean, seen = new Set<ts.Type>()): boolean => {
    if (seen.has(type)) return false;
    seen.add(type);
    if (type.isUnionOrIntersection()) return type.types.some((t) => typeMatches(t, pred, seen));
    const sym = type.getSymbol() ?? type.aliasSymbol;
    if (sym && (sym.declarations ?? []).some((d) => pred(sym.getName(), d))) return true;
    const target = (type as ts.TypeReference).target ?? type;
    if (target.isClassOrInterface()) {
      for (const base of checker.getBaseTypes(target)) if (typeMatches(base, pred, seen)) return true;
    }
    return false;
  };
  const isD1 = (t: ts.Type): boolean => typeMatches(t, (n, d) => /^D1(Database|DatabaseSession|PreparedStatement)$/.test(n) && isFromPackage(d, '@cloudflare/workers-types'));
  const isDb = (t: ts.Type): boolean => typeMatches(t, (n, d) => /(Database|Transaction)$/.test(n) && isFromPackage(d, 'drizzle-orm'));
  const isColumn = (t: ts.Type): boolean => typeMatches(t, (n, d) => n === 'Column' && isFromPackage(d, 'drizzle-orm'));
  const isSqlValue = (t: ts.Type): boolean => typeMatches(t, (n, d) => (n === 'SQL' || n === 'Aliased' || n === 'Param') && isFromPackage(d, 'drizzle-orm'));
  const isPlaceholder = (t: ts.Type): boolean => typeMatches(t, (n, d) => n === 'Placeholder' && isFromPackage(d, 'drizzle-orm'));
  const isAnyOrUnknown = (t: ts.Type): boolean => !!(t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown));
  const isPrimitive = (t: ts.Type): boolean => {
    if (t.isUnion()) return t.types.every(isPrimitive);
    return !!(t.flags & (ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.Null));
  };
  const interpolationKind = (e: ts.Expression): InterpolationKind => {
    const t = checker.getTypeAtLocation(e);
    if (isAnyOrUnknown(t)) return 'unresolved';
    if (isColumn(t)) return 'column';
    if (isPlaceholder(t)) return 'placeholder';
    if (isSqlValue(t)) return 'sql';
    if (isPrimitive(t)) return 'primitive';
    return 'other';
  };

  for (const sf of program.getSourceFiles()) {
    if (sf.isDeclarationFile || sf.fileName.includes('/node_modules/')) continue;
    const file = rel(sf.fileName);
    if (file.startsWith('..')) continue;
    const inPersistence = under(file, config.persistence);
    const inSchema = under(file, config.schema);
    const inComposition = under(file, config.compositionRoot);

    const report = (node: ts.Node, ruleId: string, api: string, message: string): void => {
      const s = sf.getLineAndCharacterOfPosition(node.getStart(sf));
      const e = sf.getLineAndCharacterOfPosition(node.getEnd());
      const status: Status = ruleId === 'db-policy/unresolved' ? 'unresolved' : 'violation';
      if (findings.some((f) => f.sourcePath === file && f.ruleId === ruleId && f.api === api && f.sourceRange.start.line === s.line + 1 && f.sourceRange.start.column === s.character + 1)) return;
      findings.push({ ruleId, severity: 'error', status, api, message, sourcePath: file, sourceRange: { start: { line: s.line + 1, column: s.character + 1 }, end: { line: e.line + 1, column: e.character + 1 } } });
    };

    const checkModule = (node: ts.Node, spec: string): void => {
      if (spec === 'drizzle-orm' || spec.startsWith('drizzle-orm/')) {
        if (DRIZZLE_ALLOWED_ENTRIES.has(spec)) return;
        if (DRIZZLE_COMPOSITION_ENTRIES.has(spec) && inComposition) return;
        report(node, 'db-policy/driver-import', spec, `${spec} is a driver/internal entry; only the composition root may import drizzle-orm/d1`);
        return;
      }
      if (DRIVER_MODULES.some((m) => spec === m || spec.startsWith(`${m}/`))) report(node, 'db-policy/driver-import', spec, `direct database driver ${spec} is forbidden outside a registered exception`);
    };

    const checkMember = (node: ts.PropertyAccessExpression | ts.ElementAccessExpression, receiver: ts.Expression, name: string | undefined): void => {
      const t = checker.getTypeAtLocation(receiver);
      if (name !== undefined && SQL_CONVERTING_MEMBERS.has(name)) {
        const prop = t.getProperty(name);
        if (prop && (prop.declarations ?? []).some((d) => isFromPackage(d, 'drizzle-orm'))) {
          report(node, 'db-policy/sql-helper', `.${name}()`, `.${name}() turns a builder/table/subquery into an SQL value or composes SQL chunks; use the typed builder`);
          return;
        }
      }
      if (isD1(t)) {
        report(node, 'db-policy/d1-binding-access', `D1.${name ?? '[computed]'}`, 'direct D1 binding access (prepare/batch/exec/...) bypasses Drizzle');
        return;
      }
      if (isDb(t)) {
        if (name === undefined) report(node, 'db-policy/unresolved', 'db[computed]', 'computed member access on a Drizzle database cannot be resolved');
        else if (!DB_ALLOWED_MEMBERS.has(name)) report(node, 'db-policy/db-forbidden-member', `db.${name}`, `db.${name} is not an allowed Drizzle database member (${name === 'transaction' ? 'fails on D1; use db.batch with a receipt guard' : 'raw execution / driver escape'})`);
        return;
      }
      // computed access on a drizzle-orm namespace import (e.g. d['s' + 'ql'])
      if (ts.isElementAccessExpression(node) && name === undefined) {
        const sym = checker.getSymbolAtLocation(receiver);
        const r = resolve(sym);
        if (r && r.flags & ts.SymbolFlags.ValueModule && (r.declarations ?? []).some((d) => isFromPackage(d, 'drizzle-orm'))) {
          report(node, 'db-policy/unresolved', 'drizzle-orm[computed]', 'computed access on a drizzle-orm namespace cannot be resolved');
        }
      }
    };

    const checkSqlUse = (ref: ts.Node, use: ts.Node): void => {
      const parent = use.parent;
      if (ts.isImportSpecifier(use) || ts.isExportSpecifier(use) || ts.isImportClause(use)) return;
      if (parent && (ts.isImportSpecifier(parent) || ts.isExportSpecifier(parent) || ts.isImportClause(parent) || ts.isTypeQueryNode(parent) || ts.isTypeReferenceNode(parent) || ts.isQualifiedName(parent))) return;
      if (parent && ts.isTaggedTemplateExpression(parent) && parent.tag === use) {
        checkTemplate(parent);
        return;
      }
      if (parent && ts.isPropertyAccessExpression(parent) && parent.expression === use) {
        const member = parent.name.text;
        if (!SQL_NAMESPACE_ALLOWED.has(member)) report(parent, 'db-policy/sql-helper', `sql.${member}`, `sql.${member} builds SQL from strings/identifiers/chunks and is forbidden`);
        return;
      }
      report(use, 'db-policy/sql-escape', 'sql', 'the sql tag may only be used directly as a template tag (no aliasing to variables, calls or passing as a value)');
      void ref;
    };

    const checkTemplate = (node: ts.TaggedTemplateExpression): void => {
      if (!inPersistence && !inSchema) {
        report(node, 'db-policy/sql-layer', 'sql-tag', 'sql fragments are only allowed in persistence adapters and Drizzle schema files');
        return;
      }
      const tpl = node.template;
      // parts = COOKED strings (what Drizzle's sql tag receives and turns into StringChunks);
      // raws = source text, used only to reject escape sequences (ADR-019 D-3)
      const parts: (string | undefined)[] = [];
      const raws: string[] = [];
      const kinds: InterpolationKind[] = [];
      const cooked = (l: ts.TemplateLiteralLikeNode): string | undefined =>
        // TS marks a tagged template literal with an invalid escape (cooked = undefined at run time)
        (l.templateFlags ?? 0) & ts.TokenFlags.ContainsInvalidEscape ? undefined : l.text;
      const rawOf = (l: ts.TemplateLiteralLikeNode): string => l.rawText ?? sf.text.slice(l.getStart(sf) + 1, l.getEnd() - 1);
      if (ts.isNoSubstitutionTemplateLiteral(tpl)) { parts.push(cooked(tpl)); raws.push(rawOf(tpl)); }
      else {
        parts.push(cooked(tpl.head));
        raws.push(rawOf(tpl.head));
        for (const span of tpl.templateSpans) {
          kinds.push(interpolationKind(span.expression));
          parts.push(cooked(span.literal));
          raws.push(rawOf(span.literal));
        }
      }
      const res = classifySqlTemplate(parts, kinds, { allowDbClock: inSchema, rawParts: raws });
      for (const i of res.issues) report(node, i.ruleId, i.api, i.message);
    };

    const visit = (node: ts.Node): void => {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
        const spec = node.moduleSpecifier;
        if (spec && ts.isStringLiteral(spec)) checkModule(node, spec.text);
      } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
        // import x = require('...')
        const spec = node.moduleReference.expression;
        if (ts.isStringLiteralLike(spec)) checkModule(node, spec.text);
        else report(node, 'db-policy/unresolved', 'dynamic-import', 'import-equals with a non-literal specifier cannot be resolved');
      } else if (ts.isCallExpression(node) && (
        node.expression.kind === ts.SyntaxKind.ImportKeyword
        || MODULE_LOADERS.has(nameOf(node.expression) ?? '')
        // createRequire(import.meta.url)('better-sqlite3')
        || (ts.isCallExpression(node.expression) && nameOf(node.expression.expression) === 'createRequire'))) {
        const arg = node.arguments[0];
        if (arg && ts.isStringLiteralLike(arg)) checkModule(node, arg.text);
        else report(node, 'db-policy/unresolved', 'dynamic-import', 'dynamic import with a non-literal specifier cannot be resolved');
      } else if ((ts.isCallExpression(node) || ts.isNewExpression(node)) && ts.isIdentifier(node.expression) && (node.expression.text === 'eval' || node.expression.text === 'Function')) {
        report(node, 'db-policy/unresolved', 'dynamic-code', 'eval/Function cannot be analysed');
      } else if (ts.isPropertyAccessExpression(node)) {
        checkMember(node, node.expression, node.name.text);
      } else if (ts.isElementAccessExpression(node)) {
        const arg = node.argumentExpression;
        checkMember(node, node.expression, ts.isStringLiteralLike(arg) || ts.isNumericLiteral(arg) ? arg.text : undefined);
      } else if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer) {
        const t = checker.getTypeAtLocation(node.initializer);
        if (isD1(t) || isDb(t)) {
          for (const el of node.name.elements) {
            const key = el.dotDotDotToken ? undefined : el.propertyName ? (ts.isIdentifier(el.propertyName) || ts.isStringLiteral(el.propertyName) ? el.propertyName.text : undefined) : ts.isIdentifier(el.name) ? el.name.text : undefined;
            if (isD1(t)) report(el, 'db-policy/d1-binding-access', `D1.${key ?? '[rest]'}`, 'destructuring the D1 binding');
            else if (key === undefined) report(el, 'db-policy/unresolved', 'db[rest]', 'rest/computed destructuring of a Drizzle database');
            else if (!DB_ALLOWED_MEMBERS.has(key)) report(el, 'db-policy/db-forbidden-member', `db.${key}`, `db.${key} is not an allowed Drizzle database member`);
          }
        }
      } else if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
        const from = checker.getTypeAtLocation(node.expression);
        const to = checker.getTypeAtLocation(node);
        if ((isD1(from) || isDb(from)) && (isAnyOrUnknown(to) || !(isD1(to) || isDb(to)))) report(node, 'db-policy/unresolved', 'type-erasure', 'a database/binding value cast away from its type cannot be followed');
      } else if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
        const callee = node.expression;
        const calleeSym = ts.isIdentifier(callee) || ts.isPropertyAccessExpression(callee) ? checker.getSymbolAtLocation(ts.isPropertyAccessExpression(callee) ? callee.name : callee) : undefined;
        const toDrizzle = isDrizzleExport(calleeSym, 'drizzle') && inComposition;
        const sigDecl = checker.getResolvedSignature(node)?.getDeclaration();
        (node.arguments ?? []).forEach((a, idx) => {
          const at = checker.getTypeAtLocation(a);
          if (isD1(at) && !toDrizzle) report(a, 'db-policy/d1-binding-escape', 'D1-argument', 'the D1 binding may only be passed to drizzle() in the composition root');
          else if (isDb(at)) {
            // a database handed to a parameter that is not itself typed as a Drizzle database
            // (unknown, generic, object, Reflect.get, Object.keys, ...) can no longer be followed
            // use the DECLARED parameter type: generics (T, Reflect.get's target) would otherwise be inferred as the database
            const params = sigDecl && 'parameters' in sigDecl ? sigDecl.parameters : undefined;
            const p = params && params.length > 0 ? params[Math.min(idx, params.length - 1)] : undefined;
            const declared = p ? checker.getTypeAtLocation(p) : undefined;
            if (!declared || isAnyOrUnknown(declared) || !!(declared.flags & ts.TypeFlags.TypeParameter) || !isDb(declared)) {
              report(a, 'db-policy/unresolved', 'db-argument', 'a Drizzle database passed to a non-database parameter cannot be followed');
            }
          }
        });
        if (ts.isNewExpression(node) && (isDrizzleExport(calleeSym, 'SQL') || isDrizzleExport(calleeSym, 'Name') || isDrizzleExport(calleeSym, 'StringChunk'))) {
          report(node, 'db-policy/sql-escape', `new ${calleeSym!.getName()}`, 'constructing SQL objects directly is forbidden');
        }
        if (ts.isCallExpression(node) && isDrizzleExport(calleeSym, 'name')) report(node, 'db-policy/sql-helper', 'name()', 'dynamic identifiers are forbidden');
      }
      if (ts.isIdentifier(node) && LOADER_NAMES.has(node.text)) {
        // a module loader used other than as a direct call with a literal (aliased, passed, createRequire
        // result kept in a variable) can load node:sqlite / a driver without a visible specifier
        const p = node.parent;
        const ref: ts.Node = p && ts.isPropertyAccessExpression(p) && p.name === node ? p : node;
        const rp = ref.parent;
        const isDeclOrImport = !!p && (ts.isImportSpecifier(p) || ts.isImportClause(p) || ts.isNamespaceImport(p) || ts.isExportSpecifier(p)
          || ((ts.isFunctionDeclaration(p) || ts.isParameter(p) || ts.isPropertySignature(p) || ts.isMethodSignature(p) || ts.isPropertyDeclaration(p) || ts.isMethodDeclaration(p)) && p.name === node));
        const called = !!rp && ts.isCallExpression(rp) && rp.expression === ref;
        const immediatelyInvoked = called && node.text === 'createRequire' && !!rp.parent && ts.isCallExpression(rp.parent) && rp.parent.expression === rp;
        if (!isDeclOrImport && !(called && node.text !== 'createRequire') && !immediatelyInvoked) {
          report(ref, 'db-policy/unresolved', 'module-loader', `${node.text} used as a value (aliased, passed or kept) can load a database driver without a visible specifier`);
        }
      }
      if (ts.isIdentifier(node)) {
        const sym = checker.getSymbolAtLocation(node);
        if (isDrizzleExport(sym, 'sql')) {
          const use = ts.isPropertyAccessExpression(node.parent) && node.parent.name === node ? node.parent : node;
          checkSqlUse(node, use);
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
  }
  findings.sort((a, b) => a.sourcePath.localeCompare(b.sourcePath) || a.sourceRange.start.line - b.sourceRange.start.line || a.sourceRange.start.column - b.sourceRange.start.column || a.ruleId.localeCompare(b.ruleId));
  return findings;
}
