// Issue codes reported by the contract. Each rejection carries one of these codes, the JSON path of the offending
// value and a human-readable message, so that analyzers, the CLI and the Studio can tell *why* a result was refused.

export const ISSUE_CODES = [
  // structure (from the Zod schemas)
  'schema', // wrong type, missing field, out-of-range number, other structural problem
  'unknown-kind', // a node/edge/evidence kind or other enum value that the contract does not define
  'unknown-field', // an extra field (strict objects); this is also how layout coordinates are refused
  'unsupported-schema-version', // schemaVersion is not one this build understands
  'absolute-path', // POSIX/Windows absolute path, UNC path or home-relative path
  'path-traversal', // a `..` segment
  'invalid-path', // not a normalized project-relative POSIX path (empty/`.` segments, backslash, colon, not NFC...)
  'control-character', // C0/C1 control characters in a path or text
  'markup-in-text', // `<`/`>` (HTML) or an executable URL scheme (javascript:, data:, vbscript:) in a label/attribute
  'invalid-range', // endLine < startLine, or endColumn < startColumn on one line
  'resolution-inconsistent', // resolutionStatus does not match to/target/reason/candidates
  // semantics (from validateEnvelope)
  'id-mismatch', // a node/edge id is not the one the stable ID rules derive from its fields
  'id-collision', // two different elements have the same id
  'id-case-collision', // two ids / file paths differ only by letter case (ambiguous on case-insensitive file systems)
  'duplicate-node', // the same node twice
  'duplicate-edge', // the same edge twice
  'duplicate-file', // the same file twice in `files`
  'duplicate-evidence', // the same evidence twice in one element
  'dangling-edge', // from/to/candidate is not a node of this envelope
  'dangling-reference', // a diagnostic relatedId is not a node or edge of this envelope
  'edge-direction', // the edge kind does not allow this (from kind, to kind) pair
  'unknown-file', // evidence or node path is not listed in `files`
  'file-not-analyzed', // evidence of a graph element points into a file that was not analyzed
  'line-out-of-range', // evidence line beyond the file's lineCount
  'coverage-mismatch', // coverage counts do not match `files`
  'status-inconsistent', // complete/partial/failed contradicts the content
  'not-sorted', // arrays are not in canonical order (see canonicalizeEnvelope)
] as const;

export type IssueCode = (typeof ISSUE_CODES)[number];

export interface ContractIssue {
  code: IssueCode;
  /** JSON path of the offending value, e.g. ["edges", 3, "to"]. */
  path: (string | number)[];
  message: string;
}
