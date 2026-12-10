// The schema report of the Drizzle analyzer (E14-01, ADR-008). It records what the declarations say, constraint by
// constraint (composite keys keep their column order), and what could not be read (`complete: false` plus a
// diagnostic). Nothing is guessed: a value that is not a literal of a supported form is reported, never filled in.

export interface SourceRange {
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
}

/** A place in a project file (project-relative POSIX path, 1-based lines and columns). */
export interface SourceRef {
  path: string;
  range: SourceRange;
}

/** A table declaration: `<variable> = sqliteTable(...)` in `path`. */
export interface TableRef {
  path: string;
  variable: string;
  tableName: string;
}

export type ColumnBuilder = 'integer' | 'text' | 'real' | 'numeric' | 'blob';

export interface DbColumn {
  /** the property key in the table's column object (TypeScript name) */
  key: string;
  /** the SQL column name: the literal first argument, or the key when the name is omitted (sqliteTable has no casing) */
  columnName: string;
  builder: ColumnBuilder;
  /** the SQL type drizzle-orm 1.0.0-rc.6 emits for the builder (`getSQLType()`); null when it depends on a non-literal */
  dataType: string | null;
  /** the literal `mode` option (`boolean`, `timestamp`, `json`, ...), null when absent */
  mode: string | null;
  /** the literal `enum` values of `text({ enum })`, null when absent */
  enumValues: string[] | null;
  /** `.notNull()` or `.primaryKey()` (drizzle's primaryKey() also sets notNull) */
  notNull: boolean;
  /** column-level `.primaryKey()` */
  primaryKey: boolean;
  autoIncrement: boolean;
  /** `.default()`, `.$default()` or `.$defaultFn()` */
  hasDefault: boolean;
  generated: boolean;
  /** chain methods that the analyzer does not know; when non-empty, notNull/primaryKey/unique are not trusted */
  unknownModifiers: string[];
  source: SourceRef;
}

export interface PrimaryKeyConstraint {
  /** the explicit name, null when drizzle derives it */
  name: string | null;
  /** column keys in declaration order */
  columns: string[];
  origin: 'column' | 'table';
  source: SourceRef;
}

export interface UniqueConstraint {
  name: string | null;
  columns: string[];
  /** `.unique()` on a column, `unique().on(...)` in the extra config, or `uniqueIndex().on(...)` */
  origin: 'column' | 'table' | 'unique-index';
  /** a unique index with `.where(...)` (only part of the rows are unique) */
  partial: boolean;
  source: SourceRef;
}

export interface IndexDecl {
  name: string | null;
  /** column keys; null when an indexed element is an expression */
  columns: string[] | null;
  unique: boolean;
  partial: boolean;
  source: SourceRef;
}

export type ReferentialAction = 'cascade' | 'restrict' | 'no action' | 'set null' | 'set default';

export type ForeignKeyTarget =
  | { status: 'resolved'; table: TableRef; columns: string[] }
  /** the referenced table or column cannot be determined statically (unsupported expression, incomplete table) */
  | { status: 'unknown'; reason: 'unsupported-syntax' | 'incomplete-table'; text: string }
  /** the reference names nothing the analyzer can find (no such table or column) */
  | { status: 'unresolved'; reason: 'symbol-not-found'; text: string };

export interface ForeignKeyConstraint {
  name: string | null;
  /** local column keys, in the order of the declaration (paired with target.columns by position) */
  columns: string[];
  target: ForeignKeyTarget;
  onDelete: ReferentialAction | null;
  onUpdate: ReferentialAction | null;
  origin: 'column' | 'table';
  source: SourceRef;
}

export interface DbTable {
  variable: string;
  /** exported from its module (drizzle-kit only reads exported tables) */
  exported: boolean;
  tableName: string;
  dialect: 'sqlite';
  source: SourceRef;
  /** false when a part of the column object could not be read (the listed columns are still exact) */
  columnsComplete: boolean;
  /** false when a part of the extra config (third argument) could not be read */
  constraintsComplete: boolean;
  columns: DbColumn[];
  /** the column-level and table-level primary keys, in declaration order (more than one is a schema error) */
  primaryKeys: PrimaryKeyConstraint[];
  uniques: UniqueConstraint[];
  foreignKeys: ForeignKeyConstraint[];
  indexes: IndexDecl[];
  checks: { name: string | null; source: SourceRef }[];
}

/** A logical relation (`relations()` of drizzle-orm/_relations, or `defineRelations()` of drizzle-orm 1.0). */
export interface DbRelation {
  api: 'relations' | 'defineRelations';
  owner: TableRef;
  /** the property key of the relation (`posts`, `author`) */
  key: string;
  relationKind: 'one' | 'many';
  /** null when the target could not be determined statically */
  target: TableRef | null;
  /** `relationName` (relations) or `alias` (defineRelations) when given as a literal */
  relationName: string | null;
  /** owner column keys (`fields` / `from`), null when not given */
  fields: string[] | null;
  /** target column keys (`references` / `to`), null when not given */
  references: string[] | null;
  /**
   * Whether a declared foreign key backs this relation: the owner has an FK from `fields` to `references` of the
   * target. null when it cannot be told (no fields, unknown target, incomplete constraints).
   */
  physicalForeignKey: boolean | null;
  source: SourceRef;
}

export type DbDiagnosticCode =
  | 'parse-error'
  | 'file-skipped'
  | 'revision-partial'
  | 'db.unsupported-table'
  | 'db.unsupported-dialect'
  | 'db.unsupported-columns'
  | 'db.unsupported-column'
  | 'db.unsupported-modifier'
  | 'db.unsupported-constraint'
  | 'db.unsupported-relation'
  | 'db.unresolved-reference'
  | 'db.duplicate-table-name'
  | 'db.table-not-exported'
  | 'db.contract-gap';

export interface DbDiagnostic {
  code: DbDiagnosticCode;
  severity: 'info' | 'warning' | 'error';
  message: string;
  source: SourceRef | null;
  /** the table (and column key) the diagnostic is about, when known */
  table: { path: string; variable: string } | null;
  column: string | null;
}

export interface ExtractedFile {
  path: string;
  status: 'analyzed' | 'failed' | 'skipped';
  reason: 'parse-error' | 'huge' | 'symlink' | 'binary' | 'unreadable' | null;
  lineCount: number | null;
  error: { range: SourceRange; message: string } | null;
}

export interface DbSchemaReport {
  revision: string;
  revisionPartial: boolean;
  /**
   * true when a file that imports drizzle-orm has syntax errors: the schema cannot be known, so no table is
   * reported (the graph is `failed`, the Studio keeps the last good result).
   */
  failed: boolean;
  files: ExtractedFile[];
  tables: DbTable[];
  relations: DbRelation[];
  diagnostics: DbDiagnostic[];
}
