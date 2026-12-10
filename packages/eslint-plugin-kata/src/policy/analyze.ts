// Type-aware analysis of one source file against the ADR-019 db policy (D-2 forbidden APIs, D-3 sql tag forms, D-4
// DB clock, D-6 unresolved). Productised from the E29-07 prototype (spikes/e29-07/src/checker.ts): the same walk, run
// per file on the TypeScript Program that typescript-eslint already built, so the ESLint rules share one result per
// file. Decisions use the declared types and symbols (D1Database, *Database of drizzle-orm, Column, SQL, …), never
// identifier names. The code under analysis is never imported or executed.
//
// `typescript` here must be the same module typescript-eslint uses to build the Program (a peer dependency): the
// TypeScript 6 JS API (`typescript` = @typescript/typescript6). TypeScript 7 (@typescript/native) has no JS checker
// API (ADR-019 RISK, ADR-052).
import ts from 'typescript';
import {
  DB_ALLOWED_MEMBERS,
  DRIVER_MODULES,
  DRIZZLE_ALLOWED_ENTRIES,
  DRIZZLE_COMPOSITION_ENTRY,
  SQL_CONVERTING_MEMBERS,
  SQL_NAMESPACE_ALLOWED,
  type RuleName,
} from './catalog.ts';
import { classifySqlTemplate, type InterpolationKind } from './sql-form.ts';

/** Where a file sits (set per file glob by configs.dbPolicy through settings['db-policy'].layer). */
export type Layer = 'app' | 'persistence' | 'schema' | 'composition';

export interface Finding {
  rule: RuleName;
  /** the API or token the finding is about; with the rule and the file, the key of an exception entry (D-5) */
  api: string;
  message: string;
  /** offsets in the source file text */
  start: number;
  end: number;
}

/** functions that load a module by name (besides `import`): require, module.require, process.getBuiltinModule */
const MODULE_LOADERS: ReadonlySet<string> = new Set(['require', 'getBuiltinModule']);
/** names whose value is a module loader; any use other than a direct call with a literal is unresolved */
const LOADER_NAMES: ReadonlySet<string> = new Set(['require', 'getBuiltinModule', 'createRequire']);

/** ts.TokenFlags.ContainsInvalidEscape: present at run time, not in the public typescript.d.ts (TS 6.0: 1 << 11). */
const INVALID_ESCAPE = (ts.TokenFlags as unknown as Record<string, number | undefined>)['ContainsInvalidEscape'] ?? 2048;

const nameOf = (e: ts.Expression): string | undefined =>
  ts.isIdentifier(e) ? e.text : ts.isPropertyAccessExpression(e) ? e.name.text : undefined;

const isFromPackage = (decl: ts.Declaration, pkg: string): boolean =>
  decl.getSourceFile().fileName.replaceAll('\\', '/').includes(`/node_modules/${pkg}/`);

/** True for files the policy never checks (ADR-019 D-1): declarations and dependency internals. */
export function isOutOfScope(sf: ts.SourceFile): boolean {
  return sf.isDeclarationFile || sf.fileName.replaceAll('\\', '/').includes('/node_modules/');
}

const cache = new WeakMap<ts.SourceFile, Map<Layer, Finding[]>>();

/** The findings of one file, computed once per (source file, layer) and shared by all db-policy rules. */
export function analyzeFile(program: ts.Program, sf: ts.SourceFile, layer: Layer): Finding[] {
  let byLayer = cache.get(sf);
  if (!byLayer) {
    byLayer = new Map();
    cache.set(sf, byLayer);
  }
  const hit = byLayer.get(layer);
  if (hit) return hit;
  const out = isOutOfScope(sf) ? [] : walk(program.getTypeChecker(), sf, layer);
  byLayer.set(layer, out);
  return out;
}

