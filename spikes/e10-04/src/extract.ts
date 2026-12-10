// E10-04: extracts domain elements from one fixture under one declaration convention, using the TypeScript 6
// classic Compiler API (ADR-052). The analyzed code is never imported or executed.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import ts from 'ts6';

export type Approach = 'a-dir' | 'b-union' | 'c-marker' | 'c-marker-by-name' | 'd-registry' | 'e-koyuki';
export type Kind = 'entity' | 'value' | 'state' | 'error' | 'operation';

export interface Element {
  readonly name: string;
  readonly kind: Kind;
  readonly file: string;
  readonly line: number;
  /** operations only: step names in declaration order (Koyuki); `<unknown>` when a name is not a literal */
  readonly steps?: readonly string[];
}
export interface Diagnostic {
  readonly code: string;
  readonly name: string;
  readonly file: string;
  readonly line: number;
}
export interface Transition {
  readonly operation: string;
  /** `∅` = creation (the input is not a state) */
  readonly from: string;
  readonly to: string;
  readonly derivation: 'declared-signature';
}
export interface Extraction {
  readonly approach: Approach;
  readonly elements: readonly Element[];
  readonly diagnostics: readonly Diagnostic[];
  readonly transitions: readonly Transition[];
  /** declared input → output type names of each operation, whether or not they are states */
  readonly io: readonly { readonly operation: string; readonly input: readonly string[]; readonly output: readonly string[] }[];
  readonly typeErrors: number;
}

const toPosix = (p: string) => p.split(sep).join('/');
const SPIKE_ROOT = resolve(import.meta.dirname, '..');

function listTs(root: string, dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(join(root, dir)).sort()) {
    const p = `${dir}/${name}`;
    if (statSync(join(root, p)).isDirectory()) out.push(...listTs(root, p));
    else if (name.endsWith('.ts')) out.push(p);
  }
  return out;
}

interface Exported {
  readonly name: string;
  readonly file: string;
  readonly line: number;
  readonly decl: ts.Declaration;
  readonly sf: ts.SourceFile;
}

