// Stable ID rules (ADR-014). IDs are derived only from what identifies an element in the source, never from line
// numbers, analysis order or layout, so the same input yields the same IDs on every run and every OS.
//
//   file node      file:<path>                         file:apps/web/src/main.tsx
//   external node  external:<ecosystem>/<package>      external:npm/react, external:npm/@trpc/client
//   symbol node    symbol:<path>#<qualifiedName>#<space>
//                                                      symbol:src/todo.ts#Todo#value, symbol:src/todo.ts#Todo#type
//   other nodes    <kind>:<path>#<qualifiedName>       trpc-procedure:apps/api/src/trpc/routers/todo.ts#todoRouter.create
//   resolved edge  <kind>|<from>|<to>                  imports|file:a.ts|file:b.ts
//   other edges    <kind>|<from>|?<status>:<specifier>#<symbol>
//                                                      imports|file:a.ts|?unresolved:./missing#
//
// In <path>, <qualifiedName>, <specifier> and <symbol> the characters `%`, `#`, `|`, whitespace and control
// characters are percent-encoded (UTF-8), so the separators are unambiguous for any file name. A rename changes the
// ID (accepted in ADR-014).
//
// <space> is the TypeScript declaration space the symbol is declared in (derived from symbolKind, see
// SYMBOL_DECLARATION_SPACE). TypeScript lets one name be declared once per space in the same scope
// (`export const Todo = z.object(...)` with `export type Todo = z.infer<typeof Todo>`, class + interface,
// function + namespace), so <qualifiedName> alone does not identify a symbol. Declarations that TypeScript merges
// within one space (overloads, interface + interface, namespace + namespace, enum + enum) are one node with several
// sources. The space, not the symbolKind, is used so that `function f` -> `const f = () => ...` keeps the ID.

/** The declaration space that a symbol of each symbolKind occupies (its value side when it has one). */
export const SYMBOL_DECLARATION_SPACE = {
  function: 'value',
  class: 'value',
  variable: 'value',
  enum: 'value',
  interface: 'type',
  'type-alias': 'type',
  namespace: 'namespace',
} as const;
export const DECLARATION_SPACES = ['value', 'type', 'namespace'] as const;
export type DeclarationSpace = (typeof DECLARATION_SPACES)[number];

/** Percent-encodes the characters that are reserved in IDs. */
export function encodeIdSegment(s: string): string {
  let out = '';
  for (const ch of s) {
    // eslint-disable-next-line no-control-regex
    out += /[%#|\s\u0000-\u001f\u007f-\u009f]/u.test(ch) ? encodeURIComponent(ch) : ch;
  }
  return out;
}

export function decodeIdSegment(s: string): string {
  return decodeURIComponent(s);
}

export type NodeIdParts =
  | { kind: 'file'; path: string }
  | { kind: 'external'; ecosystem: string; packageName: string }
  | { kind: 'symbol'; path: string; qualifiedName: string; space: DeclarationSpace }
  | { kind: string; path: string; qualifiedName: string };

export function makeNodeId(parts: NodeIdParts): string {
  if (parts.kind === 'external' && 'ecosystem' in parts) return `external:${parts.ecosystem}/${parts.packageName}`;
  if ('qualifiedName' in parts) {
    const base = `${parts.kind}:${encodeIdSegment(parts.path)}#${encodeIdSegment(parts.qualifiedName)}`;
    if (parts.kind !== 'symbol') return base;
    if (!('space' in parts) || !(DECLARATION_SPACES as readonly string[]).includes(parts.space))
      throw new Error('makeNodeId: a symbol ID needs its declaration space (value, type or namespace)');
    return `${base}#${parts.space}`;
  }
  if ('path' in parts) return `${parts.kind}:${encodeIdSegment(parts.path)}`;
  throw new Error('makeNodeId: unsupported parts');
}

/** Parses a node ID into its parts (inverse of makeNodeId). Returns null when the ID is not well formed. */
export function parseNodeId(id: string): NodeIdParts | null {
  const m = /^([a-z][a-z-]*):(.+)$/.exec(id);
  if (!m?.[1] || !m[2]) return null;
  const kind = m[1];
  const rest = m[2];
  try {
    if (kind === 'external') {
      const slash = rest.indexOf('/');
      if (slash <= 0 || slash === rest.length - 1) return null;
      return { kind, ecosystem: rest.slice(0, slash), packageName: rest.slice(slash + 1) };
    }
    const hash = rest.indexOf('#');
    if (kind === 'file') return hash >= 0 ? null : { kind, path: decodeIdSegment(rest) };
    if (hash <= 0) return null;
    const path = decodeIdSegment(rest.slice(0, hash));
    const tail = rest.slice(hash + 1).split('#');
    if (kind === 'symbol') {
      const [name, space, extra] = tail;
      if (name === undefined || space === undefined || extra !== undefined) return null;
      if (!(DECLARATION_SPACES as readonly string[]).includes(space)) return null;
      return { kind, path, qualifiedName: decodeIdSegment(name), space: space as DeclarationSpace };
    }
    if (tail.length !== 1) return null;
    return { kind, path, qualifiedName: decodeIdSegment(tail[0] ?? '') };
  } catch {
    return null; // malformed percent-encoding
  }
}

export interface EdgeIdParts {
  kind: string;
  from: string;
  resolutionStatus: string;
  to: string | null;
  target?: { specifier?: string | undefined; symbol?: string | undefined } | undefined;
}

export function makeEdgeId(e: EdgeIdParts): string {
  if (e.resolutionStatus === 'resolved' && e.to !== null) return `${e.kind}|${e.from}|${e.to}`;
  const spec = encodeIdSegment(e.target?.specifier ?? '');
  const sym = encodeIdSegment(e.target?.symbol ?? '');
  return `${e.kind}|${e.from}|?${e.resolutionStatus}:${spec}#${sym}`;
}
