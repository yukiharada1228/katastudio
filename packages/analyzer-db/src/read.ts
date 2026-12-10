// Reads Drizzle sqlite-core declarations from the AST (ADR-008 option A: static declarations only, dynamic
// construction is unsupported). Supported shapes (drizzle-orm 1.0.0-rc.6, as used by packages/starter):
//
//   const t = sqliteTable('name', { key: integer('col').notNull().primaryKey(), ... }, (t) => [ ...constraints ])
//   columns: an object literal, a `(b) => ({ key: b.text() })` builder callback, a const holding an object literal,
//            a call of a zero-parameter function (or arrow) that returns an object literal, or spreads of those
//   column:  integer|int|text|real|numeric|blob(name?, options?) followed by notNull, primaryKey, unique, references,
//            default, $default, $defaultFn, $type, $onUpdate, $onUpdateFn, generatedAlwaysAs
//   extra:   primaryKey, foreignKey(...).onDelete/onUpdate, unique().on, index().on(...).where, uniqueIndex, check
//            (array form, or the legacy object form)
//   relations(table, ({ one, many }) => ({ ... }))  from drizzle-orm/_relations (and drizzle-orm before 1.0)
//   defineRelations(schema, (r) => ({ table: { key: r.one.other({ from, to }) } }))  from drizzle-orm
//
// Everything else (a non-literal name, a function with parameters, `Object.fromEntries`, a computed key, a table
// creator with casing, another dialect) is reported as a diagnostic and contributes nothing: no guessed column,
// constraint or relation (design §10, §29.10).
import { declarationOf, externalBindingOf, isExported, namespaceExports, nodeRange, shorthandValueDeclaration, symbolOf, ts } from './engine.ts';
import type {
  ColumnBuilder,
  DbColumn,
  DbDiagnostic,
  DbDiagnosticCode,
  DbRelation,
  DbTable,
  ForeignKeyConstraint,
  ForeignKeyTarget,
  ReferentialAction,
  SourceRef,
  TableRef,
} from './types.ts';

export const SQLITE_CORE = 'drizzle-orm/sqlite-core';
const RELATIONS_MODULES = new Set(['drizzle-orm', 'drizzle-orm/_relations']);
const OTHER_DIALECT = /^drizzle-orm\/(?:pg|mysql|singlestore|gel|mssql|cockroach)-core$/;
const COLUMN_BUILDERS: Record<string, ColumnBuilder> = { integer: 'integer', int: 'integer', text: 'text', real: 'real', numeric: 'numeric', blob: 'blob' };
const TABLE_CREATORS = new Set(['sqliteTableCreator', 'sqliteTableWithCasing', 'sqliteTableBase']);
const IGNORED_MODIFIERS = new Set(['$type', '$onUpdate', '$onUpdateFn']);
const DEFAULT_MODIFIERS = new Set(['default', '$default', '$defaultFn']);
const ACTIONS = new Set<ReferentialAction>(['cascade', 'restrict', 'no action', 'set null', 'set default']);
const MAX_DEPTH = 8;
const IDENT = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

/** Text safe to show in a message: identifiers as written, anything else as a placeholder (no source text). */
const show = (s: string): string => (IDENT.test(s) ? s : '(non-identifier)');

export interface ReadContext {
  checker: ts.TypeChecker;
  /** project path of a source file whose declarations may be reported (analyzed), or null */
  pathOf(sf: ts.SourceFile): string | null;
}

interface PendingFk {
  columnKey: string;
  fn: ts.Expression | undefined;
  actions: ts.Expression | undefined;
  node: ts.Node;
}

interface TableBuilding {
  decl: ts.VariableDeclaration;
  table: DbTable;
  pendingFks: PendingFk[];
  /** column-level constraints, attached to the column object so that a column replaced by a later spread drops them */
  columnConstraints: Map<DbColumn, { primaryKeys: DbTable['primaryKeys']; uniques: DbTable['uniques']; fks: PendingFk[] }>;
  extra: ts.Expression | undefined;
}

type ColumnRefResult =
  | { ok: true; table: TableBuilding; key: string }
  | { ok: false; status: 'unknown'; reason: 'unsupported-syntax' | 'incomplete-table'; text: string }
  | { ok: false; status: 'unresolved'; reason: 'symbol-not-found'; text: string };

const unwrap = (e: ts.Expression): ts.Expression => {
  let x = e;
  while (ts.isParenthesizedExpression(x) || ts.isAsExpression(x) || ts.isSatisfiesExpression(x) || ts.isNonNullExpression(x) || ts.isTypeAssertionExpression(x)) x = x.expression;
  return x;
};

const stringLit = (e: ts.Expression | undefined): string | null => {
  if (!e) return null;
  const x = unwrap(e);
  return ts.isStringLiteral(x) || ts.isNoSubstitutionTemplateLiteral(x) ? x.text : null;
};

const propName = (n: ts.PropertyName): string | null =>
  ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isNumericLiteral(n) ? n.text : null;

/** Literal properties of an object literal; null when it has spreads, computed keys, methods or accessors. */
function literalProps(e: ts.Expression | undefined): Map<string, ts.Expression> | null {
  if (!e) return null;
  const x = unwrap(e);
  if (!ts.isObjectLiteralExpression(x)) return null;
  const out = new Map<string, ts.Expression>();
  for (const p of x.properties) {
    if (!ts.isPropertyAssignment(p)) return null;
    const k = propName(p.name);
    if (k === null) return null;
    out.set(k, p.initializer);
  }
  return out;
}

/** The returned expression of `() => expr`, `() => { return expr }` or `function () { return expr }`. */
function returnedExpression(fn: ts.Node): ts.Expression | null {
  if (!(ts.isArrowFunction(fn) || ts.isFunctionExpression(fn) || ts.isFunctionDeclaration(fn))) return null;
  const body = fn.body;
  if (!body) return null;
  if (!ts.isBlock(body)) return body;
  const st = body.statements;
  if (st.length !== 1) return null;
  const only = st[0];
  return only && ts.isReturnStatement(only) && only.expression ? only.expression : null;
}

