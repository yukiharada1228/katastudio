/* eslint-disable @typescript-eslint/no-explicit-any, @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-argument -- tests extend untyped fixture JSON */
// Symbol IDs carry the TypeScript declaration space (ADR-014), and case-only collisions are checked on paths only.
// TypeScript allows one name per declaration space in the same scope, so these ordinary declarations must be
// representable as distinct nodes:
//   export const Todo = z.object({ title: z.string() });   // value
//   export type Todo = z.infer<typeof Todo>;              // type
//   export class Repo {}  export interface Repo { x: 1 }   // value + type (declaration merging)
//   export function f() {}  export namespace f {}         // value + namespace
// and TypeScript identifiers are case-sensitive (`User` and `user` are different symbols).
import { describe, expect, it } from 'vitest';
import {
  SYMBOL_DECLARATION_SPACE,
  canonicalizeEnvelope,
  makeNodeId,
  parseNodeId,
  validateEnvelope,
  type ContractIssue,
} from '../src/index.ts';
import { fixture } from './helpers.ts';

const PATH = 'apps/api/src/ports/todo-repository.ts'; // 8 lines in complete-app.json
const FILE_ID = makeNodeId({ kind: 'file', path: PATH });

type SymbolKind = keyof typeof SYMBOL_DECLARATION_SPACE;

function symbol(qualifiedName: string, symbolKind: SymbolKind, line: number) {
  const id = makeNodeId({ kind: 'symbol', path: PATH, qualifiedName, space: SYMBOL_DECLARATION_SPACE[symbolKind] });
  return {
    id,
    kind: 'symbol',
    label: qualifiedName,
    path: PATH,
    qualifiedName,
    sources: [{ path: PATH, range: { startLine: line, endLine: line }, kind: 'declaration' }],
    attributes: { symbolKind, exported: true },
  };
}

function withSymbols(...syms: ReturnType<typeof symbol>[]): ReturnType<typeof validateEnvelope> {
  const env = fixture('complete-app.json');
  for (const s of syms) {
    env.nodes.push(s);
    env.edges.push({
      id: `contains|${FILE_ID}|${s.id}`,
      kind: 'contains',
      from: FILE_ID,
      resolutionStatus: 'resolved',
      to: s.id,
      evidence: s.sources,
      attributes: {},
    });
  }
  return validateEnvelope(canonicalizeEnvelope(env as any));
}

const codes = (r: ReturnType<typeof validateEnvelope>): string[] => (r.ok ? [] : r.issues.map((i: ContractIssue) => i.code));

describe('symbol IDs include the declaration space', () => {
  it('maps every symbolKind to a space', () => {
    expect(SYMBOL_DECLARATION_SPACE).toEqual({
      function: 'value',
      class: 'value',
      variable: 'value',
      enum: 'value',
      interface: 'type',
      'type-alias': 'type',
      namespace: 'namespace',
    });
  });

  it('builds and parses symbol IDs with the space', () => {
    const id = makeNodeId({ kind: 'symbol', path: 'src/todo.ts', qualifiedName: 'Todo', space: 'type' });
    expect(id).toBe('symbol:src/todo.ts#Todo#type');
    expect(parseNodeId(id)).toEqual({ kind: 'symbol', path: 'src/todo.ts', qualifiedName: 'Todo', space: 'type' });
    // a `#` inside the name is encoded, so the space separator stays unambiguous
    expect(makeNodeId({ kind: 'symbol', path: 'a.ts', qualifiedName: 'x#y', space: 'value' })).toBe('symbol:a.ts#x%23y#value');
    expect(parseNodeId('symbol:a.ts#x%23y#value')).toEqual({ kind: 'symbol', path: 'a.ts', qualifiedName: 'x#y', space: 'value' });
  });

  it('rejects symbol IDs without a valid space, and a space on other kinds', () => {
    expect(parseNodeId('symbol:a.ts#Todo')).toBeNull();
    expect(parseNodeId('symbol:a.ts#Todo#kind')).toBeNull();
    expect(parseNodeId('symbol:a.ts#Todo#type#value')).toBeNull();
    expect(parseNodeId('route:a.ts#GET%20/x#value')).toBeNull();
    expect(() => makeNodeId({ kind: 'symbol', path: 'a.ts', qualifiedName: 'Todo' })).toThrow(/declaration space/);
  });

  it('accepts a value and a type with the same name (const Todo = z.object(...) + type Todo = z.infer<...>)', () => {
    const r = withSymbols(symbol('Todo', 'variable', 2), symbol('Todo', 'type-alias', 3));
    expect(codes(r)).toEqual([]);
  });

  it('accepts class + interface and function + namespace declaration merging', () => {
    expect(codes(withSymbols(symbol('Repo', 'class', 2), symbol('Repo', 'interface', 3)))).toEqual([]);
    expect(codes(withSymbols(symbol('f', 'function', 2), symbol('f', 'namespace', 3)))).toEqual([]);
    expect(codes(withSymbols(symbol('E', 'enum', 2), symbol('E', 'namespace', 3)))).toEqual([]);
  });

  it('keeps the ID when a function becomes an arrow-function const (same space)', () => {
    expect(symbol('f', 'function', 2).id).toBe(symbol('f', 'variable', 2).id);
  });

  it('rejects two different symbols with the same name in the same space (not valid TypeScript)', () => {
    // the node collides, and so does its `contains` edge (same id, different evidence)
    for (const [a, b] of [['variable', 'function'], ['interface', 'type-alias']] as const) {
      const r = withSymbols(symbol('Todo', a, 2), symbol('Todo', b, 3));
      expect(r.ok ? [] : r.issues.map((i) => `${i.code}@${String(i.path[0])}`)).toEqual(['id-collision@nodes', 'id-collision@edges']);
    }
  });

  it('rejects a symbol whose id omits or misstates the space', () => {
    const s = symbol('Todo', 'type-alias', 2);
    expect(codes(withSymbols({ ...s, id: 'symbol:apps/api/src/ports/todo-repository.ts#Todo' }))).toContain('id-mismatch');
    expect(codes(withSymbols({ ...s, id: 'symbol:apps/api/src/ports/todo-repository.ts#Todo#value' }))).toContain('id-mismatch');
  });
});

describe('case-only collisions are checked on paths, not on identifiers', () => {
  it('accepts symbols that differ only by case (TypeScript identifiers are case-sensitive)', () => {
    expect(codes(withSymbols(symbol('User', 'class', 2), symbol('user', 'variable', 3)))).toEqual([]);
    expect(codes(withSymbols(symbol('User', 'interface', 2), symbol('user', 'type-alias', 3)))).toEqual([]);
  });

  it('still rejects file paths that differ only by case', () => {
    const env = fixture('complete-app.json');
    env.files.push({ path: 'apps/api/src/ports/Todo-Repository.ts', status: 'analyzed', lineCount: 1 });
    env.coverage.filesTotal += 1;
    env.coverage.filesAnalyzed += 1;
    expect(codes(validateEnvelope(canonicalizeEnvelope(env as any)))).toEqual(['id-case-collision']);
  });
});
