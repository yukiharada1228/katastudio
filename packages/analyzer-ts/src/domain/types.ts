// The domain report (E15-01, ADR-007, design §10.2): the elements declared with the type-only kit
// `packages/shared/domain-kit.ts`, the unclassified exports, the declared operation signatures and the state
// transition candidates derived from them. Every path is a project-relative POSIX path; no absolute path, file
// content or value is part of an output (type texts are the declared types as written, one line, bounded).
import type { SourceRange } from '../architecture/types.ts';

export type DomainElementKind = 'entity' | 'value-object' | 'state' | 'error' | 'operation';

export interface DomainElement {
  /**
   * `<path>#type:<exported name>` (entity, value object, state, error: type aliases) or `<path>#value:<exported name>`
   * (operation: a `const`). Unique per declaration: two contexts may declare the same name, and one file may declare a
   * type and a value of the same name (a module exports at most one declaration per name and space).
   */
  id: string;
  /** the `<context>` of `packages/modules/<context>/domain/` (ADR-041) */
  context: string;
  kind: DomainElementKind;
  /** the exported name */
  name: string;
  path: string;
  /** the declaration's name */
  range: SourceRange;
  /**
   * The marker's first type argument when it is a string literal: the declared name of an entity, value object or
   * error, the entity a state belongs to (`State<'Booking', …>`). null for an operation or a non-literal argument.
   */
  declaredName: string | null;
}

/** A member of a declared input / output / error type: a domain element, or a named non-element (`string`, an input shape). */
export interface SignatureMember {
  name: string;
  /** the element id when the member is a domain element */
  element: string | null;
}

export interface DomainOperation {
  /** the operation element id */
  element: string;
  /** the type arguments of `Operation<I, O, E>`, as written (one line, bounded) */
  signature: { input: string; output: string; error: string };
  /** members of the declared types: unions expanded, non-generic local aliases followed; unresolvable members are diagnostics */
  input: SignatureMember[];
  output: SignatureMember[];
  error: SignatureMember[];
}

/**
 * A state transition candidate. It is derived from the declared signature of an operation only, between types
 * declared as `State`; it says nothing about runtime reachability (ADR-007 (2)).
 */
export interface TransitionCandidate {
  /** marks the edge as a candidate derived from types, never a runtime-observed transition */
  kind: 'candidate';
  derivation: 'declared-signature';
  context: string;
  /** the operation element id */
  operation: string;
  /** the input state element id, or null for a creation (∅ → state) */
  from: string | null;
  /** the output state element id */
  to: string;
}

export type DomainDiagnosticCode =
  // listed as unclassified: never shown as a business element (ADR-007 (1))
  | 'domain/unclassified/no-marker'
  | 'domain/unclassified/function-declaration'
  | 'domain/unclassified/marker-misused'
  | 'domain/unclassified/unresolved-type'
  | 'domain/unclassified/outside-domain'
  | 'domain/unclassified/outside-layout'
  // transitions that cannot be derived from the declared signature (§29.10 partial / unknown, never dropped silently)
  | 'domain/transition/entity-input'
  | 'domain/transition/entity-output'
  | 'domain/transition/unresolved-input'
  | 'domain/transition/unresolved-output'
  | 'domain/transition/undeclared-signature'
  // the analysis could not read part of the input
  | 'domain/kit/missing'
  | 'domain/file/parse-error'
  | 'domain/file/skipped';

/** `info`: listed for the user (unclassified). `warning`: part of the domain is unknown (the report is partial). */
export type DomainDiagnosticSeverity = 'info' | 'warning';

export interface DomainDiagnostic {
  code: DomainDiagnosticCode;
  severity: DomainDiagnosticSeverity;
  path: string;
  range: SourceRange | null;
  /** the exported name (or operation) concerned; null for a file-level diagnostic */
  symbol: string | null;
  /** plain text (never rendered as HTML) */
  message: string;
}

export interface DomainContext {
  name: string;
  /** the files of `packages/modules/<name>/domain/` in the Program, sorted */
  files: string[];
}

export interface DomainReport {
  /** analyzer-core revision of the Program files inside the root and the tsconfig (when inside the root) */
  revision: string;
  /** true when the revision does not cover every input: a file outside the root was read, or hashing was partial */
  revisionPartial: boolean;
  /** the tsconfig the Program was built from, relative to the root */
  tsconfig: string;
  kit: { path: string; found: boolean };
  /**
   * `complete` when nothing was left unknown; `partial` when a warning diagnostic says part of the domain could not be
   * read or a transition could not be derived. Unclassified exports (info) do not make a report partial.
   */
  status: 'complete' | 'partial';
  contexts: DomainContext[];
  /** sorted by path, range, name */
  elements: DomainElement[];
  /** sorted by element id */
  operations: DomainOperation[];
  /** sorted by operation, from (creation first), to */
  transitions: TransitionCandidate[];
  /** sorted by path, range, code, symbol, message */
  diagnostics: DomainDiagnostic[];
  /**
   * What this report does not show, so that an empty list is not read as "none": guard conditions and invariants
   * are shown only once an explicit declaration form for them is decided (ADR-007 (2)).
   */
  notEvaluated: ('guard-conditions' | 'invariants')[];
}
