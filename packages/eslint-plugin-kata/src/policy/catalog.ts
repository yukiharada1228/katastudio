// The db-policy rules (ADR-019). Each one is an ESLint rule of this plugin; registered under the plugin namespace
// `db-policy` (configs.dbPolicy), the full rule id is `db-policy/<name>`, the id the exception registry names.

export const RULE_NAMES = [
  'driver-import',
  'd1-binding-access',
  'd1-binding-escape',
  'db-forbidden-member',
  'composition-query',
  'sql-helper',
  'sql-escape',
  'sql-layer',
  'sql-statement',
  'sql-forbidden-token',
  'sql-unsupported-function',
  'sql-bare-identifier',
  'sql-db-clock',
  'sql-replaceable',
  'sql-interpolation',
  'unresolved',
] as const;

export type RuleName = (typeof RULE_NAMES)[number];

/** The plugin namespace that configs.dbPolicy registers: rule ids are `db-policy/<name>`. */
export const NAMESPACE = 'db-policy';

export const RULE_DOCS: Readonly<Record<RuleName, string>> = {
  'driver-import': 'No database driver (node:sqlite, better-sqlite3, pg, …) and no drizzle-orm driver entry; drizzle-orm/d1 only in the composition root (ADR-019 D-2 (e)). Every loader with a string-literal specifier is checked.',
  'd1-binding-access': 'No member access or destructuring on a D1 binding (D1Database, D1DatabaseSession, D1PreparedStatement) (ADR-019 D-2 (a)).',
  'd1-binding-escape': 'A D1 binding may only be passed to drizzle() in the composition root (ADR-019 D-2 (a)). Never excepted.',
  'db-forbidden-member': 'Drizzle database members are allow-listed: select, selectDistinct, insert, update, delete, with, $with, $count, query, batch (ADR-019 D-2 (b)).',
  'composition-query': 'The composition root injects bindings only: no member of the Drizzle database and no drizzle-orm import other than drizzle-orm/d1 (ADR-019, E29-01 addendum (4)).',
  'sql-helper': 'sql.raw, sql.identifier, sql.join, sql.empty, sql.fromList, sql.comment, name(), .getSQL() and SQL .append() are forbidden; sql.placeholder and sql.param are allowed (ADR-019 D-2 (c)).',
  'sql-escape': 'The sql tag is used only as a template tag: no aliasing, calling or passing it, no new SQL()/Name()/StringChunk() (ADR-019 D-2 (c), (d)). Never excepted.',
  'sql-layer': 'sql fragments only in persistence adapters and Drizzle schema files (ADR-019 D-3). Never excepted.',
  'sql-statement': 'Statement and clause keywords (SELECT, FROM, WHERE, …) and AS outside CAST are not allowed in an sql fragment (ADR-019 D-3).',
  'sql-forbidden-token': 'Forbidden tokens in an sql fragment: ; -- /* " ` [ ] ? : @ $ . and any backslash escape in the source (ADR-019 D-3).',
  'sql-unsupported-function': 'Only the ADR-019 D-3 function allowlist may be called in an sql fragment.',
  'sql-bare-identifier': 'No bare identifier in an sql fragment: interpolate the Drizzle column (ADR-019 D-3).',
  'sql-db-clock': "No 'now', 'localtime' or 'utc' outside Drizzle schema defaults: bind the time from the Clock port (ADR-019 D-4).",
  'sql-replaceable': 'An sql fragment that is neither form E nor form K has a Drizzle builder or operator (ADR-019 D-3). Never excepted.',
  'sql-interpolation': 'An sql interpolation must be a column, SQL, placeholder or primitive value (ADR-019 D-3).',
  unresolved: 'What cannot be resolved statically is reported and never passes: a database or binding flowing into a type other than its own (a cast, an annotation, an assignment, a return type, a property, a literal, a spread), a database passed to a non-database parameter, computed keys, rest destructuring, non-literal loaders, eval/new Function, a file without type information (ADR-019 D-6). Never excepted.',
};

/** Rules that no exception can waive (ADR-019 D-5). */
export const NON_EXCEPTABLE_RULES: ReadonlySet<RuleName> = new Set(['unresolved', 'sql-escape', 'sql-replaceable', 'sql-layer', 'd1-binding-escape']);
/** APIs that no exception can waive (ADR-019 D-5). */
export const NON_EXCEPTABLE_APIS: ReadonlySet<string> = new Set(['db.transaction', 'sql.raw', 'db.$client']);

/** Members of a Drizzle database that application code may use (deny by default, ADR-019 D-2 (b)). */
export const DB_ALLOWED_MEMBERS: ReadonlySet<string> = new Set([
  'select', 'selectDistinct', 'insert', 'update', 'delete', 'with', '$with', '$count', 'query', 'batch',
]);
/** drizzle-orm entries application code may import; drizzle-orm/d1 is the composition root's (ADR-019 D-2 (e)). */
export const DRIZZLE_ALLOWED_ENTRIES: ReadonlySet<string> = new Set(['drizzle-orm', 'drizzle-orm/sqlite-core']);
export const DRIZZLE_COMPOSITION_ENTRY = 'drizzle-orm/d1';
/**
 * Database drivers (ADR-019 D-2 (e)). A bare name or any subpath. Superset of the starter's interim DRIVER_PATTERNS
 * (packages/starter/eslint.config.js, E29-01).
 */
export const DRIVER_MODULES: readonly string[] = [
  'node:sqlite', 'sqlite', 'sqlite3', 'better-sqlite3', 'bun:sqlite', '@libsql/client', '@miniflare/d1', 'miniflare',
  'pg', 'postgres', 'mysql2', '@neondatabase/serverless', 'wrangler',
];
/** sql namespace members that are allowed (ADR-019 D-2 (c)). */
export const SQL_NAMESPACE_ALLOWED: ReadonlySet<string> = new Set(['placeholder', 'param']);
/** drizzle-orm members that turn a builder/table/subquery into SQL or concatenate SQL chunks (ADR-019 D-2 (c)). */
export const SQL_CONVERTING_MEMBERS: ReadonlySet<string> = new Set(['getSQL', 'append']);
