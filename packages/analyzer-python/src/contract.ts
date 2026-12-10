// Reading the explicit cross-language contract (design §10.3, ADR-009): the committed openapi.json (operations and
// object schemas) and the TypeScript client generated from it. Both are parsed with the TypeScript 6 classic API
// (ADR-052, `ts6` = typescript@6.0.3): `parseJsonText` keeps the positions of the JSON keys for the evidence, and a
// single-file parse reads the client's declarations. Nothing is resolved or type-checked and nothing is executed.
//
// The client form recognized is the one openapi-typescript emits; the starter's generator chosen by E11-02
// (packages/starter/scripts/compute/generate-client.ts) emits the same declarations next to its Zod schemas (README):
//
//   export interface paths { "/v1/summary": { parameters: {...}; get?: never; post: operations["summarize"]; ... } }
//   export interface components { schemas: { SummaryResponse: { count: number; note?: string } } }
//
// A method whose type is `never` is absent. An operation type `operations["<id>"]` gives the operationId; an inline
// type literal gives none. Everything else (a `paths` that is not a type literal, computed keys) is reported as
// unrecognized, not guessed.
import ts from 'ts6';
import type { HttpMethod, SchemaShape, SourceRange } from './types.ts';

export const ENGINE_VERSION: string = ts.version;

const METHODS: readonly HttpMethod[] = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS', 'TRACE'];
const methodOf = (key: string): HttpMethod | null => {
  const m = key.toUpperCase();
  return key === key.toLowerCase() && (METHODS as readonly string[]).includes(m) ? (m as HttpMethod) : null;
};

function rangeOf(sf: ts.SourceFile, start: number, end: number): SourceRange {
  const s = sf.getLineAndCharacterOfPosition(start);
  const e = sf.getLineAndCharacterOfPosition(Math.max(start, end));
  return { startLine: s.line + 1, startColumn: s.character + 1, endLine: e.line + 1, endColumn: e.character + 1 };
}
const nodeRange = (sf: ts.SourceFile, n: ts.Node): SourceRange => rangeOf(sf, n.getStart(sf), n.getEnd());

export interface ContractProblem {
  severity: 'warning' | 'error';
  message: string;
  range: SourceRange | null;
}

// ---------------------------------------------------------------------------------------------------------------
// openapi.json

type JsonObject = Map<string, { node: ts.Expression; key: ts.PropertyAssignment }>;

function objectOf(e: ts.Expression | undefined, sf: ts.SourceFile, problems: ContractProblem[]): JsonObject | null {
  if (!e || !ts.isObjectLiteralExpression(e)) return null;
  const out: JsonObject = new Map();
  for (const p of e.properties) {
    if (!ts.isPropertyAssignment(p) || !ts.isStringLiteral(p.name)) continue;
    if (out.has(p.name.text)) problems.push({ severity: 'warning', message: 'openapi.json has a duplicate key; JSON readers keep the last one', range: nodeRange(sf, p) });
    out.set(p.name.text, { node: p.initializer, key: p });
  }
  return out;
}
const stringOf = (e: ts.Expression | undefined): string | null => (e && ts.isStringLiteral(e) ? e.text : null);

export interface OpenApiRead {
  /** false when the document could not be read at all (invalid JSON, not OpenAPI 3.x) */
  ok: boolean;
  ops: { method: HttpMethod; pattern: string; operationId: string | null; range: SourceRange }[];
  schemas: { name: string; properties: SchemaShape['properties']; range: SourceRange }[];
  problems: ContractProblem[];
}

export function readOpenApi(path: string, text: string): OpenApiRead {
  const problems: ContractProblem[] = [];
  const fail = (message: string, range: SourceRange | null = null): OpenApiRead => ({ ok: false, ops: [], schemas: [], problems: [...problems, { severity: 'error', message, range }] });
  try {
    JSON.parse(text);
  } catch {
    return fail('openapi.json is not valid JSON');
  }
  const sf = ts.parseJsonText(path, text);
  const stmt = sf.statements[0];
  const root = objectOf(stmt && ts.isExpressionStatement(stmt) ? stmt.expression : undefined, sf, problems);
  if (!root) return fail('openapi.json is not a JSON object');
  const version = stringOf(root.get('openapi')?.node);
  if (version === null || !/^3\.\d+\.\d+$/.test(version)) return fail('only OpenAPI 3.x documents are read (the `openapi` field is missing or not 3.x)', root.get('openapi') ? nodeRange(sf, root.get('openapi')!.key) : null);

  const ops: OpenApiRead['ops'] = [];
  const paths = root.get('paths');
  const pathObj = objectOf(paths?.node, sf, problems);
  if (paths && !pathObj) problems.push({ severity: 'error', message: '`paths` is not an object', range: nodeRange(sf, paths.key) });
  for (const [pattern, item] of pathObj ?? []) {
    const itemObj = objectOf(item.node, sf, problems);
    if (!itemObj) {
      problems.push({ severity: 'warning', message: 'a path item that is not an object is not read', range: nodeRange(sf, item.key) });
      continue;
    }
    if (itemObj.has('$ref')) problems.push({ severity: 'warning', message: 'a path item `$ref` is not followed; its operations are not read', range: nodeRange(sf, itemObj.get('$ref')!.key) });
    for (const [key, op] of itemObj) {
      const method = methodOf(key);
      if (!method) continue;
      const opObj = objectOf(op.node, sf, problems);
      ops.push({ method, pattern, operationId: stringOf(opObj?.get('operationId')?.node), range: nodeRange(sf, op.key) });
    }
  }

  const schemas: OpenApiRead['schemas'] = [];
  const components = objectOf(root.get('components')?.node, sf, problems);
  const schemaObj = objectOf(components?.get('schemas')?.node, sf, problems);
  for (const [name, s] of schemaObj ?? []) {
    const o = objectOf(s.node, sf, problems);
    const props = objectOf(o?.get('properties')?.node, sf, problems);
    const req = o?.get('required')?.node;
    const required = new Set(req && ts.isArrayLiteralExpression(req) ? req.elements.filter(ts.isStringLiteral).map((x) => x.text) : []);
    const plain = o !== null && props !== null && !o.has('allOf') && !o.has('anyOf') && !o.has('oneOf') && !o.has('$ref');
    schemas.push({ name, properties: plain ? [...props.keys()].map((p) => ({ name: p, required: required.has(p) })) : null, range: nodeRange(sf, s.key) });
  }
  return { ok: true, ops, schemas, problems };
}

