// The report of the Python / OpenAPI analyzer (E16-02, design §10.3, ADR-009). It records what explicit
// declarations say: Python import statements (CPython `ast`), the operations and schemas of a committed openapi.json,
// and the operations and schemas a generated TypeScript client declares. Nothing is guessed: what cannot be read is
// reported (a failed file, an unknown edge, a diagnostic), never filled in.

export interface SourceRange {
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
}

/** A place in a project file (project-relative POSIX path, 1-based lines and UTF-16 columns). */
export interface SourceRef {
  path: string;
  range: SourceRange;
}

export type FileRole = 'python' | 'openapi' | 'client' | 'python-project';
export type FileStatus = 'analyzed' | 'failed' | 'skipped';

export interface AnalyzedFile {
  path: string;
  role: FileRole;
  status: FileStatus;
  /** why a file is not analyzed: parse-error, interpreter-unavailable, huge, binary, unreadable, symlink */
  reason: string | null;
  lineCount: number | null;
}

/** Where an import statement leads. */
export type ImportTarget =
  | { status: 'resolved'; kind: 'file'; path: string }
  | { status: 'resolved'; kind: 'external'; packageName: string }
  | { status: 'ambiguous'; candidates: string[] }
  /** module-not-found: a local package / relative import that has no such module; package-not-installed: not local,
   *  not standard library and no distribution of that name in the project's uv.lock */
  | { status: 'unresolved'; reason: 'module-not-found' | 'package-not-installed' }
  /** dynamic-expression: importlib.import_module / __import__ / runpy; unsupported-syntax: a namespace package;
   *  limit-exceeded: the module could be in a part of the project that was not enumerated (an unreadable directory,
   *  a symlink, the file limit, a name that cannot be shown), so "not found" would be a guess */
  | { status: 'unknown'; reason: 'dynamic-expression' | 'unsupported-syntax' | 'limit-exceeded' };

export interface PythonImport {
  /** the importing file */
  path: string;
  /** the module as written (`app.compute`, `.models`, `..`, `.models.x` for a submodule named in `from . import`) */
  specifier: string | null;
  /** import: `import a.b`; from: `from a import b`; submodule: a name of `from a import b` that is a module; dynamic */
  form: 'import' | 'from' | 'submodule' | 'dynamic';
  /** under `if TYPE_CHECKING:` */
  typeOnly: boolean;
  /** dynamic imports: the function called (`importlib.import_module`) */
  callee: string | null;
  target: ImportTarget;
  source: SourceRef;
}

/** An import of a standard-library module: not an edge (graph schemaVersion 1 has no node for it), listed here. */
export interface StdlibImport {
  path: string;
  module: string;
  source: SourceRef;
}

export type HttpMethod = 'GET' | 'HEAD' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' | 'OPTIONS' | 'TRACE';

export interface HttpOperation {
  method: HttpMethod;
  /** the OpenAPI path as written (`/v1/summary`, `/items/{id}`) */
  pattern: string;
  operationId: string | null;
  source: SourceRef;
}

/** Property names of an object schema and whether each is required. */
export interface SchemaShape {
  name: string;
  /** null: the schema is not a plain object with `properties` (or the client type is not a type literal) */
  properties: { name: string; required: boolean }[] | null;
  source: SourceRef;
}

export interface Correspondence {
  method: HttpMethod;
  pattern: string;
  client: string;
  status: 'matched' | 'only-in-openapi' | 'only-in-client';
  openapi: SourceRef | null;
  declaration: SourceRef | null;
}

export interface ContractReport {
  /** project path of the committed openapi.json */
  openapi: string;
  /** project paths of the generated TypeScript clients checked against it */
  clients: string[];
  /** false when the openapi.json could not be read (invalid JSON, not OpenAPI 3.x) */
  readable: boolean;
  operations: HttpOperation[];
  schemas: SchemaShape[];
  clientOperations: (HttpOperation & { client: string })[];
  clientSchemas: (SchemaShape & { client: string })[];
  correspondences: Correspondence[];
}

export type DiagnosticCode =
  | 'parse-error'
  | 'file-skipped'
  | 'enumeration-incomplete'
  | 'revision-partial'
  | 'python.no-target'
  | 'python.interpreter-unavailable'
  | 'python.version-differs'
  | 'python.stdlib-imports'
  | 'contract.file-missing'
  | 'contract.openapi-invalid'
  | 'contract.openapi-unsupported'
  | 'contract.client-parse-error'
  | 'contract.client-unrecognized'
  | 'contract.no-client'
  | 'contract.gap'
  | 'contract.operation-not-in-openapi'
  | 'contract.operation-not-in-client'
  | 'contract.operation-id-mismatch'
  | 'contract.schema-not-in-client'
  | 'contract.schema-not-in-openapi'
  | 'contract.schema-mismatch';

export interface PythonDiagnostic {
  code: DiagnosticCode;
  severity: 'info' | 'warning' | 'error';
  message: string;
  source: SourceRef | null;
  /** for contract diagnostics: the operation (`POST /v1/summary`), so the graph can relate the route node */
  operation: { openapi: string; method: HttpMethod; pattern: string } | null;
}

export interface PythonReport {
  revision: string;
  revisionPartial: boolean;
  /** the parser: CPython major.minor whose `ast` read the files, null when no Python file was parsed */
  parser: string | null;
  files: AnalyzedFile[];
  /** project paths of the Python project roots (directories with pyproject.toml; '' for the project root) */
  pythonRoots: string[];
  imports: PythonImport[];
  stdlibImports: StdlibImport[];
  contracts: ContractReport[];
  diagnostics: PythonDiagnostic[];
}
