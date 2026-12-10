// Domain analysis (E15-01, ADR-007, design §10.2). Explicit declarations only:
//
// - Scope and context: the files of `packages/modules/<context>/domain/` (ADR-041) in the tsconfig Program.
// - Kind: the marker of the type-only kit `packages/shared/domain-kit.ts` that the declaration is written with,
//   recognized by the identity of the declaration the reference resolves to (engine port, `openDomainSource`), never
//   by a name. `Entity` / `ValueObject` / `State` / `DomainError` on a `type` alias, `Operation` on a `const`
//   (annotation or `satisfies`). Every other export of the domain is listed as unclassified, never as an element.
// - Outside the scope nothing is an element: a marker used elsewhere is listed `outside-domain`, and an export of a
//   directory named `domain` that is not in the layout is listed `outside-layout`.
// - Transition candidates: between `State` elements only, from the type arguments of `Operation<I, O, E>`
//   (`derivation: 'declared-signature'`, `kind: 'candidate'`). Unions are expanded, parentheses and non-generic local
//   aliases followed (cycle-guarded); an entity, a generic reference, a type literal, `any`, `unknown`, an
//   interface or class that holds a state or an entity or whose members cannot be read from its declaration (heritage,
//   methods, merged or unannotated members), and anything unresolvable are diagnostics, never dropped silently and
//   never guessed. An interface or class is a known non-state only when every member type is known and holds neither.
// - Element ids are `<path>#type:<name>` / `<path>#value:<name>` (declaration space), unique per declaration.
//
// The analyzed code is parsed and type-resolved by the engine; it is never imported or executed.
import { existsSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { DEFAULT_LIMITS, arrange, revisionOfFiles, type VisitOrder } from '@katastudio/analyzer-core';
import { compareStrings, toContractPath } from '@katastudio/graph-contract';
import { loadProject, openDomainSource, ProjectConfigError, syntaxErrors, type DomainSource, type ExportedDecl, type TypeExpr } from '../architecture/engine.ts';
import type { SourceRange } from '../architecture/types.ts';
import type {
  DomainContext,
  DomainDiagnostic,
  DomainDiagnosticCode,
  DomainElement,
  DomainElementKind,
  DomainOperation,
  DomainReport,
  SignatureMember,
  TransitionCandidate,
} from './types.ts';

export interface DomainOptions {
  /** tsconfig path relative to the root (default `tsconfig.json`); it may lie outside the root */
  tsconfig?: string;
  /** files above this size are not parsed; default analyzer-core DEFAULT_LIMITS.maxFileBytes */
  maxFileBytes?: number;
  /** visit order of the files (determinism tests); the output must not depend on it */
  order?: VisitOrder;
}

/** Where the kit lives in a generated app (ADR-007). */
export const DOMAIN_KIT_PATH = 'packages/shared/domain-kit.ts';
const DOMAIN_FILE = /^packages\/modules\/([^/]+)\/domain\//;

const MARKER_KIND = { Entity: 'entity', ValueObject: 'value-object', State: 'state', DomainError: 'error', Operation: 'operation' } as const;

const compareRange = (a: SourceRange | null, b: SourceRange | null): number =>
  !a || !b
    ? (a ? 1 : 0) - (b ? 1 : 0)
    : a.startLine - b.startLine || a.startColumn - b.startColumn || a.endLine - b.endLine || a.endColumn - b.endColumn;

export function compareDomainDiagnostics(a: DomainDiagnostic, b: DomainDiagnostic): number {
  return (
    compareStrings(a.path, b.path) ||
    compareRange(a.range, b.range) ||
    compareStrings(a.code, b.code) ||
    compareStrings(a.symbol ?? '', b.symbol ?? '') ||
    compareStrings(a.message, b.message)
  );
}

const WARNING_CODES: ReadonlySet<DomainDiagnosticCode> = new Set<DomainDiagnosticCode>([
  'domain/unclassified/unresolved-type',
  'domain/transition/entity-input',
  'domain/transition/entity-output',
  'domain/transition/unresolved-input',
  'domain/transition/unresolved-output',
  'domain/transition/undeclared-signature',
  'domain/kit/missing',
  'domain/file/parse-error',
  'domain/file/skipped',
]);

interface Members {
  /** resolved members: elements (by key) or named non-elements */
  names: { name: string; key: string | null }[];
  /** member texts that cannot be resolved to an element or a known non-element */
  unknown: string[];
}

/**
 * Extracts the domain of the project at `root`. Throws ProjectConfigError when the tsconfig is missing or invalid
 * (a configuration error, not an analysis result).
 */
export function analyzeDomain(root: string, options: DomainOptions = {}): DomainReport {
  const realRoot = realpathSync(resolve(root));
  const tsconfigRel = options.tsconfig ?? 'tsconfig.json';
  const configPath = resolve(realRoot, tsconfigRel);
  if (!existsSync(configPath)) throw new ProjectConfigError(`tsconfig not found: ${tsconfigRel}`);
  const maxFileBytes = options.maxFileBytes ?? DEFAULT_LIMITS.maxFileBytes;
  const order = options.order;

  /** project-relative contract path of an absolute path inside the root (not node_modules), or null */
  const relOf = (abs: string): string | null => {
    const r = relative(realRoot, abs);
    if (r === '' || r.startsWith('..') || isAbsolute(r) || r.split(sep).includes('node_modules')) return null;
    const c = toContractPath(r);
    return c.ok ? c.path : null;
  };

  const project = loadProject(configPath, { maxFileBytes, ...(order ? { arrange: (names: string[]) => arrange(names, order) } : {}) });
  const kitAbs = join(realRoot, DOMAIN_KIT_PATH);
  const source: DomainSource = openDomainSource(project, kitAbs);

  // Program files inside the root (visit order as requested); files outside the root are inputs the revision misses
  const files = new Map<string, string>(); // rel -> abs
  let outsideRoot = false;
  for (const abs of project.sourceFiles) {
    const rel = relOf(abs);
    if (rel === null) outsideRoot = true;
    else files.set(rel, abs);
  }

  const revisionPaths = [...new Set([...files.keys(), ...(relOf(configPath) ? [relOf(configPath) as string] : [])])].sort(compareStrings);
  const rev = revisionOfFiles(realRoot, revisionPaths, { maxFileBytes });
  const skippedPrefixes = rev.skipped.map((s) => s.path);
  const isSymlinked = (p: string): boolean => skippedPrefixes.some((s) => p === s || p.startsWith(`${s}/`));

  const diagnostics: DomainDiagnostic[] = [];
  const diag = (code: DomainDiagnosticCode, path: string, range: SourceRange | null, symbol: string | null, message: string): void => {
    diagnostics.push({ code, severity: WARNING_CODES.has(code) ? 'warning' : 'info', path, range, symbol, message });
  };

  /** a file the analysis can read: not huge, not a symlink, no syntax errors (otherwise reported once) */
  const readable = (rel: string, abs: string, inScope: boolean): boolean => {
    if (project.hugeFiles.has(abs) || isSymlinked(rel)) {
      if (inScope) diag('domain/file/skipped', rel, null, null, `${project.hugeFiles.has(abs) ? 'larger than the file size limit' : 'a symlink'}: its declarations are not known`);
      return false;
    }
    const sf = project.program.getSourceFile(abs);
    const errors = sf ? syntaxErrors(project.program, sf) : [];
    if (errors.length) {
      if (inScope) diag('domain/file/parse-error', rel, errors[0]?.range ?? null, null, `syntax error, its declarations are not known: ${errors[0]?.message ?? ''}`);
      return false;
    }
    return true;
  };

  const visit = order ? arrange([...files.keys()], order) : [...files.keys()];
  const contextFiles = new Map<string, string[]>();
  const elements: DomainElement[] = [];
  const elementsByKey = new Map<string, DomainElement>();
  const operationDecls: { element: DomainElement; decl: ExportedDecl }[] = [];

  for (const rel of visit) {
    const abs = files.get(rel) as string;
    const context = DOMAIN_FILE.exec(rel)?.[1] ?? null;
    if (context !== null) {
      contextFiles.set(context, [...(contextFiles.get(context) ?? []), rel]);
      if (!readable(rel, abs, true)) continue;
      for (const d of source.exportsOf(abs)) {
        const m = d.marker;
        const unclassified = (code: DomainDiagnosticCode, message: string) => diag(code, rel, d.range, d.name, message);
        if (m?.status === 'unresolved') {
          unclassified('domain/unclassified/unresolved-type', `the type ${m.text} does not resolve, so whether it is a marker is unknown`);
          continue;
        }
        if (d.heritageMarker) {
          unclassified('domain/unclassified/marker-misused', `a marker is declared with \`type ${d.name} = Marker<…>\`, not in an ${d.form} heritage clause`);
          continue;
        }
        if (!m) {
          if (d.form === 'function')
            unclassified(
              'domain/unclassified/function-declaration',
              `a \`function\` declaration cannot carry a marker: not shown as a business element. If it is a business operation, declare it as \`const ${d.name}: Operation<I, O, E> = …\``,
            );
          else unclassified('domain/unclassified/no-marker', 'no marker of the domain kit: not shown as a business element');
          continue;
        }
        const isOperation = m.marker === 'Operation';
        const formOk = isOperation ? d.form === 'const' : d.form === 'type-alias';
        if (!formOk) {
          unclassified(
            'domain/unclassified/marker-misused',
            isOperation ? `\`Operation\` is declared on a \`const\` (annotation or \`satisfies\`), not on a ${d.form}` : `\`${m.marker}\` is declared with \`type\`, not on a ${d.form}`,
          );
          continue;
        }
        const first = m.args[0];
        const element: DomainElement = {
          // the declaration space keeps a type and a value of the same name apart (`type X = State<…>` + `const X: Operation<…>`)
          id: `${rel}#${isOperation ? 'value' : 'type'}:${d.name}`,
          context,
          kind: MARKER_KIND[m.marker],
          name: d.name,
          path: rel,
          range: d.range,
          declaredName: !isOperation && first?.t === 'known' ? first.value : null,
        };
        elements.push(element);
        elementsByKey.set(d.key, element);
        if (isOperation) operationDecls.push({ element, decl: d });
      }
      continue;
    }
    // outside the scope: never an element. A marker use or an export of a misplaced `domain` directory is listed.
    if (rel === DOMAIN_KIT_PATH) continue;
    const segments = rel.split('/');
    const misplacedDomain = segments.slice(0, -1).includes('domain');
    if (!readable(rel, abs, false)) continue;
    for (const d of source.exportsOf(abs)) {
      if (d.marker?.status === 'marker' || d.heritageMarker)
        diag('domain/unclassified/outside-domain', rel, d.range, d.name, 'a domain kit marker outside packages/modules/<context>/domain/: not shown as a business element');
      else if (misplacedDomain)
        diag('domain/unclassified/outside-layout', rel, d.range, d.name, 'a domain directory outside packages/modules/<context>/domain/ (ADR-041): not analyzed as a business element');
    }
  }

  if (contextFiles.size > 0 && !source.kitFound)
    diag('domain/kit/missing', DOMAIN_KIT_PATH, null, null, 'the domain kit is not in the Program: no declaration can carry a marker');

  // ---- signatures and transition candidates --------------------------------------------------------------------
  const kindOf = (key: string | null): DomainElementKind | null => (key ? (elementsByKey.get(key)?.kind ?? null) : null);
  const membersOf = (e: TypeExpr | undefined, seen: ReadonlySet<string> = new Set()): Members => {
    if (!e) return { names: [], unknown: [] };
    switch (e.t) {
      case 'union': {
        const parts = e.members.map((m) => membersOf(m, seen));
        return { names: parts.flatMap((p) => p.names), unknown: parts.flatMap((p) => p.unknown) };
      }
      case 'known':
        return { names: [{ name: e.text, key: null }], unknown: [] };
      case 'opaque':
        return { names: [], unknown: [e.text] };
      case 'ref': {
        const t = e.target;
        if (!t || e.typeArgs) return { names: [], unknown: [e.text] };
        if (elementsByKey.has(t.key)) return { names: [{ name: t.name, key: t.key }], unknown: [] };
        const known = { names: [{ name: t.name, key: null }], unknown: [] };
        if (t.generic) return { names: [], unknown: [e.text] };
        // a library declaration (lib, node_modules, outside the root) cannot hold a state of the project
        if (t.ambient) return relOf(t.fileName) === null ? known : { names: [], unknown: [e.text] };
        if (t.form === 'type-alias') {
          const body = seen.has(t.key) ? null : source.bodyOf(t.key);
          return body ? membersOf(body, new Set([...seen, t.key])) : { names: [], unknown: [e.text] };
        }
        if (t.form === 'enum') return known;
        // an interface / class is a known non-state only when every declared member type is known and holds neither a
        // state nor an entity; a heritage clause, a method or an unannotated member may hide one: not guessed
        if (t.form === 'interface' || t.form === 'class') {
          if (seen.has(t.key)) return known; // a recursive shape: its members are being checked
          return holdsNoState(t.key, new Set([...seen, t.key])) ? known : { names: [], unknown: [e.text] };
        }
        return { names: [], unknown: [e.text] };
      }
    }
  };
  const holdsNoState = (key: string, seen: ReadonlySet<string>): boolean => {
    const shape = source.shapeOf(key);
    if (!shape) return false;
    return shape.every((m) => {
      const r = membersOf(m, seen);
      return r.unknown.length === 0 && !r.names.some((x) => kindOf(x.key) === 'state' || kindOf(x.key) === 'entity');
    });
  };
  const toMember = (m: { name: string; key: string | null }): SignatureMember => ({ name: m.name, element: m.key ? (elementsByKey.get(m.key)?.id ?? null) : null });

  const operations: DomainOperation[] = [];
  const transitions: TransitionCandidate[] = [];
  for (const { element: op, decl } of operationDecls) {
    const args = decl.marker?.status === 'marker' ? decl.marker.args : [];
    const note = (code: DomainDiagnosticCode, message: string) => diag(code, op.path, op.range, op.name, message);
    const [input, output, error] = args;
    if (args.length !== 3 || !input || !output || !error) {
      note('domain/transition/undeclared-signature', 'the operation does not declare `Operation<I, O, E>` with three type arguments: no candidate is derived');
      continue;
    }
    const ins = membersOf(input);
    const outs = membersOf(output);
    const errs = membersOf(error);
    operations.push({
      element: op.id,
      signature: { input: input.text, output: output.text, error: error.text },
      input: ins.names.map(toMember),
      output: outs.names.map(toMember),
      error: [...errs.names.map(toMember), ...errs.unknown.map((name) => ({ name, element: null }))],
    });
    for (const u of ins.unknown) note('domain/transition/unresolved-input', `input member ${u} cannot be resolved to declared states or to a type that holds none: no candidate from it`);
    for (const u of outs.unknown) note('domain/transition/unresolved-output', `output member ${u} cannot be resolved to declared states or to a type that holds none: no candidate to it`);
    for (const n of ins.names.filter((x) => kindOf(x.key) === 'entity'))
      note('domain/transition/entity-input', `input ${n.name} is an entity: which of its states is meant is not declared, no candidate from it`);
    for (const n of outs.names.filter((x) => kindOf(x.key) === 'entity'))
      note('domain/transition/entity-output', `output ${n.name} is an entity: which of its states is meant is not declared, no candidate to it`);
    const toStates = outs.names.filter((x) => kindOf(x.key) === 'state');
    const fromStates = ins.names.filter((x) => kindOf(x.key) === 'state');
    // creation (∅ → state) only when the whole input is known and holds neither a state nor an entity
    const creation = fromStates.length === 0 && ins.unknown.length === 0 && !ins.names.some((x) => kindOf(x.key) === 'entity');
    const froms: (string | null)[] = fromStates.length ? fromStates.map((x) => toMember(x).element) : creation ? [null] : [];
    const seenEdge = new Set<string>();
    for (const to of toStates)
      for (const from of froms) {
        const toId = toMember(to).element as string;
        const k = `${from ?? ''}>${toId}`;
        if (seenEdge.has(k)) continue;
        seenEdge.add(k);
        transitions.push({ kind: 'candidate', derivation: 'declared-signature', context: op.context, operation: op.id, from, to: toId });
      }
  }

  const contexts: DomainContext[] = [...contextFiles.entries()]
    .map(([name, fs]) => ({ name, files: [...fs].sort(compareStrings) }))
    .sort((a, b) => compareStrings(a.name, b.name));
  diagnostics.sort(compareDomainDiagnostics);
  const status = diagnostics.some((d) => d.severity === 'warning') ? 'partial' : 'complete';

  return {
    revision: rev.revision,
    revisionPartial: rev.partial || !rev.stable || outsideRoot,
    tsconfig: relOf(configPath) ?? tsconfigRel.split(sep).join('/'),
    kit: { path: DOMAIN_KIT_PATH, found: source.kitFound },
    status,
    contexts,
    elements: elements.sort((a, b) => compareStrings(a.path, b.path) || compareRange(a.range, b.range) || compareStrings(a.name, b.name)),
    operations: operations.sort((a, b) => compareStrings(a.element, b.element)),
    transitions: transitions.sort(
      (a, b) => compareStrings(a.operation, b.operation) || (a.from === null ? -1 : 0) - (b.from === null ? -1 : 0) || compareStrings(a.from ?? '', b.from ?? '') || compareStrings(a.to, b.to),
    ),
    diagnostics,
    notEvaluated: ['guard-conditions', 'invariants'],
  };
}