// ---------------------------------------------------------------------------------------------------------------
// generated TypeScript client

export interface ClientRead {
  /** syntax errors (the file is then not analyzed) */
  syntaxError: SourceRange | null;
  /** false when no `paths` declaration of the recognized form was found */
  recognized: boolean;
  ops: { method: HttpMethod; pattern: string; operationId: string | null; range: SourceRange }[];
  schemas: { name: string; properties: SchemaShape['properties']; range: SourceRange }[];
  problems: ContractProblem[];
}

const nameText = (n: ts.PropertyName): string | null => (ts.isIdentifier(n) || ts.isStringLiteral(n) || ts.isNumericLiteral(n) ? n.text : null);

/** Members of `interface <name> {}` or `type <name> = {}` at the top level, or null when there is none. */
function topLevelMembers(sf: ts.SourceFile, name: string): { members: ts.NodeArray<ts.TypeElement> | null; node: ts.Node } | null {
  for (const s of sf.statements) {
    if (ts.isInterfaceDeclaration(s) && s.name.text === name) return { members: s.members, node: s };
    if (ts.isTypeAliasDeclaration(s) && s.name.text === name) return { members: ts.isTypeLiteralNode(s.type) ? s.type.members : null, node: s };
  }
  return null;
}

function membersOf(t: ts.TypeNode | undefined): ts.NodeArray<ts.TypeElement> | null {
  return t && ts.isTypeLiteralNode(t) ? t.members : null;
}

function syntaxErrorOf(path: string, sf: ts.SourceFile): SourceRange | null {
  const host: ts.CompilerHost = {
    getSourceFile: (f) => (f === path ? sf : undefined),
    getDefaultLibFileName: () => 'lib.d.ts',
    writeFile: () => undefined,
    getCurrentDirectory: () => '/',
    getCanonicalFileName: (f) => f,
    useCaseSensitiveFileNames: () => true,
    getNewLine: () => '\n',
    fileExists: (f) => f === path,
    readFile: () => undefined,
  };
  const program = ts.createProgram({ rootNames: [path], options: { noLib: true, noResolve: true, types: [], noEmit: true }, host });
  const d = program.getSyntacticDiagnostics(sf)[0];
  return d ? rangeOf(sf, d.start ?? 0, (d.start ?? 0) + (d.length ?? 0)) : null;
}

export function readClient(path: string, text: string): ClientRead {
  const sf = ts.createSourceFile(path, text, ts.ScriptTarget.ESNext, true, ts.ScriptKind.TS);
  const syntaxError = syntaxErrorOf(path, sf);
  const out: ClientRead = { syntaxError, recognized: false, ops: [], schemas: [], problems: [] };
  if (syntaxError) return out;
  const paths = topLevelMembers(sf, 'paths');
  if (!paths?.members) return out;
  out.recognized = true;
  for (const m of paths.members) {
    if (!ts.isPropertySignature(m)) continue;
    const pattern = nameText(m.name);
    const item = membersOf(m.type);
    if (pattern === null || !item) {
      out.problems.push({ severity: 'warning', message: 'a member of `paths` that is not a string key with a type literal is not read', range: nodeRange(sf, m) });
      continue;
    }
    for (const op of item) {
      if (!ts.isPropertySignature(op)) continue;
      const key = nameText(op.name);
      const method = key === null ? null : methodOf(key);
      if (!method || !op.type || op.type.kind === ts.SyntaxKind.NeverKeyword) continue;
      let operationId: string | null = null;
      if (ts.isIndexedAccessTypeNode(op.type) && ts.isTypeReferenceNode(op.type.objectType) && ts.isIdentifier(op.type.objectType.typeName) && op.type.objectType.typeName.text === 'operations') {
        const idx = op.type.indexType;
        if (ts.isLiteralTypeNode(idx) && ts.isStringLiteral(idx.literal)) operationId = idx.literal.text;
      }
      out.ops.push({ method, pattern, operationId, range: nodeRange(sf, op) });
    }
  }
  const components = topLevelMembers(sf, 'components');
  const schemasMember = components?.members?.find((m): m is ts.PropertySignature => ts.isPropertySignature(m) && nameText(m.name) === 'schemas');
  for (const s of membersOf(schemasMember?.type) ?? []) {
    if (!ts.isPropertySignature(s)) continue;
    const name = nameText(s.name);
    if (name === null) continue;
    const props = membersOf(s.type);
    out.schemas.push({
      name,
      properties: props
        ? props.filter(ts.isPropertySignature).flatMap((p) => {
            const n = nameText(p.name);
            return n === null ? [] : [{ name: n, required: p.questionToken === undefined }];
          })
        : null,
      range: nodeRange(sf, s),
    });
  }
  return out;
}
