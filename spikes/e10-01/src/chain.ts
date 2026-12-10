// Extracts "screen -> tRPC procedure -> use-case -> port -> adapter -> table" chains statically, with the
// TypeScript checker (ADR-052). Links are resolved only through symbols and declared types; a link that needs
// a naming convention instead (the VideoQ use-case bus `ctx.call('<name>')`) is reported with `via`.
import ts from 'typescript';
import type { Project } from './project.ts';
import { classifier, type RuleSet } from './rules.ts';

export interface Link {
  readonly name: string;
  readonly file: string;
  readonly line: number;
}

export interface Chain {
  readonly screen: Link;
  readonly call: string;
  readonly procedure: Link | null;
  /** `type` = resolved through symbols only; `registry-convention` = matched a string key to a handler map entry */
  readonly procedureToUseCase: 'type' | 'registry-convention' | 'unknown';
  readonly handler: Link | null;
  readonly useCases: readonly Link[];
  readonly ports: readonly Link[];
  readonly adapters: readonly Link[];
  readonly tables: readonly string[];
  /** ports without an adapter class/factory (wired by an inline object in the composition root) */
  readonly portsWithoutAdapter: readonly string[];
  readonly hops: number;
}

const OPS = new Set(['query', 'mutate']);

export function extractChains(p: Project, rules: RuleSet): Chain[] {
  const classify = classifier(rules);
  const role = (file: string, r: string) => {
    const c = classify(file);
    return !!c && (rules.roles[r] ?? []).includes(c.type);
  };
  const { checker, program } = p;
  const sf = (rel: string) => program.getSourceFile(p.abs(rel))!;
  const link = (n: ts.Node, name: string): Link => {
    const s = n.getSourceFile();
    return { name, file: p.rel(s.fileName), line: s.getLineAndCharacterOfPosition(n.getStart(s)).line + 1 };
  };
  const decl = (n: ts.Node): ts.Declaration | undefined => {
    let s = checker.getSymbolAtLocation(n);
    if (s && s.flags & ts.SymbolFlags.Alias) s = checker.getAliasedSymbol(s);
    return s?.declarations?.[0];
  };
  const inProject = (d: ts.Node | undefined) => !!d && !d.getSourceFile().fileName.includes('/node_modules/');
  const nameOf = (d: ts.Declaration) => {
    const n = (d as { name?: ts.Node }).name;
    return n && (ts.isIdentifier(n) || ts.isStringLiteral(n)) ? n.text : '<anonymous>';
  };

  // ports: interfaces; adapters: classes implementing them or functions whose declared return type is one
  const adaptersOf = new Map<ts.Declaration, Link[]>();
  for (const file of p.files.filter((f) => role(f, 'adapter'))) {
    const visit = (n: ts.Node) => {
      if (ts.isClassDeclaration(n) && n.name)
        for (const h of n.heritageClauses ?? [])
          if (h.token === ts.SyntaxKind.ImplementsKeyword)
            for (const t of h.types) {
              const d = decl(t.expression);
              if (d && ts.isInterfaceDeclaration(d)) adaptersOf.set(d, [...(adaptersOf.get(d) ?? []), link(n, n.name.text)]);
            }
      if (ts.isFunctionDeclaration(n) && n.name && n.type && ts.isTypeReferenceNode(n.type)) {
        const d = decl(n.type.typeName);
        if (d && ts.isInterfaceDeclaration(d)) adaptersOf.set(d, [...(adaptersOf.get(d) ?? []), link(n, n.name.text)]);
      }
      ts.forEachChild(n, visit);
    };
    visit(sf(file));
  }

  // handler map entries: `'<procedure.name>': ...` object properties in handler files (VideoQ shape only)
  const handlerEntries = new Map<string, ts.PropertyAssignment>();
  for (const file of p.files.filter((f) => role(f, 'handler'))) {
    const visit = (n: ts.Node) => {
      if (ts.isPropertyAssignment(n) && ts.isStringLiteral(n.name)) handlerEntries.set(n.name.text, n);
      ts.forEachChild(n, visit);
    };
    visit(sf(file));
  }

  const callsIn = (root: ts.Node): ts.CallExpression[] => {
    const out: ts.CallExpression[] = [];
    const visit = (n: ts.Node) => {
      if (ts.isCallExpression(n)) out.push(n);
      ts.forEachChild(n, visit);
    };
    visit(root);
    return out;
  };
  const calleeName = (c: ts.CallExpression) => (ts.isPropertyAccessExpression(c.expression) ? c.expression.name : c.expression);

  const useCasesFrom = (root: ts.Node, depth: number): ts.Declaration[] => {
    const found: ts.Declaration[] = [];
    for (const c of callsIn(root)) {
      const d = decl(calleeName(c));
      if (!inProject(d)) continue;
      if (role(p.rel(d!.getSourceFile().fileName), 'usecase')) found.push(d!);
      else if (depth > 0 && (ts.isFunctionDeclaration(d!) || ts.isPropertyAssignment(d!) || ts.isMethodDeclaration(d!))) found.push(...useCasesFrom(d!, depth - 1));
    }
    return [...new Set(found)];
  };

  const chains: Chain[] = [];
  for (const file of p.files.filter((f) => role(f, 'screen'))) {
    for (const call of callsIn(sf(file))) {
      const callee = call.expression;
      if (!ts.isPropertyAccessExpression(callee) || !OPS.has(callee.name.text)) continue;
      const recv = callee.expression;
      if (!ts.isPropertyAccessExpression(recv)) continue;
      const callPath = recv.getText().split('.').slice(1).join('.');
      const pd = decl(recv.name);
      const procedure = pd && inProject(pd) && role(p.rel(pd.getSourceFile().fileName), 'procedure') ? pd : undefined;
      let via: Chain['procedureToUseCase'] = 'unknown';
      let handler: Link | null = null;
      let ucs: ts.Declaration[] = [];
      if (procedure) {
        ucs = useCasesFrom(procedure, 1);
        if (ucs.length) via = 'type';
        else
          for (const c of callsIn(procedure)) {
            const key = c.arguments[0];
            if (ts.isPropertyAccessExpression(c.expression) && c.expression.name.text === 'call' && key && ts.isStringLiteral(key)) {
              const entry = handlerEntries.get(key.text);
              if (entry) {
                handler = link(entry, key.text);
                ucs = useCasesFrom(entry, 1);
                if (ucs.length) via = 'registry-convention';
              }
            }
          }
      }
      const ports = new Map<ts.Declaration, Link>();
      for (const uc of ucs)
        for (const c of callsIn(uc)) {
          const d = decl(calleeName(c));
          if (d && inProject(d) && ts.isMethodSignature(d) && ts.isInterfaceDeclaration(d.parent)) ports.set(d.parent, link(d.parent, d.parent.name.text));
        }
      const adapters: Link[] = [];
      const tables = new Set<string>();
      const without: string[] = [];
      for (const [pd2, pl] of ports) {
        const as = adaptersOf.get(pd2) ?? [];
        if (!as.length) without.push(pl.name);
        for (const a of as) {
          adapters.push(a);
          const adecl = sf(a.file);
          const visit = (n: ts.Node) => {
            if (ts.isIdentifier(n)) {
              const d = decl(n);
              if (d && ts.isVariableDeclaration(d) && d.initializer && ts.isCallExpression(d.initializer) && d.initializer.expression.getText() === 'sqliteTable' && role(p.rel(d.getSourceFile().fileName), 'schema')) {
                const a0 = d.initializer.arguments[0];
                if (a0 && ts.isStringLiteral(a0)) tables.add(a0.text);
              }
            }
            ts.forEachChild(n, visit);
          };
          visit(adecl);
        }
      }
      const ucLinks = ucs.map((d) => link(d, nameOf(d)));
      const hops = (procedure ? 1 : 0) + (ucLinks.length ? 1 : 0) + (ports.size ? 1 : 0) + (adapters.length ? 1 : 0) + (tables.size ? 1 : 0);
      chains.push({
        screen: link(call, file),
        call: `${callPath}.${callee.name.text}`,
        procedure: procedure ? link(procedure, nameOf(procedure)) : null,
        procedureToUseCase: via,
        handler,
        useCases: ucLinks,
        ports: [...ports.values()].sort((a, b) => a.name.localeCompare(b.name)),
        adapters: adapters.sort((a, b) => a.name.localeCompare(b.name)),
        tables: [...tables].sort(),
        portsWithoutAdapter: without.sort(),
        hops,
      });
    }
  }
  return chains;
}
