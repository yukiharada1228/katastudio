// Data structures of the two stages (E16-01):
//   (1) extraction: files and import edges (file -> file / external package), runtime or type-only, with a
//       resolution status. It knows nothing about rules.
//   (2) evaluation: a pure function from (rules, extraction) to a report of classifications and diagnostics.
// Every path is a project-relative POSIX path (graph-contract `RelPathSchema`); no absolute path, file content or
// environment value is ever part of an output.
import type { DependencyEdgeKind, RuleId } from '@katastudio/graph-contract';

/** 1-based lines and columns. `end` is exclusive (the column just after the last character). */
export interface SourceRange {
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
}

/**
 * Where an import goes when it is resolved:
 * - `file`: a file of the project (relative specifier, tsconfig `paths` alias, workspace package inside the root)
 * - `external`: a package by the package name of the specifier (`hono/body-limit` -> `hono`), or a `node:` builtin
 *   (`node:fs/promises`). `installed` is false when the bare specifier did not resolve (node_modules missing): the
 *   package name is still a static fact of the specifier, so the rules can check it (see README, "external").
 */
export type EdgeTarget = { type: 'file'; path: string } | { type: 'external'; packageName: string; installed: boolean };

export type UnresolvedReason = 'module-not-found' | 'file-not-found';
export type UnknownReason = 'dynamic-expression' | 'parse-error' | 'unsupported-syntax';

export type EdgeResolution =
  | { status: 'resolved'; target: EdgeTarget }
  /** the target does not exist: a relative file that is missing, an alias (`paths`) that matches nothing */
  | { status: 'unresolved'; reason: UnresolvedReason }
  /** the target can not be determined statically (never guessed) */
  | { status: 'unknown'; reason: UnknownReason; detail: string };

export interface ImportEdge {
  /** the importing file */
  from: string;
  kind: DependencyEdgeKind;
  /** `isTypeOnlyEdge(kind, clauseTypeOnly)` of graph-contract: only clause-level `type` makes an import type-only */
  typeOnly: boolean;
  /** the module specifier as written, or null when it is not a string literal (`import(name)`) */
  specifier: string | null;
  /** the whole import / export declaration, `import()` / `require()` call, import type node, JSDoc tag or reference */
  range: SourceRange;
  resolution: EdgeResolution;
}

export type FileStatus = 'analyzed' | 'failed' | 'skipped';
/**
 * Why a file was not analyzed:
 * - `parse-error`: the file has syntax errors; none of its imports are reported (they would be guesses)
 * - `huge`: larger than `maxFileBytes`; not parsed
 * - `symlink`: the file (or a directory on its path) is a symlink; not followed (analyzer-core policy)
 * - `binary`: NUL bytes in the first 8000 bytes
 * - `asset`: a non-code file that an import points to (`./a.css`); it holds no imports
 * - `not-in-program`: a code file that an import points to but the tsconfig Program does not include
 * - `unreadable`: the file could not be read for the revision hash
 */
export type FileSkipReason = 'parse-error' | 'huge' | 'symlink' | 'binary' | 'asset' | 'not-in-program' | 'unreadable';

export interface ExtractedFile {
  path: string;
  status: FileStatus;
  reason: FileSkipReason | null;
  /** graph-contract `files[].lineCount`; null for skipped files */
  lineCount: number | null;
  /** the first syntax error of a failed file */
  error: { range: SourceRange; message: string } | null;
}

export interface Extraction {
  /** analyzer-core revision of everything the result depends on (Program files, other code files, assets, tsconfig) */
  revision: string;
  /** true when the revision hash could not cover the whole input (analyzer-core `partial`) or changed while hashed */
  revisionPartial: boolean;
  /** project-relative path of the tsconfig the Program was built from */
  tsconfig: string;
  /** files of the tsconfig Program inside the root (not node_modules), plus asset targets; sorted by path */
  files: ExtractedFile[];
  /**
   * Code files of the project (analyzer-core enumeration, `.ts`/`.tsx`/`.js`/...) that are not part of the Program.
   * Their imports are not extracted; the evaluator fails those that are in the rules' sources.
   */
  otherCodeFiles: string[];
  /** sorted by from, range, kind, specifier */
  edges: ImportEdge[];
}

// --- evaluation ------------------------------------------------------------------------------------------------

/**
 * - `violation`: a dependency or placement rule is broken (waivable by an exception)
 * - `unknown`: the analyzer could not decide (unclassified, unresolved, not analyzed). Never a pass, never waived
 * - `waived`: a violation covered by an unexpired exception of rules.json (reported, does not fail)
 */
export type DiagnosticStatus = 'violation' | 'unknown' | 'waived';
export type DiagnosticSeverity = 'error' | 'info';

/** The diagnostic contract shared by the CLI, CI and verification (E16-01 scope). */
export interface ArchitectureDiagnostic {
  ruleId: RuleId;
  severity: DiagnosticSeverity;
  /** the file the finding is located in, or null for a project-level finding (a missing composition root) */
  sourcePath: string | null;
  /** the import (or file-level problem) location inside sourcePath, or null when there is no single location */
  sourceRange: SourceRange | null;
  /** a project file, `external:<package>`, or null (a cycle, an unresolved import, a file-level finding) */
  targetPath: string | null;
  edgeKind: DependencyEdgeKind | null;
  revision: string;
  message: string;
  status: DiagnosticStatus;
  /** the id of the rules.json exception that waived it (only for status `waived`) */
  exceptionId?: string;
}

export interface ClassifiedFile {
  path: string;
  layer: string;
  module: string | null;
}

export interface ReportEdge {
  from: string;
  /** a project file, `external:<package>`, or null when unresolved / unknown */
  to: string | null;
  kind: DependencyEdgeKind;
  typeOnly: boolean;
  specifier: string | null;
  line: number;
  resolution: EdgeResolution['status'];
}

export interface ArchitectureReport {
  rulesVersion: string;
  revision: string;
  /** true only when there is no `violation` and no `unknown` diagnostic */
  passed: boolean;
  summary: { filesInScope: number; edges: number; violations: number; unknown: number; waived: number };
  /** files in scope by layer and module ("レイヤー別モジュール") */
  layers: { layer: string; modules: { module: string | null; files: string[] }[] }[];
  /** the edges whose source file is in scope (the checked "実import辺") */
  edges: ReportEdge[];
  diagnostics: ArchitectureDiagnostic[];
  /**
   * Rules of the rule set this evaluation does not check, listed so that a pass is never read as covering them.
   * `arch/chain/procedure-direct-call` needs call analysis (not import edges; E16-03).
   */
  notEvaluated: RuleId[];
}
