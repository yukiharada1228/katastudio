// oxc-parser (syntax + module record) + oxc-resolver (tsconfig paths, package exports). No type checker:
// anything that needs types is reported as unresolved instead of guessed.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { parseSync } from 'oxc-parser';
import { ResolverFactory } from 'oxc-resolver';
import { rel } from './common.mjs';

const require = createRequire(import.meta.url);
const ROUTE_METHODS = new Set(['get', 'post', 'put', 'delete', 'patch', 'all']);
const TRPC_OPS = new Set(['query', 'mutate', 'subscribe']);
const norm = (s) => s.replace(/\s+/g, ' ').replace(/;\s*}/g, ' }').replace(/\s+/g, ' ').trim();

export function oxcVersions() {
  return { 'oxc-parser': require('oxc-parser/package.json').version, 'oxc-resolver': require('oxc-resolver/package.json').version };
}

function walk(node, cb) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const n of node) walk(n, cb);
    return;
  }
  if (typeof node.type === 'string') cb(node);
  for (const k in node) {
    if (k === 'parent') continue;
    const v = node[k];
    if (v && typeof v === 'object') walk(v, cb);
  }
}
const unparen = (n) => (n && n.type === 'ParenthesizedExpression' ? unparen(n.expression) : n);

export function extractOxc(root, files) {
  const resolver = new ResolverFactory({
    tsconfig: { configFile: join(root, 'tsconfig.json'), references: 'auto' },
    conditionNames: ['types', 'import', 'default'],
    extensions: ['.ts', '.tsx', '.d.ts', '.mts', '.d.mts', '.js', '.mjs', '.json'],
    mainFields: ['types', 'module', 'main'],
  });
  const r = (f) => rel(root, f);
  const cache = new Map();
  const parse = (file) => {
    let p = cache.get(file);
    if (!p) {
      const src = readFileSync(file, 'utf8');
      const res = parseSync(file, src, { lang: file.endsWith('.tsx') ? 'tsx' : 'ts', sourceType: 'module' });
      p = { src, program: res.program, module: res.module, errors: res.errors };
      cache.set(file, p);
    }
    return p;
  };
  const resolve = (file, spec) => {
    const res = resolver.resolveFileSync(file, spec);
    return res.path ?? null;
  };
  const localExports = (p) => {
    const names = new Set();
    for (const st of p.program.body) {
      if (st.type !== 'ExportNamedDeclaration' || !st.declaration) continue;
      const d = st.declaration;
      if (d.id?.name) names.add(d.id.name);
      if (d.type === 'VariableDeclaration') for (const v of d.declarations) if (v.id.type === 'Identifier') names.add(v.id.name);
    }
    return names;
  };
  /** Follows re-exports (barrels) to the file that declares `name`. Returns { file } or null. */
  const trace = (file, name, seen = new Set()) => {
    const key = `${file}\0${name}`;
    if (seen.has(key)) return null;
    seen.add(key);
    if (!file.startsWith('/') || file.includes('/node_modules/')) return { file };
    const p = parse(file);
    if (localExports(p).has(name)) return { file };
    const stars = [];
    for (const ex of p.module.staticExports) {
      for (const en of ex.entries) {
        if (en.exportName.kind === 'Name' && en.exportName.name === name) {
          if (!en.moduleRequest) {
            const imp = p.module.staticImports.flatMap((i) => i.entries.map((e) => ({ i, e }))).find(({ e }) => e.localName.value === en.localName.name);
            if (!imp) return { file };
            const t = resolve(file, imp.i.moduleRequest.value);
            return t ? trace(t, imp.e.importName.name ?? 'default', seen) : null;
          }
          const t = resolve(file, en.moduleRequest.value);
          if (!t) return null;
          if (en.importName.kind === 'All') return { file: t };
          return trace(t, en.importName.name, seen);
        }
        if (en.exportName.kind === 'None' && en.moduleRequest && (en.importName.kind === 'AllButDefault' || en.importName.kind === 'All')) stars.push(en.moduleRequest.value);
      }
    }
    for (const s of stars) {
      const t = resolve(file, s);
      const hit = t && trace(t, name, seen);
      if (hit) return hit;
    }
    return null;
  };

  const out = { edges: [], symbols: [], trpcCalls: [], tables: [], unions: [], signatures: [], routes: [], mounts: [], portsAdapters: [], diagnostics: [], unresolved: [] };
  for (const file of files) {
    const from = r(file);
    const p = parse(file);
    for (const err of p.errors) out.diagnostics.push({ file: from, code: `oxc:${err.code?.name ?? err.message}` });
    const edge = (spec, kind, typeOnly) => {
      const t = resolve(file, spec);
      const to = t ? r(t) : null;
      out.edges.push({ from, specifier: spec, to, kind, typeOnly });
      if (!to) out.unresolved.push({ file: from, what: 'module', name: spec, reason: 'unresolved module' });
      return t;
    };
    const importBinding = new Map(); // local name -> { spec, imported, target }
    for (const im of p.module.staticImports) {
      const typeOnly = im.entries.length > 0 && im.entries.every((e) => e.isType);
      const t = edge(im.moduleRequest.value, 'import', typeOnly);
      for (const e of im.entries) {
        importBinding.set(e.localName.value, { spec: im.moduleRequest.value, imported: e.importName.name, target: t });
        if (e.importName.kind !== 'Name') continue;
        if (t && r(t).startsWith('external:')) continue;
        const hit = t ? trace(t, e.importName.name) : null;
        out.symbols.push({ file: from, name: e.importName.name, definedIn: hit ? r(hit.file) : null });
        if (!hit) out.unresolved.push({ file: from, what: 'symbol', name: e.importName.name, reason: t ? 'not found through re-exports' : 'unresolved module' });
      }
    }
    for (const ex of p.module.staticExports) {
      const withReq = ex.entries.filter((e) => e.moduleRequest);
      if (!withReq.length) continue;
      edge(withReq[0].moduleRequest.value, 'reexport', withReq.every((e) => e.isType));
    }
    for (const d of p.module.dynamicImports) {
      const raw = p.src.slice(d.moduleRequest.start, d.moduleRequest.end);
      const m = /^(['"])(.*)\1$/.exec(raw);
      if (m) edge(m[2], 'dynamic', false);
      else out.unresolved.push({ file: from, what: 'dynamic-import', name: raw, reason: 'non-literal specifier' });
    }

    const honoVars = new Set();
    const fromPkg = (local, pkg, imported) => {
      const b = importBinding.get(local);
      return !!b && b.spec === pkg && b.imported === imported;
    };
    walk(p.program, (n) => {
      if (n.type === 'VariableDeclarator' && n.id.type === 'Identifier') {
        const init = unparen(n.init);
        if (init?.type === 'NewExpression' && init.callee.type === 'Identifier' && fromPkg(init.callee.name, 'hono', 'Hono')) honoVars.add(n.id.name);
      }
    });
    walk(p.program, (n) => {
      switch (n.type) {
        case 'CallExpression': {
          const c = n.callee;
          if (c.type !== 'MemberExpression' || c.computed || c.property.type !== 'Identifier') break;
          const op = c.property.name;
          const recv = c.object;
          if (TRPC_OPS.has(op) && recv.type === 'MemberExpression' && recv.object.type === 'MemberExpression') {
            const path = p.src.slice(recv.start, recv.end).split('.').slice(1).join('.');
            out.trpcCalls.push({ file: from, path, op, procedure: null });
            out.unresolved.push({ file: from, what: 'trpc', name: path, reason: 'needs type information (no checker in oxc)' });
          }
          const a0 = n.arguments[0];
          let root = recv;
          while (root.type === 'CallExpression' && root.callee.type === 'MemberExpression') root = root.callee.object;
          if (root.type === 'Identifier' && honoVars.has(root.name) && a0?.type === 'Literal' && typeof a0.value === 'string') {
            if (ROUTE_METHODS.has(op)) out.routes.push({ file: from, receiver: root.name, method: op.toUpperCase(), path: a0.value });
            if (op === 'route' && n.arguments[1]?.type === 'Identifier') out.mounts.push({ file: from, receiver: root.name, prefix: a0.value, child: n.arguments[1].name });
          }
          break;
        }
        case 'VariableDeclarator': {
          const init = unparen(n.init);
          if (init?.type === 'CallExpression' && init.callee.type === 'Identifier' && fromPkg(init.callee.name, 'drizzle-orm/sqlite-core', 'sqliteTable') && n.id.type === 'Identifier') {
            const arg = unparen(init.arguments[1]);
            let cols = null;
            let form = 'other';
            const keysOf = (o) => (o.properties.every((x) => x.type === 'Property' && !x.computed && x.key.type === 'Identifier') ? o.properties.map((x) => x.key.name).sort() : null);
            if (arg?.type === 'ObjectExpression') {
              form = 'object';
              cols = keysOf(arg);
            } else if (arg?.type === 'ArrowFunctionExpression' || arg?.type === 'FunctionExpression') {
              form = 'callback';
              const body = unparen(arg.body);
              if (body?.type === 'ObjectExpression') cols = keysOf(body);
            }
            const a0 = init.arguments[0];
            out.tables.push({ file: from, name: n.id.name, sqlName: a0?.type === 'Literal' ? a0.value : null, form, columns: cols });
            if (!cols) out.unresolved.push({ file: from, what: 'table-columns', name: n.id.name, reason: 'columns not a literal object' });
          }
          break;
        }
        case 'TSTypeAliasDeclaration': {
          const t = n.typeAnnotation;
          if (t.type !== 'TSUnionType') break;
          if (!t.types.every((m) => m.type === 'TSTypeLiteral')) {
            out.unresolved.push({ file: from, what: 'union', name: n.id.name, reason: 'members are type references (needs checker)' });
            break;
          }
          const maps = t.types.map((m) => {
            const o = new Map();
            for (const s of m.members) {
              const lit = s.type === 'TSPropertySignature' && s.key.type === 'Identifier' ? s.typeAnnotation?.typeAnnotation : null;
              if (lit?.type === 'TSLiteralType' && typeof lit.literal.value === 'string') o.set(s.key.name, lit.literal.value);
            }
            return o;
          });
          const keys = [...maps[0].keys()].filter((k) => maps.every((m) => m.has(k))).sort();
          if (keys.length) out.unions.push({ file: from, name: n.id.name, discriminant: keys[0], members: maps.map((m) => m.get(keys[0])).sort() });
          break;
        }
        case 'ExportNamedDeclaration': {
          const d = n.declaration;
          if (d?.type === 'FunctionDeclaration' && from.startsWith('packages/')) {
            const slice = (x) => (x ? norm(p.src.slice(x.typeAnnotation.start, x.typeAnnotation.end)) : 'unknown');
            out.signatures.push({ file: from, name: d.id.name, params: d.params.map((x) => `${x.name}: ${slice(x.typeAnnotation)}`), returns: slice(d.returnType) });
          }
          break;
        }
        case 'ClassDeclaration': {
          for (const im of n.implements ?? []) {
            const id = im.expression;
            if (id.type !== 'Identifier') continue;
            const b = importBinding.get(id.name);
            const hit = b?.target ? trace(b.target, b.imported) : localExports(p).has(id.name) ? { file } : null;
            out.portsAdapters.push({ adapter: `${from}#${n.id.name}`, port: hit ? `${r(hit.file)}#${id.name}` : null });
          }
          break;
        }
      }
    });
  }
  return out;
}
