// Extraction over a TypeScript-shaped AST + checker. Shared by the TS6 (classic, in-process) and TS7 (native, IPC)
// adapters; each adapter supplies the engine-specific calls. Static only: the target code is never imported or run.
import { existsSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { packageOf, rel } from './common.mjs';

const ROUTE_METHODS = new Set(['get', 'post', 'put', 'delete', 'patch', 'all']);
const TRPC_OPS = new Set(['query', 'mutate', 'subscribe']);
const norm = (s) => s.replace(/\s+/g, ' ').replace(/;\s*}/g, ' }').replace(/\s+/g, ' ').trim();

/**
 * @param {object} e engine adapter
 * @param {string} root project root
 * @param {string[]} files absolute source files (sorted)
 */
export function extractTs(e, root, files) {
  const K = e.SyntaxKind;
  const r = (f) => rel(root, f);
  const out = { edges: [], symbols: [], trpcCalls: [], tables: [], unions: [], signatures: [], routes: [], mounts: [], portsAdapters: [], diagnostics: [], unresolved: [] };

  const declFile = (sym) => {
    const d = sym ? e.declarations(sym)[0] : undefined;
    return d ? { file: r(d.fileName), node: d.node } : null;
  };
  const target = (sym) => (sym && e.isAlias(sym) ? e.aliased(sym) : sym);
  const textOf = (n) => n?.text;

  for (const file of files) {
    const sf = e.sourceFile(file);
    const from = r(file);
    if (!sf) {
      out.unresolved.push({ file: from, what: 'source-file', reason: 'not in program' });
      continue;
    }

    const relative = (t) => t.startsWith('./') || t.startsWith('../');
    const resolveSpecifier = (spec) => {
      let to = null;
      if (e.resolveModule) {
        const f = e.resolveModule(spec, sf);
        to = f ? r(f) : null;
      } else {
        // fallback for engines without a resolution call (TS 7.0.2): the declaration of the module symbol. Misses
        // modules without exports, and maps assets to an ambient `declare module '*.css'` (rejected below).
        const m = e.symbolAt(spec);
        const d = m ? declFile(m) : null;
        to = d && !(relative(spec.text) && d.file.startsWith('external:')) ? d.file : null;
      }
      // an external package is named by the specifier (`react`), not by the file TS picked (`@types/react`)
      if (to && to.startsWith('external:') && !relative(spec.text)) to = `external:${packageOf(spec.text)}`;
      // a relative import of an existing non-TS file (CSS, images): TS does not resolve it; the file itself is the target
      if (!to && relative(spec.text)) {
        const p = resolve(dirname(file), spec.text);
        if (existsSync(p) && statSync(p).isFile()) to = r(p);
      }
      return to;
    };
    const addEdge = (spec, kind, typeOnly) => {
      const to = resolveSpecifier(spec);
      out.edges.push({ from, specifier: spec.text, to, kind, typeOnly });
      if (!to) out.unresolved.push({ file: from, what: 'module', name: spec.text, reason: 'unresolved module' });
      return to;
    };

    const visit = (n) => {
      switch (n.kind) {
        case K.ImportDeclaration: {
          const c = n.importClause;
          const named = c?.namedBindings && c.namedBindings.kind === K.NamedImports ? c.namedBindings.elements : null;
          const typeOnly = !!c && (!!c.isTypeOnly || (!c.name && !!named && named.length > 0 && named.every((x) => x.isTypeOnly)));
          const to = addEdge(n.moduleSpecifier, 'import', typeOnly);
          if (to && !to.startsWith('external:') && named) {
            for (const el of named) {
              const imported = textOf(el.propertyName ?? el.name);
              const t = target(e.symbolAt(el.name));
              const d = t ? declFile(t) : null;
              out.symbols.push({ file: from, name: imported, definedIn: d ? d.file : null });
              if (!d) out.unresolved.push({ file: from, what: 'symbol', name: imported, reason: 'alias target has no declaration' });
            }
          }
          if (!to && named)
            for (const el of named) {
              out.symbols.push({ file: from, name: textOf(el.propertyName ?? el.name), definedIn: null });
              out.unresolved.push({ file: from, what: 'symbol', name: textOf(el.propertyName ?? el.name), reason: 'unresolved module' });
            }
          return;
        }
        case K.ExportDeclaration: {
          if (!n.moduleSpecifier) return;
          const els = n.exportClause && n.exportClause.kind === K.NamedExports ? n.exportClause.elements : null;
          const typeOnly = !!n.isTypeOnly || (!!els && els.length > 0 && els.every((x) => x.isTypeOnly));
          addEdge(n.moduleSpecifier, 'reexport', typeOnly);
          return;
        }
        case K.CallExpression: {
          const callee = n.expression;
          if (callee.kind === K.ImportKeyword && n.arguments[0]?.kind === K.StringLiteral) addEdge(n.arguments[0], 'dynamic', false);
          if (callee.kind === K.PropertyAccessExpression) {
            const op = textOf(callee.name);
            const recv = callee.expression;
            // tRPC: <client>.<...path>.<procedure>.(query|mutate|subscribe)()
            if (TRPC_OPS.has(op) && recv.kind === K.PropertyAccessExpression && recv.expression.kind === K.PropertyAccessExpression) {
              const sym = e.symbolAt(recv.name);
              const d = sym ? declFile(sym) : null;
              const path = e.text(recv).split('.').slice(1).join('.');
              const procedure = d && !d.file.startsWith('external:') ? `${d.file}#${textOf(recv.name)}` : null;
              out.trpcCalls.push({ file: from, path, op, procedure });
              if (!procedure) out.unresolved.push({ file: from, what: 'trpc', name: path, reason: 'procedure declaration not found' });
            }
            if ((ROUTE_METHODS.has(op) || op === 'route') && n.arguments[0]?.kind === K.StringLiteral) {
              // receiver may be a chain: x.get(...).post(...) -> root identifier x
              let root = recv;
              while (root.kind === K.CallExpression && root.expression.kind === K.PropertyAccessExpression) root = root.expression.expression;
              const t = root.kind === K.Identifier ? e.typeAt(root) : undefined;
              const isHono = t ? e.typeSymbolName(t) === 'Hono' : false;
              if (isHono && ROUTE_METHODS.has(op)) out.routes.push({ file: from, receiver: textOf(root), method: op.toUpperCase(), path: n.arguments[0].text });
              if (isHono && op === 'route' && n.arguments[1]?.kind === K.Identifier) out.mounts.push({ file: from, receiver: textOf(root), prefix: n.arguments[0].text, child: textOf(n.arguments[1]) });
            }
          }
          break;
        }
        case K.VariableDeclaration: {
          const init = n.initializer;
          if (init?.kind === K.CallExpression && init.expression.kind === K.Identifier && n.name.kind === K.Identifier) {
            const callee = declFile(target(e.symbolAt(init.expression)));
            if (callee && callee.file === 'external:drizzle-orm' && textOf(init.expression) === 'sqliteTable') {
              const sym = e.symbolAt(n.name);
              const cols = e.columnsOfTable(sym);
              const arg = init.arguments[1];
              const form = arg?.kind === K.ObjectLiteralExpression ? 'object' : arg?.kind === K.ArrowFunction || arg?.kind === K.FunctionExpression ? 'callback' : 'other';
              out.tables.push({ file: from, name: textOf(n.name), sqlName: init.arguments[0]?.text ?? null, form, columns: cols });
              if (!cols) out.unresolved.push({ file: from, what: 'table-columns', name: textOf(n.name), reason: 'no $inferSelect' });
            }
          }
          break;
        }
        case K.TypeAliasDeclaration: {
          const u = e.discriminatedUnion(e.symbolAt(n.name));
          if (u) out.unions.push({ file: from, name: textOf(n.name), ...u });
          break;
        }
        case K.FunctionDeclaration: {
          if (n.name && from.startsWith('packages/') && e.isExported(n)) {
            const s = e.signatureOf(n);
            if (s) out.signatures.push({ file: from, name: textOf(n.name), params: s.params.map((p) => `${p.name}: ${norm(p.type)}`), returns: norm(s.returns) });
          }
          break;
        }
        case K.ClassDeclaration: {
          for (const h of n.heritageClauses ?? []) {
            if (h.token !== K.ImplementsKeyword) continue;
            for (const t of h.types) {
              // TS6 / TS7.0: ExpressionWithTypeArguments.expression. TS7.1 RC: TypeReference.typeName (AST shape changed).
              const ex = t.expression ?? t.typeName;
              const d = declFile(target(e.symbolAt(ex)));
              out.portsAdapters.push({ adapter: `${from}#${textOf(n.name)}`, port: d ? `${d.file}#${textOf(ex)}` : null });
            }
          }
          break;
        }
      }
      e.forEachChild(n, visit);
    };
    e.forEachChild(sf, visit);
    for (const d of e.diagnostics(file)) out.diagnostics.push({ file: from, code: d });
  }
  return out;
}