export function extract(approach: Approach, fixtureDir: string): Extraction {
  const root = resolve(fixtureDir);
  const rel = (abs: string) => toPosix(relative(root, abs));
  const cfg = ts.parseConfigFileTextToJson('tsconfig.base.json', readFileSync(join(SPIKE_ROOT, 'tsconfig.base.json'), 'utf8')).config;
  const { options } = ts.convertCompilerOptionsFromJson(cfg.compilerOptions, SPIKE_ROOT);
  const files = listTs(root, 'packages');
  const program = ts.createProgram({ rootNames: files.map((f) => join(root, f)), options });
  const checker = program.getTypeChecker();
  const typeErrors = ts.getPreEmitDiagnostics(program).length;

  const lineOf = (n: ts.Node, sf: ts.SourceFile) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  const isDomainFile = (f: string) => /^packages\/modules\/[^/]+\/domain\//.test(f);
  const followAlias = (s: ts.Symbol): ts.Symbol => (s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s);
  /** the declaration a type-reference name resolves to (through import aliases) */
  const declOfName = (name: ts.EntityName): { name: string; file: string } | undefined => {
    const s = checker.getSymbolAtLocation(name);
    if (!s) return undefined;
    const t = followAlias(s);
    const d = t.declarations?.[0];
    return d ? { name: t.getName(), file: rel(d.getSourceFile().fileName) } : undefined;
  };

  // exported declarations of the domain files, in file/position order
  const exported: Exported[] = [];
  for (const f of files.filter(isDomainFile)) {
    const sf = program.getSourceFile(join(root, f))!;
    const mod = checker.getSymbolAtLocation(sf);
    for (const s of mod ? checker.getExportsOfModule(mod) : []) {
      const d = s.declarations?.[0];
      if (!d || d.getSourceFile() !== sf) continue; // re-exports are not declarations of this file
      exported.push({ name: s.getName(), file: f, line: lineOf(d, sf), decl: d, sf });
    }
  }
  exported.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);

  const elements: Element[] = [];
  const diagnostics: Diagnostic[] = [];
  const classify = (e: Exported, kind: Kind, extra: Partial<Element> = {}) => elements.push({ name: e.name, kind, file: e.file, line: e.line, ...extra });
  const unclassified = (e: Exported, code: string) => diagnostics.push({ code, name: e.name, file: e.file, line: e.line });

  const typeNodeOf = (d: ts.Declaration): ts.TypeNode | undefined => (ts.isTypeAliasDeclaration(d) ? d.type : undefined);
  const isCallable = (d: ts.Declaration) =>
    ts.isFunctionDeclaration(d) || (ts.isVariableDeclaration(d) && !!d.initializer && checker.getTypeAtLocation(d).getCallSignatures().length > 0);

  // ---- per-approach classification ------------------------------------------------------------------------
  if (approach === 'a-dir') {
    const dirKind: Record<string, Kind> = { entities: 'entity', values: 'value', states: 'state', errors: 'error', operations: 'operation' };
    for (const e of exported) {
      const sub = /^packages\/modules\/[^/]+\/domain\/([^/]+)\//.exec(e.file)?.[1];
      const kind = sub ? dirKind[sub] : undefined;
      if (!kind) unclassified(e, 'domain/unclassified/outside-convention-dir');
      else if (kind === 'operation' && !isCallable(e.decl)) unclassified(e, 'domain/unclassified/not-callable-in-operations');
      else classify(e, kind);
    }
  } else if (approach === 'b-union') {
    // shape + naming heuristics, fixed before the run (docs/spikes/E10-04.md §3)
    const stateMembers = new Set<string>();
    const discriminated = (t: ts.Type) =>
      t.isUnion() &&
      t.types.every((m) => m.getFlags() & ts.TypeFlags.Object) &&
      ['status', 'kind'].some((p) => t.types.every((m) => (m.getProperty(p) ? checker.getTypeOfSymbol(m.getProperty(p)!).isLiteral() : false)));
    for (const e of exported) {
      const t = checker.getTypeAtLocation(e.decl);
      if (!ts.isFunctionDeclaration(e.decl) && !ts.isVariableDeclaration(e.decl) && !/Error$/.test(e.name) && discriminated(t))
        for (const m of (t as ts.UnionType).types) if (m.aliasSymbol ?? m.getSymbol()) stateMembers.add((m.aliasSymbol ?? m.getSymbol())!.getName());
    }
    for (const e of exported) {
      const d = e.decl;
      const t = checker.getTypeAtLocation(d);
      if (ts.isFunctionDeclaration(d) || ts.isVariableDeclaration(d)) {
        const sig = t.getCallSignatures()[0];
        const ret = sig && checker.getReturnTypeOfSignature(sig);
        const isResult = !!ret && ret.isUnion() && ret.types.every((m) => !!m.getProperty('ok'));
        if (isResult) classify(e, 'operation');
        else unclassified(e, 'domain/unclassified/no-rule-matched');
      } else if (/Error$/.test(e.name)) classify(e, 'error');
      else if (stateMembers.has(e.name)) classify(e, 'state');
      else if (discriminated(t)) classify(e, (t as ts.UnionType).types.some((m) => m.getProperty('id')) ? 'entity' : 'state');
      else if (t.getProperty('__brand')) classify(e, 'value');
      else if (t.getProperty('id')) classify(e, 'entity');
      else if (t.getFlags() & ts.TypeFlags.Object) classify(e, 'value');
      else unclassified(e, 'domain/unclassified/no-rule-matched');
    }
  } else if (approach === 'c-marker' || approach === 'c-marker-by-name') {
    const markerKind: Record<string, Kind> = { Entity: 'entity', ValueObject: 'value', State: 'state', DomainError: 'error', Operation: 'operation' };
    const KIT = 'packages/shared/domain-kit.ts';
    const markerOf = (node: ts.TypeNode | undefined): { kind: Kind; ref: ts.TypeReferenceNode } | undefined => {
      if (!node || !ts.isTypeReferenceNode(node)) return undefined;
      if (approach === 'c-marker-by-name') {
        const text = ts.isIdentifier(node.typeName) ? node.typeName.text : node.typeName.right.text;
        const kind = markerKind[text];
        return kind ? { kind, ref: node } : undefined;
      }
      const target = declOfName(node.typeName);
      const kind = target && target.file === KIT ? markerKind[target.name] : undefined;
      return kind ? { kind, ref: node } : undefined;
    };
    for (const e of exported) {
      const d = e.decl;
      let m = markerOf(typeNodeOf(d));
      if (!m && ts.isVariableDeclaration(d)) {
        m = markerOf(d.type);
        if (!m && d.initializer && ts.isSatisfiesExpression(d.initializer)) m = markerOf(d.initializer.type);
      }
      if (!m) unclassified(e, 'domain/unclassified/no-marker');
      else if ((m.kind === 'operation') !== ts.isVariableDeclaration(d)) unclassified(e, 'domain/unclassified/marker-misused');
      else classify(e, m.kind);
    }
  } else if (approach === 'd-registry') {
    const registryFile = exported.find((e) => e.file.endsWith('/domain/model.ts'));
    const registered = new Map<string, Kind>();
    const catKind: Record<string, Kind> = { entities: 'entity', values: 'value', states: 'state', errors: 'error', operations: 'operation' };
    if (registryFile && ts.isTypeAliasDeclaration(registryFile.decl) && ts.isTypeLiteralNode(registryFile.decl.type)) {
      for (const cat of registryFile.decl.type.members) {
        const kind = cat.name && ts.isIdentifier(cat.name) ? catKind[cat.name.text] : undefined;
        if (!kind || !ts.isPropertySignature(cat) || !cat.type || !ts.isTypeLiteralNode(cat.type)) continue;
        for (const p of cat.type.members) {
          if (!ts.isPropertySignature(p) || !p.type) continue;
          const nodes = ts.isTypeOperatorNode(p.type) && ts.isTupleTypeNode(p.type.type) ? p.type.type.elements : [p.type];
          for (const n of nodes) {
            const name = ts.isTypeReferenceNode(n) ? n.typeName : ts.isTypeQueryNode(n) ? n.exprName : undefined;
            const target = name && declOfName(name);
            if (target) registered.set(target.name, kind);
          }
        }
      }
    }
    for (const e of exported) {
      if (e === registryFile) continue;
      const kind = registered.get(e.name);
      if (kind) classify(e, kind);
      else unclassified(e, 'domain/unclassified/unregistered');
    }
  } else if (approach === 'e-koyuki') {
    const isKoyukiWorkflow = (callee: ts.Expression) => {
      if (!ts.isIdentifier(callee)) return false;
      const s = checker.getSymbolAtLocation(callee);
      const d = s && followAlias(s).declarations?.[0];
      return !!d && /[/\\]node_modules[/\\]koyuki[/\\]/.test(d.getSourceFile().fileName) && callee.text === 'workflow';
    };
    for (const e of exported) {
      const d = e.decl;
      const chain = ts.isVariableDeclaration(d) && d.initializer ? koyukiChain(d.initializer, isKoyukiWorkflow) : undefined;
      if (!chain) unclassified(e, 'domain/unclassified/not-a-koyuki-declaration');
      else {
        const steps = chain.map((c) => c.name ?? '<unknown>');
        if (chain.some((c) => c.name === undefined)) diagnostics.push({ code: 'koyuki/step-name-not-literal', name: e.name, file: e.file, line: e.line });
        classify(e, 'operation', { steps });
      }
    }
  }

  // ---- transition candidates from declared signatures only ------------------------------------------------
  const states = new Set(elements.filter((x) => x.kind === 'state').map((x) => x.name));
  const transitions: Transition[] = [];
  const io: { operation: string; input: string[]; output: string[] }[] = [];
  const elementKind = new Map(elements.map((x) => [x.name, x.kind]));
  /**
   * Members of a declared input / output type, read from the type nodes only (no inference):
   * - a union yields each member (for inputs and outputs alike); parentheses are unwrapped;
   * - a reference to a domain element stops there (an entity is NOT expanded into its states: which state is
   *   meant is unknown, so the caller reports it as partial instead of inventing edges);
   * - a reference to a non-element, non-generic local type alias is followed to its definition (cycle-guarded);
   * - a reference with type arguments (`Readonly<S>`, `Maybe<S>`, …) is `unknown`: it may hide a state, so it is reported;
   * - any other reference (interface, class, non-generic library type) is a named non-element;
   * - a primitive keyword or literal type is a named non-element;
   * - anything else (type literal, conditional, indexed access, `any`, `unknown`, unresolved symbol, …) is `unknown` and is reported.
   */
  interface Members {
    readonly names: string[];
    readonly unknown: string[];
  }
  const membersOf = (n: ts.TypeNode | undefined, seen: ReadonlySet<ts.Declaration> = new Set()): Members => {
    if (!n) return { names: [], unknown: [] };
    if (ts.isParenthesizedTypeNode(n)) return membersOf(n.type, seen);
    if (ts.isUnionTypeNode(n)) {
      const parts = n.types.map((t) => membersOf(t, seen));
      return { names: parts.flatMap((p) => p.names), unknown: parts.flatMap((p) => p.unknown) };
    }
    if (ts.isTypeReferenceNode(n)) {
      const s = checker.getSymbolAtLocation(n.typeName);
      const t = s && followAlias(s);
      const d = t?.declarations?.[0];
      if (!t || !d) return { names: [], unknown: [n.getText()] };
      if (n.typeArguments) return { names: [], unknown: [n.getText()] };
      if (elementKind.has(t.getName())) return { names: [t.getName()], unknown: [] };
      if (ts.isTypeAliasDeclaration(d) && !d.typeParameters && !d.getSourceFile().isDeclarationFile) {
        if (seen.has(d)) return { names: [], unknown: [n.getText()] };
        return membersOf(d.type, new Set([...seen, d]));
      }
      return { names: [t.getName()], unknown: [] };
    }
    // primitives and literal types are known non-elements; `any` / `unknown` say nothing and are reported
    const opaque = n.kind === ts.SyntaxKind.AnyKeyword || n.kind === ts.SyntaxKind.UnknownKeyword;
    if (!opaque && (ts.isLiteralTypeNode(n) || (n.kind >= ts.SyntaxKind.FirstKeyword && n.kind <= ts.SyntaxKind.LastKeyword))) return { names: [n.getText()], unknown: [] };
    return { names: [], unknown: [n.getText()] };
  };
  const resultOk = (n: ts.TypeNode | undefined) => (n && ts.isTypeReferenceNode(n) && n.typeArguments?.length === 2 ? n.typeArguments[0] : undefined);
  const fnOf = (x: ts.Node | undefined): ts.SignatureDeclaration | undefined => {
    if (!x) return undefined;
    if (ts.isFunctionDeclaration(x) || ts.isArrowFunction(x) || ts.isFunctionExpression(x)) return x;
    if (ts.isParenthesizedExpression(x) || ts.isSatisfiesExpression(x)) return fnOf(x.expression);
    if (ts.isIdentifier(x)) {
      const s = checker.getSymbolAtLocation(x);
      const d = s && followAlias(s).declarations?.[0];
      return d && ts.isVariableDeclaration(d) ? fnOf(d.initializer) : d && ts.isFunctionDeclaration(d) ? d : undefined;
    }
    return undefined;
  };
  for (const op of elements.filter((x) => x.kind === 'operation')) {
    const e = exported.find((x) => x.name === op.name && x.file === op.file)!;
    const d = e.decl;
    let input: ts.TypeNode | undefined;
    let output: ts.TypeNode | undefined;
    let declared = false;
    const marker =
      ts.isVariableDeclaration(d) && (approach === 'c-marker' || approach === 'c-marker-by-name')
        ? ((d.type && ts.isTypeReferenceNode(d.type) ? d.type : undefined) ??
          (d.initializer && ts.isSatisfiesExpression(d.initializer) && ts.isTypeReferenceNode(d.initializer.type) ? d.initializer.type : undefined))
        : undefined;
    if (marker?.typeArguments?.length === 3) {
      [input, output] = [marker.typeArguments[0], marker.typeArguments[1]];
      declared = true;
    } else if (approach === 'e-koyuki' && ts.isVariableDeclaration(d) && d.initializer) {
      const chain = koyukiChain(d.initializer, () => true) ?? [];
      const fns = chain.map((c) => fnOf(c.rule));
      declared = fns.length > 0 && fns.every((f) => !!f?.type && !!f.parameters[0]?.type);
      input = fns[0]?.parameters[0]?.type;
      output = resultOk(fns.at(-1)?.type);
    } else {
      const f = fnOf(ts.isVariableDeclaration(d) ? d.initializer : d);
      declared = !!f?.type && !!f.parameters[0]?.type;
      input = f?.parameters[0]?.type;
      output = resultOk(f?.type);
    }
    if (!declared || !output) {
      diagnostics.push({ code: 'domain/transition/undeclared-signature', name: op.name, file: op.file, line: op.line });
      continue;
    }
    const ins = membersOf(input);
    const outs = membersOf(output);
    io.push({ operation: op.name, input: ins.names, output: outs.names });
    const note = (code: string, detail: string) => diagnostics.push({ code, name: `${op.name}: ${detail}`, file: op.file, line: op.line });
    for (const u of ins.unknown) note('domain/transition/unresolved-input', u);
    for (const u of outs.unknown) note('domain/transition/unresolved-output', u);
    for (const n of ins.names.filter((x) => elementKind.get(x) === 'entity')) note('domain/transition/entity-input', n);
    for (const n of outs.names.filter((x) => elementKind.get(x) === 'entity')) note('domain/transition/entity-output', n);
    const toStates = outs.names.filter((n) => states.has(n));
    const fromStates = ins.names.filter((n) => states.has(n));
    // creation (∅) only when the whole input is known and contains neither a state nor an entity
    const creation = fromStates.length === 0 && ins.unknown.length === 0 && !ins.names.some((x) => elementKind.get(x) === 'entity');
    const froms = fromStates.length ? fromStates : creation ? ['∅'] : [];
    for (const to of toStates) for (const from of froms) transitions.push({ operation: op.name, from, to, derivation: 'declared-signature' });
  }

  const byKey = <T extends { name?: string; operation?: string; file?: string; line?: number; code?: string }>(a: T, b: T) =>
    JSON.stringify([a.file, a.line, a.name, a.operation, a.code]).localeCompare(JSON.stringify([b.file, b.line, b.name, b.operation, b.code]));
  return {
    approach,
    elements: elements.sort(byKey),
    diagnostics: diagnostics.sort(byKey),
    transitions: transitions.sort((a, b) => `${a.operation}|${a.from}|${a.to}`.localeCompare(`${b.operation}|${b.from}|${b.to}`)),
    io: io.sort((a, b) => a.operation.localeCompare(b.operation)),
    typeErrors,
  };
}

/** `workflow('a', f).then('b', g)…` → [{name:'a', rule:f}, {name:'b', rule:g}]; undefined when the root is not `workflow` */
function koyukiChain(
  expr: ts.Expression,
  isRoot: (callee: ts.Expression) => boolean,
): { name: string | undefined; rule: ts.Expression | undefined }[] | undefined {
  if (!ts.isCallExpression(expr)) return undefined;
  const nameOf = (a: ts.Expression | undefined) => (a && (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) ? a.text : undefined);
  const step = { name: nameOf(expr.arguments[0]), rule: expr.arguments[1] };
  if (ts.isPropertyAccessExpression(expr.expression) && ['then', 'through'].includes(expr.expression.name.text)) {
    const head = koyukiChain(expr.expression.expression, isRoot);
    return head ? [...head, step] : undefined;
  }
  return isRoot(expr.expression) ? [step] : undefined;
}