const isConstDeclaration = (d: ts.Node): d is ts.VariableDeclaration =>
  ts.isVariableDeclaration(d) && ts.isVariableDeclarationList(d.parent) && (d.parent.flags & ts.NodeFlags.Const) !== 0;

export interface ReadResult {
  tables: DbTable[];
  relations: DbRelation[];
  diagnostics: DbDiagnostic[];
}

export function readSchema(ctx: ReadContext, files: readonly ts.SourceFile[]): ReadResult {
  const { checker } = ctx;
  const diagnostics: DbDiagnostic[] = [];
  const registry = new Map<ts.VariableDeclaration, TableBuilding>();
  const relationCalls: { call: ts.CallExpression; api: 'relations' | 'defineRelations' }[] = [];

  const refOf = (n: ts.Node): SourceRef | null => {
    const p = ctx.pathOf(n.getSourceFile());
    return p === null ? null : { path: p, range: nodeRange(n) };
  };
  const diag = (code: DbDiagnosticCode, severity: DbDiagnostic['severity'], message: string, at: ts.Node | null, table: TableBuilding | null = null, column: string | null = null): void => {
    diagnostics.push({ code, severity, message, source: at ? refOf(at) : null, table: table ? { path: table.table.source.path, variable: table.table.variable } : null, column });
  };

  /** A call's callee as a Drizzle function: `fn`, `ns.fn` (namespace import) or `b.fn` (the builder parameter). */
  const drizzleFn = (callee: ts.Expression, builderParam?: ts.Symbol): { module: string; name: string } | null => {
    const c = unwrap(callee);
    if (ts.isIdentifier(c)) {
      const b = externalBindingOf(checker, c);
      return b && b.name !== '*' ? b : null;
    }
    if (ts.isPropertyAccessExpression(c) && ts.isIdentifier(c.expression) && ts.isIdentifier(c.name)) {
      if (builderParam && symbolOf(checker, c.expression) === builderParam) return { module: SQLITE_CORE, name: c.name.text };
      const b = externalBindingOf(checker, c.expression);
      if (b?.name === '*') return { module: b.module, name: c.name.text };
    }
    return null;
  };

  interface Chain {
    base: ts.CallExpression;
    fn: { module: string; name: string };
    calls: { name: string; args: readonly ts.Expression[]; node: ts.CallExpression }[];
  }
  /** `base(...).m1(...).m2(...)` where base is a Drizzle function; null when the chain does not start at one. */
  const chainOf = (e: ts.Expression, builderParam?: ts.Symbol): Chain | null => {
    const calls: Chain['calls'] = [];
    let x = unwrap(e);
    for (let i = 0; i < 64; i++) {
      if (!ts.isCallExpression(x)) return null;
      const fn = drizzleFn(x.expression, builderParam);
      if (fn) return { base: x, fn, calls };
      const callee = unwrap(x.expression);
      if (!ts.isPropertyAccessExpression(callee) || !ts.isIdentifier(callee.name)) return null;
      calls.unshift({ name: callee.name.text, args: x.arguments, node: x });
      x = unwrap(callee.expression);
    }
    return null;
  };

  // -------------------------------------------------------------------------------------------------------------
  // phase 1: tables and their columns

  const readColumn = (tb: TableBuilding, key: string, value: ts.Expression, at: ts.Node, builderParam: ts.Symbol | undefined, depth: number): DbColumn | null => {
    const v = unwrap(value);
    if (ts.isIdentifier(v) && depth < MAX_DEPTH) {
      const d = declarationOf(checker, v);
      if (d && isConstDeclaration(d) && d.initializer) return readColumn(tb, key, d.initializer, at, undefined, depth + 1);
    }
    const chain = chainOf(v, builderParam);
    const builder = chain && chain.fn.module === SQLITE_CORE ? COLUMN_BUILDERS[chain.fn.name] : undefined;
    if (!chain || !builder) {
      diag('db.unsupported-column', 'warning', `column ${show(key)} of ${show(tb.table.variable)} is not a sqlite-core column builder call (a custom type, a helper or an expression); it is not reported`, at, tb, key);
      return null;
    }
    const source = refOf(at);
    if (!source) {
      diag('db.unsupported-column', 'warning', `column ${show(key)} of ${show(tb.table.variable)} is declared in a file that was not analyzed`, null, tb, key);
      return null;
    }
    const [a0, a1] = chain.base.arguments;
    let columnName: string;
    let options: ts.Expression | undefined;
    const name0 = stringLit(a0);
    if (name0 !== null && name0 !== '') {
      columnName = name0;
      options = a1;
    } else if (a0 === undefined || (ts.isObjectLiteralExpression(unwrap(a0)) && a1 === undefined)) {
      columnName = key; // drizzle sets the name to the key (sqliteTable has no casing)
      options = a0;
    } else if (name0 === '') {
      columnName = key;
      options = a1;
    } else {
      diag('db.unsupported-column', 'warning', `the name of column ${show(key)} of ${show(tb.table.variable)} is not a string literal; the column is not reported`, chain.base, tb, key);
      return null;
    }
    let mode: string | null = null;
    let length: number | null = null;
    let lengthKnown = true;
    let enumValues: string[] | null = null;
    if (options !== undefined) {
      const props = literalProps(options);
      if (!props) {
        diag('db.unsupported-modifier', 'warning', `the options of column ${show(key)} of ${show(tb.table.variable)} are not an object literal; mode and length are not known`, options, tb, key);
        lengthKnown = builder !== 'text';
      } else {
        const m = props.get('mode');
        if (m) {
          mode = stringLit(m);
          if (mode === null) diag('db.unsupported-modifier', 'warning', `the mode of column ${show(key)} of ${show(tb.table.variable)} is not a string literal`, m, tb, key);
        }
        const l = props.get('length');
        if (l) {
          const lx = unwrap(l);
          if (ts.isNumericLiteral(lx)) length = Number(lx.text);
          else {
            lengthKnown = false;
            diag('db.unsupported-modifier', 'warning', `the length of column ${show(key)} of ${show(tb.table.variable)} is not a numeric literal; its SQL type is not known`, l, tb, key);
          }
        }
        const en = props.get('enum');
        if (en) {
          const ex = unwrap(en);
          const vals = ts.isArrayLiteralExpression(ex) ? ex.elements.map((el) => stringLit(el)) : null;
          if (vals && vals.every((s): s is string => s !== null)) enumValues = vals;
          else diag('db.unsupported-modifier', 'warning', `the enum values of column ${show(key)} of ${show(tb.table.variable)} are not string literals`, en, tb, key);
        }
      }
    }
    const dataType = builder === 'text' ? (!lengthKnown ? null : length !== null && length > 0 ? `text(${length})` : 'text') : builder;
    const col: DbColumn = {
      key,
      columnName,
      builder,
      dataType,
      mode,
      enumValues,
      notNull: false,
      primaryKey: false,
      autoIncrement: false,
      hasDefault: false,
      generated: false,
      unknownModifiers: [],
      source,
    };
    const own: { primaryKeys: DbTable['primaryKeys']; uniques: DbTable['uniques']; fks: PendingFk[] } = { primaryKeys: [], uniques: [], fks: [] };
    tb.columnConstraints.set(col, own);
    for (const call of chain.calls) {
      if (call.name === 'notNull') col.notNull = true;
      else if (call.name === 'primaryKey') {
        col.primaryKey = true;
        col.notNull = true;
        const cfg = literalProps(call.args[0]);
        const ai = cfg?.get('autoIncrement');
        if (ai && unwrap(ai).kind === ts.SyntaxKind.TrueKeyword) col.autoIncrement = true;
        own.primaryKeys.push({ name: null, columns: [key], origin: 'column', source: refOf(call.node) ?? source });
      } else if (call.name === 'unique') {
        const a = call.args[0];
        const name = a === undefined ? null : stringLit(a);
        if (a !== undefined && name === null) {
          col.unknownModifiers.push('unique');
          diag('db.unsupported-modifier', 'warning', `the unique constraint name of column ${show(key)} of ${show(tb.table.variable)} is not a string literal`, a, tb, key);
        } else own.uniques.push({ name, columns: [key], origin: 'column', partial: false, source: refOf(call.node) ?? source });
      } else if (call.name === 'references') own.fks.push({ columnKey: key, fn: call.args[0], actions: call.args[1], node: call.node });
      else if (DEFAULT_MODIFIERS.has(call.name)) col.hasDefault = true;
      else if (call.name === 'generatedAlwaysAs') col.generated = true;
      else if (!IGNORED_MODIFIERS.has(call.name)) {
        col.unknownModifiers.push(call.name);
        diag('db.unsupported-modifier', 'warning', `column ${show(key)} of ${show(tb.table.variable)} calls ${show(call.name)}, which the analyzer does not know; its not-null, primary key and unique attributes are not reported`, call.node, tb, key);
      }
    }
    return col;
  };

  /** Adds the columns of `e` (object literal, const, zero-parameter helper call, builder callback, spreads). */
  const readColumns = (tb: TableBuilding, e: ts.Expression, builderParam: ts.Symbol | undefined, depth: number, into: Map<string, DbColumn | null>): boolean => {
    const x = unwrap(e);
    const fail = (why: string, at: ts.Node): false => {
      diag('db.unsupported-columns', 'warning', `the columns of ${show(tb.table.variable)} are built dynamically (${why}); only the statically declared columns are reported`, at, tb);
      return false;
    };
    if (depth > MAX_DEPTH) return fail('nested too deeply', x);
    if (ts.isObjectLiteralExpression(x)) {
      let complete = true;
      for (const p of x.properties) {
        if (ts.isPropertyAssignment(p)) {
          const k = propName(p.name);
          if (k === null) {
            complete = fail('a computed key', p);
            continue;
          }
          into.set(k, readColumn(tb, k, p.initializer, p, builderParam, depth));
          if (into.get(k) === null) complete = false;
        } else if (ts.isShorthandPropertyAssignment(p)) {
          const d = shorthandValueDeclaration(checker, p);
          const k = p.name.text;
          if (d && isConstDeclaration(d) && d.initializer) into.set(k, readColumn(tb, k, d.initializer, p, undefined, depth + 1));
          else {
            diag('db.unsupported-column', 'warning', `column ${show(k)} of ${show(tb.table.variable)} refers to a value that is not a const declaration`, p, tb, k);
            into.set(k, null);
          }
          if (into.get(k) === null) complete = false;
        } else if (ts.isSpreadAssignment(p)) {
          if (!readColumns(tb, p.expression, builderParam, depth + 1, into)) complete = false;
        } else complete = fail('a method or accessor', p);
      }
      return complete;
    }
    if (ts.isIdentifier(x)) {
      const d = declarationOf(checker, x);
      if (d && isConstDeclaration(d) && d.initializer) return readColumns(tb, d.initializer, undefined, depth + 1, into);
      return fail('a value that is not a const object', x);
    }
    if (ts.isCallExpression(x)) {
      const callee = unwrap(x.expression);
      if (!ts.isIdentifier(callee)) return fail('a call', x);
      if (x.arguments.length > 0) return fail('a function called with arguments', x);
      const d = declarationOf(checker, callee);
      let fn: ts.Node | null = null;
      if (d && ts.isFunctionDeclaration(d)) fn = d;
      else if (d && isConstDeclaration(d) && d.initializer) {
        const init = unwrap(d.initializer);
        if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) fn = init;
      }
      if (!fn || !(ts.isFunctionDeclaration(fn) || ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) || fn.parameters.length > 0)
        return fail('a function with parameters or one that cannot be found', x);
      const r = returnedExpression(fn);
      if (!r) return fail('a function whose body is not a single returned object', x);
      return readColumns(tb, r, undefined, depth + 1, into);
    }
    if ((ts.isArrowFunction(x) || ts.isFunctionExpression(x)) && depth === 0) {
      if (x.parameters.length > 1) return fail('a callback with several parameters', x);
      const p = x.parameters[0];
      let param: ts.Symbol | undefined;
      if (p) {
        if (!ts.isIdentifier(p.name)) return fail('a destructured builder parameter', p);
        param = symbolOf(checker, p.name);
      }
      const r = returnedExpression(x);
      if (!r) return fail('a callback whose body is not a single returned object', x);
      return readColumns(tb, r, param, depth + 1, into);
    }
    return fail('an expression', x);
  };

  const visitTables = (sf: ts.SourceFile): void => {
    const visit = (n: ts.Node): void => {
      if (ts.isCallExpression(n)) {
        const fn = drizzleFn(n.expression);
        const callee = unwrap(n.expression);
        // `snakeCase.table(...)` / `camelCase.table(...)`
        const casing = ts.isPropertyAccessExpression(callee) && ts.isIdentifier(callee.expression) && ts.isIdentifier(callee.name) && callee.name.text === 'table'
          ? externalBindingOf(checker, callee.expression)
          : null;
        if (fn?.module === SQLITE_CORE && fn.name === 'sqliteTable') readTable(n);
        else if ((fn?.module === SQLITE_CORE && TABLE_CREATORS.has(fn.name)) || (casing?.module === SQLITE_CORE && (casing.name === 'snakeCase' || casing.name === 'camelCase')))
          diag('db.unsupported-table', 'warning', 'a table creator with a name prefix or casing is not analyzed; its tables are not reported', n);
        else if (fn && OTHER_DIALECT.test(fn.module) && /Table(?:Creator)?$/.test(fn.name))
          diag('db.unsupported-dialect', 'warning', `${fn.module} is not analyzed (only drizzle-orm/sqlite-core); its tables are not reported`, n);
        else if (fn && RELATIONS_MODULES.has(fn.module) && fn.name === 'relations') relationCalls.push({ call: n, api: 'relations' });
        else if (fn?.module === 'drizzle-orm' && fn.name === 'defineRelations') relationCalls.push({ call: n, api: 'defineRelations' });
        else if (fn?.module === 'drizzle-orm' && fn.name === 'defineRelationsPart')
          diag('db.unsupported-relation', 'warning', 'defineRelationsPart is not analyzed; its relations are not reported', n);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  };

  const readTable = (call: ts.CallExpression): void => {
    const parent = call.parent;
    if (!ts.isVariableDeclaration(parent) || parent.initializer !== call || !ts.isIdentifier(parent.name) || !isConstDeclaration(parent)) {
      diag('db.unsupported-table', 'warning', 'sqliteTable() is not the initializer of a const declaration; the table is not reported', call);
      return;
    }
    const variable = parent.name.text;
    const [nameArg, columnsArg, extraArg] = call.arguments;
    const tableName = stringLit(nameArg);
    if (tableName === null || tableName === '') {
      diag('db.unsupported-table', 'warning', `the name of table ${show(variable)} is not a string literal; the table is not reported`, nameArg ?? call);
      return;
    }
    const source = refOf(parent);
    if (!source) return;
    const tb: TableBuilding = {
      decl: parent,
      table: {
        variable,
        exported: isExported(checker, parent),
        tableName,
        dialect: 'sqlite',
        source,
        columnsComplete: true,
        constraintsComplete: true,
        columns: [],
        primaryKeys: [],
        uniques: [],
        foreignKeys: [],
        indexes: [],
        checks: [],
      },
      pendingFks: [],
      columnConstraints: new Map(),
      extra: extraArg,
    };
    registry.set(parent, tb);
    if (!columnsArg) {
      tb.table.columnsComplete = false;
      diag('db.unsupported-columns', 'warning', `table ${show(variable)} has no column argument`, call, tb);
      return;
    }
    const into = new Map<string, DbColumn | null>();
    tb.table.columnsComplete = readColumns(tb, columnsArg, undefined, 0, into);
    // a later spread or property may replace a key (object semantics): only the remaining columns count
    for (const c of into.values()) {
      if (!c) continue;
      tb.table.columns.push(c);
      const own = tb.columnConstraints.get(c);
      if (!own) continue;
      tb.table.primaryKeys.push(...own.primaryKeys);
      tb.table.uniques.push(...own.uniques);
      tb.pendingFks.push(...own.fks);
    }
    if (!tb.table.exported)
      diag('db.table-not-exported', 'info', `table ${show(variable)} is not exported (drizzle-kit reads only exported tables)`, parent.name, tb);
  };

  for (const sf of files) visitTables(sf);

  // -------------------------------------------------------------------------------------------------------------
  // phase 2: references between tables

  const tableRef = (tb: TableBuilding): TableRef => ({ path: tb.table.source.path, variable: tb.table.variable, tableName: tb.table.tableName });

  const tableOf = (id: ts.Identifier): TableBuilding | null | undefined => {
    const d = declarationOf(checker, id);
    if (!d) return undefined; // nothing found
    return ts.isVariableDeclaration(d) ? (registry.get(d) ?? null) : null; // null: something that is not a table
  };

  /** `t.key` (own parameter) or `table.key` as a column of a known table. */
  const columnRef = (e: ts.Expression, own: { param: ts.Symbol | undefined; table: TableBuilding } | null): ColumnRefResult => {
    const x = unwrap(e);
    if (!ts.isPropertyAccessExpression(x) || !ts.isIdentifier(x.expression) || !ts.isIdentifier(x.name))
      return { ok: false, status: 'unknown', reason: 'unsupported-syntax', text: 'expression' };
    const text = `${x.expression.text}.${x.name.text}`;
    let tb: TableBuilding | null | undefined;
    if (own?.param && symbolOf(checker, x.expression) === own.param) tb = own.table;
    else tb = tableOf(x.expression);
    if (tb === undefined) return { ok: false, status: 'unresolved', reason: 'symbol-not-found', text };
    if (tb === null) return { ok: false, status: 'unknown', reason: 'unsupported-syntax', text };
    const key = x.name.text;
    if (tb.table.columns.some((c) => c.key === key)) return { ok: true, table: tb, key };
    return tb.table.columnsComplete ? { ok: false, status: 'unresolved', reason: 'symbol-not-found', text } : { ok: false, status: 'unknown', reason: 'incomplete-table', text };
  };

  const action = (tb: TableBuilding, e: ts.Expression | undefined, what: string): ReferentialAction | null => {
    if (!e) return null;
    const s = stringLit(e);
    if (s !== null && ACTIONS.has(s as ReferentialAction)) return s as ReferentialAction;
    diag('db.unsupported-constraint', 'warning', `the ${what} action of a foreign key of ${show(tb.table.variable)} is not a known string literal`, e, tb);
    return null;
  };

  const fkTarget = (refs: ColumnRefResult[]): ForeignKeyTarget => {
    const bad = refs.find((r): r is Extract<ColumnRefResult, { ok: false }> => !r.ok);
    if (bad) return bad.status === 'unresolved' ? { status: 'unresolved', reason: bad.reason, text: bad.text } : { status: 'unknown', reason: bad.reason, text: bad.text };
    const ok = refs as Extract<ColumnRefResult, { ok: true }>[];
    const first = ok[0];
    if (!first) return { status: 'unknown', reason: 'unsupported-syntax', text: 'no column' };
    if (ok.some((r) => r.table !== first.table)) return { status: 'unknown', reason: 'unsupported-syntax', text: 'columns of several tables' };
    return { status: 'resolved', table: tableRef(first.table), columns: ok.map((r) => r.key) };
  };

  for (const tb of registry.values()) {
    for (const p of tb.pendingFks) {
      const r = p.fn ? returnedExpression(unwrap(p.fn)) : null;
      const fnOk = p.fn !== undefined && (ts.isArrowFunction(unwrap(p.fn)) || ts.isFunctionExpression(unwrap(p.fn))) && (unwrap(p.fn) as ts.ArrowFunction).parameters.length === 0;
      const target: ForeignKeyTarget = r && fnOk ? fkTarget([columnRef(r, null)]) : { status: 'unknown', reason: 'unsupported-syntax', text: 'expression' };
      const acts = p.actions === undefined ? null : literalProps(p.actions);
      if (p.actions !== undefined && !acts) diag('db.unsupported-constraint', 'warning', `the actions of a foreign key of ${show(tb.table.variable)} are not an object literal`, p.actions, tb, p.columnKey);
      const fk: ForeignKeyConstraint = {
        name: null,
        columns: [p.columnKey],
        target,
        onDelete: action(tb, acts?.get('onDelete'), 'onDelete'),
        onUpdate: action(tb, acts?.get('onUpdate'), 'onUpdate'),
        origin: 'column',
        source: refOf(p.node) ?? tb.table.source,
      };
      tb.table.foreignKeys.push(fk);
      if (target.status !== 'resolved')
        diag('db.unresolved-reference', 'warning', `the foreign key of ${show(tb.table.variable)}.${show(p.columnKey)} refers to ${target.status === 'unresolved' ? 'a table or column that does not exist' : 'a target that cannot be determined statically'}`, p.node, tb, p.columnKey);
    }
    if (tb.extra) readExtra(tb, tb.extra);
  }

  function readExtra(tb: TableBuilding, e: ts.Expression): void {
    const t = tb.table;
    const failAll = (why: string, at: ts.Node) => {
      t.constraintsComplete = false;
      diag('db.unsupported-constraint', 'warning', `the extra config of ${show(t.variable)} is ${why}; its constraints are not reported`, at, tb);
    };
    const x = unwrap(e);
    if (!(ts.isArrowFunction(x) || ts.isFunctionExpression(x))) return failAll('not a callback', x);
    if (x.parameters.length > 1) return failAll('a callback with several parameters', x);
    const p0 = x.parameters[0];
    if (p0 && !ts.isIdentifier(p0.name)) return failAll('a callback with a destructured parameter', p0);
    const param = p0 && ts.isIdentifier(p0.name) ? symbolOf(checker, p0.name) : undefined;
    const body = returnedExpression(x);
    if (!body) return failAll('a callback whose body is not a single returned array', x);
    const b = unwrap(body);
    let elements: ts.Expression[];
    if (ts.isArrayLiteralExpression(b)) {
      elements = [];
      for (const el of b.elements) {
        if (ts.isSpreadElement(el) || ts.isOmittedExpression(el)) {
          failAll('built with a spread', el);
          continue;
        }
        elements.push(el);
      }
    } else if (ts.isObjectLiteralExpression(b)) {
      const props = literalProps(b);
      if (!props) return failAll('an object with spreads or computed keys', b);
      elements = [...props.values()];
    } else return failAll('not an array or object literal', b);

    const own = { param, table: tb };
    const ownCols = (list: readonly ts.Expression[], what: string, at: ts.Node): string[] | null => {
      const keys: string[] = [];
      for (const el of list) {
        const r = columnRef(el, own);
        if (!r.ok || r.table !== tb) {
          t.constraintsComplete = false;
          diag('db.unsupported-constraint', 'warning', `a column of a ${what} of ${show(t.variable)} is not a column of the table; the constraint is not reported`, el, tb);
          return null;
        }
        keys.push(r.key);
      }
      if (!keys.length) {
        t.constraintsComplete = false;
        diag('db.unsupported-constraint', 'warning', `a ${what} of ${show(t.variable)} has no columns`, at, tb);
        return null;
      }
      return keys;
    };
    const arrayOf = (v: ts.Expression | undefined): readonly ts.Expression[] | null => {
      if (!v) return null;
      const a = unwrap(v);
      return ts.isArrayLiteralExpression(a) && a.elements.every((el) => !ts.isSpreadElement(el)) ? a.elements : null;
    };
    const unsupported = (at: ts.Node, why: string) => {
      t.constraintsComplete = false;
      diag('db.unsupported-constraint', 'warning', `a constraint of ${show(t.variable)} is ${why}; it is not reported`, at, tb);
    };

    for (const el of elements) {
      const chain = chainOf(el);
      if (!chain || chain.fn.module !== SQLITE_CORE) {
        unsupported(el, 'not a sqlite-core constraint call');
        continue;
      }
      const src = refOf(el) ?? t.source;
      const methods = chain.calls.map((c) => c.name);
      const nameLit = (a: ts.Expression | undefined): { ok: boolean; name: string | null } => (a === undefined ? { ok: true, name: null } : { ok: stringLit(a) !== null, name: stringLit(a) });
      switch (chain.fn.name) {
        case 'primaryKey': {
          if (methods.length) {
            unsupported(el, 'a primary key with unknown methods');
            break;
          }
          const a0 = chain.base.arguments[0];
          const props = a0 && ts.isObjectLiteralExpression(unwrap(a0)) ? literalProps(a0) : null;
          if (a0 && ts.isObjectLiteralExpression(unwrap(a0))) {
            const cols = arrayOf(props?.get('columns'));
            const n = nameLit(props?.get('name'));
            if (!props || !cols || !n.ok) {
              unsupported(el, 'a primary key whose columns or name are not literals');
              break;
            }
            const keys = ownCols(cols, 'primary key', el);
            if (keys) t.primaryKeys.push({ name: n.name, columns: keys, origin: 'table', source: src });
          } else {
            const keys = ownCols(chain.base.arguments, 'primary key', el);
            if (keys) t.primaryKeys.push({ name: null, columns: keys, origin: 'table', source: src });
          }
          break;
        }
        case 'foreignKey': {
          let cfg = chain.base.arguments[0];
          if (cfg && (ts.isArrowFunction(unwrap(cfg)) || ts.isFunctionExpression(unwrap(cfg)))) cfg = returnedExpression(unwrap(cfg)) ?? undefined;
          const props = literalProps(cfg);
          const cols = arrayOf(props?.get('columns'));
          const fcols = arrayOf(props?.get('foreignColumns'));
          const n = nameLit(props?.get('name'));
          if (!props || !cols || !fcols || !n.ok || methods.some((m) => m !== 'onDelete' && m !== 'onUpdate')) {
            unsupported(el, 'a foreign key whose columns, name or methods are not supported');
            break;
          }
          const keys = ownCols(cols, 'foreign key', el);
          if (!keys) break;
          let target = fkTarget(fcols.map((c) => columnRef(c, own)));
          if (target.status === 'resolved' && target.columns.length !== keys.length) target = { status: 'unknown', reason: 'unsupported-syntax', text: 'column count mismatch' };
          const callArg = (m: string) => chain.calls.filter((c) => c.name === m).at(-1)?.args[0];
          t.foreignKeys.push({
            name: n.name,
            columns: keys,
            target,
            onDelete: action(tb, callArg('onDelete'), 'onDelete'),
            onUpdate: action(tb, callArg('onUpdate'), 'onUpdate'),
            origin: 'table',
            source: src,
          });
          if (target.status !== 'resolved')
            diag('db.unresolved-reference', 'warning', `a foreign key of ${show(t.variable)} refers to ${target.status === 'unresolved' ? 'a table or column that does not exist' : 'a target that cannot be determined statically'}`, el, tb);
          break;
        }
        case 'unique': {
          const n = nameLit(chain.base.arguments[0]);
          const on = chain.calls[0];
          if (!n.ok || methods.length !== 1 || !on || on.name !== 'on') {
            unsupported(el, 'a unique constraint that is not unique(name?).on(columns)');
            break;
          }
          const keys = ownCols(on.args, 'unique constraint', el);
          if (keys) t.uniques.push({ name: n.name, columns: keys, origin: 'table', partial: false, source: src });
          break;
        }
        case 'index':
        case 'uniqueIndex': {
          const n = nameLit(chain.base.arguments[0]);
          const on = chain.calls[0];
          const rest = chain.calls.slice(1).map((c) => c.name);
          if (!n.ok || !on || on.name !== 'on' || rest.some((m) => m !== 'where')) {
            unsupported(el, 'an index that is not index(name).on(columns).where(...)');
            break;
          }
          const partial = rest.includes('where');
          const refs = on.args.map((a) => columnRef(a, own));
          const allCols = refs.every((r) => r.ok && r.table === tb);
          const keys = allCols ? refs.map((r) => (r as Extract<ColumnRefResult, { ok: true }>).key) : null;
          if (!allCols && refs.some((r) => r.ok && r.table !== tb)) {
            unsupported(el, 'an index on columns of another table');
            break;
          }
          const unique = chain.fn.name === 'uniqueIndex';
          t.indexes.push({ name: n.name, columns: keys, unique, partial, source: src });
          if (unique && keys) t.uniques.push({ name: n.name, columns: keys, origin: 'unique-index', partial, source: src });
          else if (unique) {
            t.constraintsComplete = false;
            diag('db.unsupported-constraint', 'warning', `a unique index of ${show(t.variable)} has an expression; its columns are not reported`, el, tb);
          }
          break;
        }
        case 'check': {
          const n = nameLit(chain.base.arguments[0]);
          t.checks.push({ name: n.name, source: src });
          break;
        }
        default:
          unsupported(el, `a call of ${show(chain.fn.name)}`);
      }
    }
  }

  // -------------------------------------------------------------------------------------------------------------
  // phase 3: relations

  const relations: DbRelation[] = [];
  const fkBacks = (owner: TableBuilding, target: TableBuilding, fields: string[], refs: string[]): boolean | null => {
    const same = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i]);
    const found = owner.table.foreignKeys.some(
      (fk) => fk.target.status === 'resolved' && fk.target.table.path === target.table.source.path && fk.target.table.variable === target.table.variable && same(fk.columns, fields) && same(fk.target.columns, refs),
    );
    if (found) return true;
    const unknownFk = owner.table.foreignKeys.some((fk) => fk.target.status === 'unknown');
    return owner.table.columnsComplete && owner.table.constraintsComplete && !unknownFk ? false : null;
  };

  const pushRelation = (api: DbRelation['api'], owner: TableBuilding, key: string, kind: 'one' | 'many', target: TableBuilding | null, relationName: string | null, fields: string[] | null, references: string[] | null, at: ts.Node) => {
    const source = refOf(at);
    if (!source) return;
    relations.push({
      api,
      owner: tableRef(owner),
      key,
      relationKind: kind,
      target: target ? tableRef(target) : null,
      relationName,
      fields,
      references,
      physicalForeignKey: kind === 'one' && target && fields && references ? fkBacks(owner, target, fields, references) : null,
      source,
    });
  };

  const readLegacy = (call: ts.CallExpression): void => {
    const [tableArg, cb] = call.arguments;
    const tableId = tableArg ? unwrap(tableArg) : undefined;
    const owner = tableId && ts.isIdentifier(tableId) ? tableOf(tableId) : null;
    const fail = (why: string, at: ts.Node) => diag('db.unsupported-relation', 'warning', `relations() ${why}; its relations are not reported`, at, owner ?? null);
    if (!owner) return fail('is not called with a known table', tableArg ?? call);
    const fn = cb ? unwrap(cb) : undefined;
    if (!fn || !(ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) || fn.parameters.length !== 1) return fail('has no helper callback', cb ?? call);
    const p = fn.parameters[0] as ts.ParameterDeclaration;
    const helpers = new Map<ts.Symbol, 'one' | 'many'>();
    let helperParam: ts.Symbol | undefined;
    if (ts.isObjectBindingPattern(p.name)) {
      for (const be of p.name.elements) {
        const prop = be.propertyName ? propName(be.propertyName) : ts.isIdentifier(be.name) ? be.name.text : null;
        const sym = ts.isIdentifier(be.name) ? symbolOf(checker, be.name) : undefined;
        if (sym && (prop === 'one' || prop === 'many')) helpers.set(sym, prop);
      }
    } else if (ts.isIdentifier(p.name)) helperParam = symbolOf(checker, p.name);
    const body = returnedExpression(fn);
    const obj = body ? unwrap(body) : undefined;
    if (!obj || !ts.isObjectLiteralExpression(obj)) return fail('does not return an object literal', fn);
    for (const prop of obj.properties) {
      const key = ts.isPropertyAssignment(prop) ? propName(prop.name) : null;
      if (!ts.isPropertyAssignment(prop) || key === null) {
        fail('has a property that is not a literal key', prop);
        continue;
      }
      const v = unwrap(prop.initializer);
      let kind: 'one' | 'many' | undefined;
      if (ts.isCallExpression(v)) {
        const c = unwrap(v.expression);
        if (ts.isIdentifier(c)) {
          const s = symbolOf(checker, c);
          kind = s ? helpers.get(s) : undefined;
        } else if (ts.isPropertyAccessExpression(c) && ts.isIdentifier(c.expression) && helperParam && symbolOf(checker, c.expression) === helperParam && (c.name.text === 'one' || c.name.text === 'many'))
          kind = c.name.text;
      }
      if (!kind || !ts.isCallExpression(v)) {
        fail(`has relation ${show(key)} that is not one(...) or many(...)`, prop);
        continue;
      }
      const [tArg, cfgArg] = v.arguments;
      const tId = tArg ? unwrap(tArg) : undefined;
      const target = tId && ts.isIdentifier(tId) ? (tableOf(tId) ?? null) : null;
      if (!target) diag('db.unsupported-relation', 'warning', `the target of relation ${show(key)} of ${show(owner.table.variable)} is not a known table`, tArg ?? v, owner);
      let fields: string[] | null = null;
      let references: string[] | null = null;
      let relationName: string | null = null;
      if (cfgArg) {
        const props = literalProps(cfgArg);
        if (!props) diag('db.unsupported-relation', 'warning', `the config of relation ${show(key)} of ${show(owner.table.variable)} is not an object literal`, cfgArg, owner);
        else {
          const rn = props.get('relationName');
          relationName = stringLit(rn);
          const f = props.get('fields');
          const r = props.get('references');
          if (f && r) {
            const fa = unwrap(f);
            const ra = unwrap(r);
            const fr = ts.isArrayLiteralExpression(fa) ? fa.elements.map((el) => columnRef(el, null)) : null;
            const rr = ts.isArrayLiteralExpression(ra) ? ra.elements.map((el) => columnRef(el, null)) : null;
            if (fr && rr && fr.every((x) => x.ok && x.table === owner) && target && rr.every((x) => x.ok && x.table === target)) {
              fields = fr.map((x) => (x as Extract<ColumnRefResult, { ok: true }>).key);
              references = rr.map((x) => (x as Extract<ColumnRefResult, { ok: true }>).key);
            } else diag('db.unsupported-relation', 'warning', `the fields or references of relation ${show(key)} of ${show(owner.table.variable)} are not columns of the two tables`, cfgArg, owner);
          }
        }
      }
      pushRelation('relations', owner, key, kind, target, relationName, fields, references, prop);
    }
  };

  const readDefine = (call: ts.CallExpression): void => {
    const [schemaArg, cb] = call.arguments;
    const fail = (why: string, at: ts.Node) => diag('db.unsupported-relation', 'warning', `defineRelations() ${why}; its relations are not reported`, at);
    if (!schemaArg) return fail('has no schema argument', call);
    // schema key -> table
    const schema = new Map<string, TableBuilding>();
    const addNs = (id: ts.Identifier): boolean => {
      const ex = namespaceExports(checker, id);
      if (!ex) return false;
      for (const [name, d] of ex) if (ts.isVariableDeclaration(d) && registry.has(d)) schema.set(name, registry.get(d) as TableBuilding);
      return true;
    };
    const s = unwrap(schemaArg);
    if (ts.isIdentifier(s)) {
      if (!addNs(s)) return fail('is not called with a namespace import or an object literal', s);
    } else if (ts.isObjectLiteralExpression(s)) {
      for (const p of s.properties) {
        if (ts.isShorthandPropertyAssignment(p)) {
          const d = shorthandValueDeclaration(checker, p);
          if (d && ts.isVariableDeclaration(d) && registry.has(d)) schema.set(p.name.text, registry.get(d) as TableBuilding);
        } else if (ts.isPropertyAssignment(p) && propName(p.name) !== null && ts.isIdentifier(unwrap(p.initializer))) {
          const d = declarationOf(checker, unwrap(p.initializer) as ts.Identifier);
          if (d && ts.isVariableDeclaration(d) && registry.has(d)) schema.set(propName(p.name) as string, registry.get(d) as TableBuilding);
        } else if (ts.isSpreadAssignment(p) && ts.isIdentifier(unwrap(p.expression))) {
          if (!addNs(unwrap(p.expression) as ts.Identifier)) fail('has a spread that is not a namespace import', p);
        } else fail('has a schema entry that is not a table reference', p);
      }
    } else return fail('is not called with a namespace import or an object literal', s);

    const fn = cb ? unwrap(cb) : undefined;
    if (!fn || !(ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) || fn.parameters.length !== 1 || !ts.isIdentifier((fn.parameters[0] as ts.ParameterDeclaration).name))
      return fail('has no relations callback', cb ?? call);
    const r = symbolOf(checker, (fn.parameters[0] as ts.ParameterDeclaration).name as ts.Identifier);
    const body = returnedExpression(fn);
    const obj = body ? unwrap(body) : undefined;
    if (!obj || !ts.isObjectLiteralExpression(obj)) return fail('does not return an object literal', fn);
    /** `r.<table>.<column>` -> [tableKey, columnKey] */
    const rCol = (e: ts.Expression): [string, string] | null => {
      const x = unwrap(e);
      if (!ts.isPropertyAccessExpression(x) || !ts.isPropertyAccessExpression(x.expression) || !ts.isIdentifier(x.expression.expression)) return null;
      if (symbolOf(checker, x.expression.expression) !== r) return null;
      return [x.expression.name.text, x.name.text];
    };
    const rCols = (e: ts.Expression | undefined): [string, string][] | null => {
      if (!e) return null;
      const x = unwrap(e);
      const list = ts.isArrayLiteralExpression(x) ? [...x.elements] : [x];
      const out = list.map(rCol);
      return out.every((c): c is [string, string] => c !== null) ? out : null;
    };
    for (const tp of obj.properties) {
      const tableKey = ts.isPropertyAssignment(tp) ? propName(tp.name) : null;
      const owner = tableKey !== null ? schema.get(tableKey) : undefined;
      if (!ts.isPropertyAssignment(tp) || !owner) {
        fail('has an entry that is not a table of the schema', tp);
        continue;
      }
      const rels = unwrap(tp.initializer);
      if (!ts.isObjectLiteralExpression(rels)) {
        fail(`has relations of ${show(tableKey ?? '')} that are not an object literal`, rels);
        continue;
      }
      for (const prop of rels.properties) {
        /** `r.one.<target>(cfg?)` / `r.many.<target>(cfg?)` */
        const parse = (): { key: string; v: ts.CallExpression; target: ts.MemberName; kind: 'one' | 'many' } | null => {
          if (!ts.isPropertyAssignment(prop)) return null;
          const key = propName(prop.name);
          const v = unwrap(prop.initializer);
          if (key === null || !ts.isCallExpression(v)) return null;
          const c = unwrap(v.expression);
          if (!ts.isPropertyAccessExpression(c)) return null;
          const k = unwrap(c.expression);
          if (!ts.isPropertyAccessExpression(k) || !ts.isIdentifier(k.expression) || symbolOf(checker, k.expression) !== r) return null;
          const kind = k.name.text;
          return kind === 'one' || kind === 'many' ? { key, v, target: c.name, kind } : null;
        };
        const parsed = parse();
        if (!parsed) {
          diag('db.unsupported-relation', 'warning', `a relation of ${show(owner.table.variable)} is not r.one.<table>(...) or r.many.<table>(...)`, prop, owner);
          continue;
        }
        const { key, v, kind } = parsed;
        const c = { name: parsed.target };
        const target = schema.get(c.name.text) ?? null;
        if (!target) diag('db.unsupported-relation', 'warning', `the target of relation ${show(key)} of ${show(owner.table.variable)} is not a table of the schema`, c.name, owner);
        let fields: string[] | null = null;
        let references: string[] | null = null;
        let relationName: string | null = null;
        const cfgArg = v.arguments[0];
        if (cfgArg) {
          const props = literalProps(cfgArg);
          if (!props) diag('db.unsupported-relation', 'warning', `the config of relation ${show(key)} of ${show(owner.table.variable)} is not an object literal`, cfgArg, owner);
          else {
            relationName = stringLit(props.get('alias'));
            const from = props.get('from');
            const to = props.get('to');
            if (from || to) {
              const f = rCols(from);
              const t = rCols(to);
              const fromOwner = f?.every(([tk, ck]) => schema.get(tk) === owner && owner.table.columns.some((col) => col.key === ck));
              const toTarget = target && t?.every(([tk, ck]) => schema.get(tk) === target && target.table.columns.some((col) => col.key === ck));
              if (f && t && fromOwner && toTarget) {
                fields = f.map(([, ck]) => ck);
                references = t.map(([, ck]) => ck);
              } else diag('db.unsupported-relation', 'warning', `the from or to of relation ${show(key)} of ${show(owner.table.variable)} are not columns of the two tables (through() and expressions are not analyzed)`, cfgArg, owner);
            }
          }
        }
        pushRelation('defineRelations', owner, key, kind, target, relationName, fields, references, prop);
      }
    }
  };

  for (const { call, api } of relationCalls) (api === 'relations' ? readLegacy : readDefine)(call);

  return { tables: [...registry.values()].map((t) => t.table), relations, diagnostics };
}