function walk(checker: ts.TypeChecker, sf: ts.SourceFile, layer: Layer): Finding[] {
  const findings: Finding[] = [];
  const inPersistence = layer === 'persistence';
  const inSchema = layer === 'schema';
  const inComposition = layer === 'composition';

  const report = (node: ts.Node, rule: RuleName, api: string, message: string): void => {
    const start = node.getStart(sf);
    if (findings.some((f) => f.rule === rule && f.api === api && f.start === start)) return;
    findings.push({ rule, api, message, start, end: node.getEnd() });
  };

  const resolve = (sym: ts.Symbol | undefined): ts.Symbol | undefined =>
    sym && sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym;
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
  const isD1 = (t: ts.Type): boolean =>
    typeMatches(t, (n, d) => /^D1(?:Database|DatabaseSession|PreparedStatement)$/.test(n) && isFromPackage(d, '@cloudflare/workers-types'));
  const isDb = (t: ts.Type): boolean => typeMatches(t, (n, d) => /(?:Database|Transaction)$/.test(n) && isFromPackage(d, 'drizzle-orm'));
  const isColumn = (t: ts.Type): boolean => typeMatches(t, (n, d) => n === 'Column' && isFromPackage(d, 'drizzle-orm'));
  const isSqlValue = (t: ts.Type): boolean => typeMatches(t, (n, d) => (n === 'SQL' || n === 'Aliased' || n === 'Param') && isFromPackage(d, 'drizzle-orm'));
  const isPlaceholder = (t: ts.Type): boolean => typeMatches(t, (n, d) => n === 'Placeholder' && isFromPackage(d, 'drizzle-orm'));
  const isAnyOrUnknown = (t: ts.Type): boolean => !!(t.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown));
  const isPrimitive = (t: ts.Type): boolean => {
    if (t.isUnion()) return t.types.every(isPrimitive);
    return !!(t.flags & (ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike | ts.TypeFlags.BigIntLike | ts.TypeFlags.BooleanLike | ts.TypeFlags.Null));
  };
  /**
   * True when a value of this type is a Drizzle database or D1 binding, or carries one in a public property (to
   * `depth` levels: `{ db }`, `env.DB`, `deps.repo.db`) or as an array or tuple element. Private and `#` members are
   * not followed: a class that keeps the database private (a repository) is the intended wrapper.
   */
  const carriesDb = (t: ts.Type, depth = 2, seen = new Set<ts.Type>()): boolean => {
    if (isD1(t) || isDb(t)) return true;
    if (depth <= 0 || seen.has(t) || isAnyOrUnknown(t) || isPrimitive(t)) return false;
    seen.add(t);
    if (t.isUnionOrIntersection()) return t.types.some((m) => carriesDb(m, depth, seen));
    if (!(t.flags & ts.TypeFlags.Object)) return false;
    if (checker.isArrayType(t) || checker.isTupleType(t)) return checker.getTypeArguments(t as ts.TypeReference).some((m) => carriesDb(m, depth - 1, seen));
    if (t.getCallSignatures().length > 0 || t.getConstructSignatures().length > 0) return false;
    for (const prop of t.getProperties()) {
      if (prop.getName().startsWith('#') || prop.getName().startsWith('__@')) continue;
      const decls = prop.declarations ?? [];
      if (decls.some((d) => ts.getCombinedModifierFlags(d) & (ts.ModifierFlags.Private | ts.ModifierFlags.Protected))) continue;
      const pt = checker.getTypeOfSymbol(prop);
      if (carriesDb(pt, depth - 1, seen)) return true;
    }
    return false;
  };
  /**
   * A database or binding (or a value that carries one) flowing into a declared type that is not itself a database
   * or binding type loses its type: `const a: any = db`, `u = db` with `u: unknown`, `(): any => db`,
   * `box.v = db`, `[db] as any[]`, `{ db } as any`, `env as any`. What it can reach afterwards cannot be followed
   * (ADR-019 D-6), so it is unresolved. `to` undefined means no declared type (inference keeps the type).
   */
  const checkFlow = (node: ts.Node, from: ts.Type, to: ts.Type | undefined): void => {
    if (!to) return;
    if (!carriesDb(from)) return;
    if (!isAnyOrUnknown(to) && carriesDb(to)) return;
    report(node, 'unresolved', 'type-erasure', 'a database or binding value that flows into a type other than its own (any, unknown, an annotation, a cast) cannot be followed');
  };
  /** the declared type that the value in a flow position goes into (undefined when nothing declares one) */
  const flowTarget = (e: ts.Expression): ts.Type | undefined => {
    const p = e.parent;
    if (!p) return undefined;
    if (ts.isVariableDeclaration(p) && p.initializer === e) return p.type ? checker.getTypeFromTypeNode(p.type) : undefined;
    if ((ts.isPropertyDeclaration(p) || ts.isParameter(p)) && p.initializer === e) return p.type ? checker.getTypeFromTypeNode(p.type) : undefined;
    if (ts.isBinaryExpression(p) && p.right === e && p.operatorToken.kind === ts.SyntaxKind.EqualsToken) return checker.getTypeAtLocation(p.left);
    if (ts.isReturnStatement(p) || (ts.isArrowFunction(p) && p.body === e)) return checker.getContextualType(e);
    if (ts.isPropertyAssignment(p) && p.initializer === e) return checker.getContextualType(e);
    if (ts.isArrayLiteralExpression(p)) return checker.getContextualType(e);
    return undefined;
  };
  const isFlowParent = (p: ts.Node): boolean =>
    ts.isVariableDeclaration(p) || ts.isPropertyDeclaration(p) || ts.isParameter(p) || ts.isBinaryExpression(p) || ts.isReturnStatement(p)
    || ts.isArrowFunction(p) || ts.isPropertyAssignment(p) || ts.isArrayLiteralExpression(p);

  const interpolationKind = (e: ts.Expression): InterpolationKind => {
    const t = checker.getTypeAtLocation(e);
    if (isAnyOrUnknown(t)) return 'unresolved';
    if (isColumn(t)) return 'column';
    if (isPlaceholder(t)) return 'placeholder';
    if (isSqlValue(t)) return 'sql';
    if (isPrimitive(t)) return 'primitive';
    return 'other';
  };

  const checkModule = (node: ts.Node, spec: string): void => {
    if (spec === 'drizzle-orm' || spec.startsWith('drizzle-orm/')) {
      if (inComposition) {
        if (spec !== DRIZZLE_COMPOSITION_ENTRY) report(node, 'composition-query', `import:${spec}`, `the composition root imports drizzle() from ${DRIZZLE_COMPOSITION_ENTRY} only: no builders, operators or sql`);
        return;
      }
      if (DRIZZLE_ALLOWED_ENTRIES.has(spec)) return;
      report(node, 'driver-import', spec, `${spec} is a driver or internal entry of drizzle-orm; only the composition root may import ${DRIZZLE_COMPOSITION_ENTRY}`);
      return;
    }
    if (DRIVER_MODULES.some((m) => spec === m || spec.startsWith(`${m}/`))) report(node, 'driver-import', spec, `direct database driver ${spec} is forbidden outside a registered exception`);
  };

  const checkMember = (node: ts.PropertyAccessExpression | ts.ElementAccessExpression, receiver: ts.Expression, name: string | undefined): void => {
    const t = checker.getTypeAtLocation(receiver);
    if (name !== undefined && SQL_CONVERTING_MEMBERS.has(name)) {
      const prop = t.getProperty(name);
      if (prop && (prop.declarations ?? []).some((d) => isFromPackage(d, 'drizzle-orm'))) {
        report(node, 'sql-helper', `.${name}()`, `.${name}() turns a builder, table or subquery into an SQL value or concatenates SQL; use the typed builder`);
        return;
      }
    }
    if (isD1(t)) {
      report(node, 'd1-binding-access', `D1.${name ?? '[computed]'}`, 'direct D1 binding access (prepare, batch, exec, …) bypasses Drizzle');
      return;
    }
    if (isDb(t)) {
      if (name === undefined) report(node, 'unresolved', 'db[computed]', 'computed member access on a Drizzle database cannot be resolved');
      else if (!DB_ALLOWED_MEMBERS.has(name)) report(node, 'db-forbidden-member', `db.${name}`, `db.${name} is not an allowed Drizzle database member (${name === 'transaction' ? 'it fails on D1; use db.batch with a receipt guard' : 'raw execution or driver escape'})`);
      else if (inComposition) report(node, 'composition-query', `db.${name}`, 'the composition root injects the database only; put the query in a repository');
      return;
    }
    // computed access on a drizzle-orm namespace import (e.g. d['s' + 'ql'])
    if (ts.isElementAccessExpression(node) && name === undefined) {
      const r = resolve(checker.getSymbolAtLocation(receiver));
      if (r && r.flags & ts.SymbolFlags.ValueModule && (r.declarations ?? []).some((d) => isFromPackage(d, 'drizzle-orm'))) {
        report(node, 'unresolved', 'drizzle-orm[computed]', 'computed access on a drizzle-orm namespace cannot be resolved');
      }
    }
  };

  const checkTemplate = (node: ts.TaggedTemplateExpression): void => {
    if (!inPersistence && !inSchema) {
      report(node, 'sql-layer', 'sql-tag', 'sql fragments are only allowed in persistence adapters and Drizzle schema files');
      return;
    }
    const tpl = node.template;
    // parts = COOKED strings (what Drizzle's sql tag turns into StringChunks); raws = source text, only to reject escapes
    const parts: (string | undefined)[] = [];
    const raws: string[] = [];
    const kinds: InterpolationKind[] = [];
    const cooked = (l: ts.TemplateLiteralLikeNode): string | undefined =>
      // a tagged template literal with an invalid escape has cooked = undefined at run time (any backslash is
      // rejected anyway, see sql-form.ts; this keeps the cooked value exact)
      ((l as { templateFlags?: number }).templateFlags ?? 0) & INVALID_ESCAPE ? undefined : l.text;
    const rawOf = (l: ts.TemplateLiteralLikeNode): string => l.rawText ?? sf.text.slice(l.getStart(sf) + 1, l.getEnd() - 1);
    if (ts.isNoSubstitutionTemplateLiteral(tpl)) {
      parts.push(cooked(tpl));
      raws.push(rawOf(tpl));
    } else {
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

  const checkSqlUse = (use: ts.Node): void => {
    const parent = use.parent;
    if (ts.isImportSpecifier(use) || ts.isExportSpecifier(use) || ts.isImportClause(use)) return;
    if (parent && (ts.isImportSpecifier(parent) || ts.isExportSpecifier(parent) || ts.isImportClause(parent) || ts.isTypeQueryNode(parent) || ts.isTypeReferenceNode(parent) || ts.isQualifiedName(parent))) return;
    if (parent && ts.isTaggedTemplateExpression(parent) && parent.tag === use) {
      checkTemplate(parent);
      return;
    }
    if (parent && ts.isPropertyAccessExpression(parent) && parent.expression === use) {
      const member = parent.name.text;
      if (!SQL_NAMESPACE_ALLOWED.has(member)) report(parent, 'sql-helper', `sql.${member}`, `sql.${member} builds SQL from strings, identifiers or chunks and is forbidden`);
      return;
    }
    report(use, 'sql-escape', 'sql', 'the sql tag may only be used directly as a template tag (no aliasing, calling or passing it as a value)');
  };

  const checkCallArguments = (node: ts.CallExpression | ts.NewExpression): void => {
    const callee = node.expression;
    const calleeSym = ts.isIdentifier(callee) || ts.isPropertyAccessExpression(callee) ? checker.getSymbolAtLocation(ts.isPropertyAccessExpression(callee) ? callee.name : callee) : undefined;
    const toDrizzle = isDrizzleExport(calleeSym, 'drizzle') && inComposition;
    const sigDecl = checker.getResolvedSignature(node)?.getDeclaration();
    (node.arguments ?? []).forEach((a, idx) => {
      const at = checker.getTypeAtLocation(a);
      if (isD1(at) && !toDrizzle) report(a, 'd1-binding-escape', 'D1-argument', 'the D1 binding may only be passed to drizzle() in the composition root');
      else if (isDb(at)) {
        // a database handed to a parameter that is not itself typed as a Drizzle database (unknown, generic, object,
        // Reflect.get, Object.keys, …) can no longer be followed. The DECLARED parameter type is used: a generic
        // parameter would otherwise be inferred as the database.
        const params = sigDecl && 'parameters' in sigDecl ? sigDecl.parameters : undefined;
        const p = params && params.length > 0 ? params[Math.min(idx, params.length - 1)] : undefined;
        const declared = p ? checker.getTypeAtLocation(p) : undefined;
        if (!declared || isAnyOrUnknown(declared) || !!(declared.flags & ts.TypeFlags.TypeParameter) || !isDb(declared)) {
          report(a, 'unresolved', 'db-argument', 'a Drizzle database passed to a non-database parameter cannot be followed');
        }
      }
    });
    if (ts.isNewExpression(node) && (isDrizzleExport(calleeSym, 'SQL') || isDrizzleExport(calleeSym, 'Name') || isDrizzleExport(calleeSym, 'StringChunk'))) {
      report(node, 'sql-escape', `new ${resolve(calleeSym)?.getName() ?? 'SQL'}`, 'constructing SQL objects directly is forbidden');
    }
    if (ts.isCallExpression(node) && isDrizzleExport(calleeSym, 'name')) report(node, 'sql-helper', 'name()', 'dynamic identifiers are forbidden');
  };

  const checkLoaderName = (node: ts.Identifier): void => {
    // a module loader used other than as a direct call with a literal (aliased, passed, a createRequire result kept
    // in a variable) can load node:sqlite or a driver without a visible specifier
    const p = node.parent;
    const ref: ts.Node = p && ts.isPropertyAccessExpression(p) && p.name === node ? p : node;
    const rp = ref.parent;
    const isDeclOrImport = !!p && (ts.isImportSpecifier(p) || ts.isImportClause(p) || ts.isNamespaceImport(p) || ts.isExportSpecifier(p)
      || ((ts.isFunctionDeclaration(p) || ts.isParameter(p) || ts.isPropertySignature(p) || ts.isMethodSignature(p) || ts.isPropertyDeclaration(p) || ts.isMethodDeclaration(p)) && p.name === node));
    const called = !!rp && ts.isCallExpression(rp) && rp.expression === ref;
    const immediatelyInvoked = called && node.text === 'createRequire' && !!rp.parent && ts.isCallExpression(rp.parent) && rp.parent.expression === rp;
    if (!isDeclOrImport && !(called && node.text !== 'createRequire') && !immediatelyInvoked) {
      report(ref, 'unresolved', 'module-loader', `${node.text} used as a value (aliased, passed or kept) can load a database driver without a visible specifier`);
    }
  };

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const spec = node.moduleSpecifier;
      if (spec && ts.isStringLiteral(spec)) checkModule(node, spec.text);
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      // import x = require('…')
      const spec = node.moduleReference.expression;
      if (ts.isStringLiteralLike(spec)) checkModule(node, spec.text);
      else report(node, 'unresolved', 'dynamic-import', 'import-equals with a non-literal specifier cannot be resolved');
    } else if (ts.isCallExpression(node) && (
      node.expression.kind === ts.SyntaxKind.ImportKeyword
      || MODULE_LOADERS.has(nameOf(node.expression) ?? '')
      // createRequire(import.meta.url)('better-sqlite3')
      || (ts.isCallExpression(node.expression) && nameOf(node.expression.expression) === 'createRequire'))) {
      const arg = node.arguments[0];
      if (arg && ts.isStringLiteralLike(arg)) checkModule(node, arg.text);
      else report(node, 'unresolved', 'dynamic-import', 'a module load with a non-literal specifier cannot be resolved');
    } else if ((ts.isCallExpression(node) || ts.isNewExpression(node)) && ts.isIdentifier(node.expression) && (node.expression.text === 'eval' || node.expression.text === 'Function')) {
      report(node, 'unresolved', 'dynamic-code', 'eval and Function cannot be analysed');
    } else if (ts.isPropertyAccessExpression(node)) {
      checkMember(node, node.expression, node.name.text);
    } else if (ts.isElementAccessExpression(node)) {
      const arg = node.argumentExpression;
      checkMember(node, node.expression, ts.isStringLiteralLike(arg) || ts.isNumericLiteral(arg) ? arg.text : undefined);
    } else if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name) && node.initializer) {
      const t = checker.getTypeAtLocation(node.initializer);
      const d1 = isD1(t);
      if (d1 || isDb(t)) {
        for (const el of node.name.elements) {
          const key = el.dotDotDotToken ? undefined : el.propertyName ? (ts.isIdentifier(el.propertyName) || ts.isStringLiteral(el.propertyName) ? el.propertyName.text : undefined) : ts.isIdentifier(el.name) ? el.name.text : undefined;
          if (d1) report(el, 'd1-binding-access', `D1.${key ?? '[rest]'}`, 'destructuring the D1 binding bypasses Drizzle');
          else if (key === undefined) report(el, 'unresolved', 'db[rest]', 'rest or computed destructuring of a Drizzle database cannot be resolved');
          else if (!DB_ALLOWED_MEMBERS.has(key)) report(el, 'db-forbidden-member', `db.${key}`, `db.${key} is not an allowed Drizzle database member`);
          else if (inComposition) report(el, 'composition-query', `db.${key}`, 'the composition root injects the database only; put the query in a repository');
        }
      }
    } else if (ts.isAsExpression(node) || ts.isTypeAssertionExpression(node)) {
      if (!ts.isConstTypeReference(node.type)) checkFlow(node, checker.getTypeAtLocation(node.expression), checker.getTypeFromTypeNode(node.type));
    } else if (ts.isSpreadElement(node) || ts.isSpreadAssignment(node)) {
      // `{ ...db }`, `[...dbs]`, `f(...[db])`: the copy is no longer a database type but still reaches its members
      if (carriesDb(checker.getTypeAtLocation(node.expression))) report(node, 'unresolved', 'type-erasure', 'spreading a database or binding value copies its members out of its type; it cannot be followed');
    } else if (ts.isShorthandPropertyAssignment(node)) {
      // `{ db }` in an object literal whose declared type does not keep the database (`{ db } as any`, `const o: Record<string, unknown> = { db }`)
      const lit = node.parent;
      const ctx = checker.getContextualType(lit);
      if (ctx) {
        const prop = isAnyOrUnknown(ctx) ? undefined : ctx.getProperty(node.name.text);
        const to = isAnyOrUnknown(ctx) ? ctx : prop ? checker.getTypeOfSymbol(prop) : checker.getUnknownType();
        checkFlow(node, checker.getTypeAtLocation(node.name), to);
      }
    } else if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
      checkCallArguments(node);
    }
    if (node.parent && isFlowParent(node.parent) && ts.isExpression(node)) {
      const to = flowTarget(node);
      if (to) checkFlow(node, checker.getTypeAtLocation(node), to);
    }
    if (ts.isIdentifier(node)) {
      if (LOADER_NAMES.has(node.text)) checkLoaderName(node);
      if (isDrizzleExport(checker.getSymbolAtLocation(node), 'sql')) {
        checkSqlUse(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node ? node.parent : node);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return findings;
}
