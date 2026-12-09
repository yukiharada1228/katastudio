// TypeScript 7 native API: a JS client that spawns the bundled Go `tsc` binary and talks MessagePack over stdio.
// variant '70' = typescript@7.0.2 (`typescript/unstable/*`), '71' = typescript@7.1.1-rc (`typescript/sync`, `typescript/ast`).
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

export async function createTs7Engine(root, variant) {
  const pkg = variant === '70' ? '@typescript/native' : '@typescript/native71';
  const sub = variant === '70' ? 'unstable/' : '';
  const sync = await import(`${pkg}/${sub}sync`);
  const { SyntaxKind } = await import(`${pkg}/${sub}ast`);
  const version = require(`${pkg}/package.json`).version;
  const { API, SymbolFlags } = sync;
  const K = SyntaxKind;

  const api = new API({ cwd: root });
  const configPath = join(root, 'tsconfig.json');
  const snapshot = variant === '70' ? api.updateSnapshot({ openProjects: [configPath] }) : api.createSnapshot({ openProjects: [configPath] });
  const project = snapshot.getProjects()[0];
  if (!project) throw new Error('project not loaded');
  const { program, checker } = project;

  return {
    name: `ts7-${variant}`,
    version,
    SyntaxKind,
    sourceFile: (f) => program.getSourceFile(f),
    forEachChild: (n, cb) => n.forEachChild((c) => void cb(c)),
    text: (n) => n.getText(),
    symbolAt: (n) => checker.getSymbolAtLocation(n),
    // 7.1: Program.getResolvedModuleFromModuleSpecifier. 7.0.2 has no module resolution call on Program (its
    // sync/api.d.ts has neither getResolvedModule nor resolveModuleName), so the extractor falls back to the symbol of
    // the specifier there.
    resolveModule:
      variant === '70'
        ? undefined
        : (spec, sf) => {
            const m = program.getResolvedModuleFromModuleSpecifier(spec, sf.fileName);
            return m ? m.resolvedFileName : null;
          },
    isAlias: (s) => (s.flags & SymbolFlags.Alias) !== 0,
    aliased: (s) => checker.getAliasedSymbol(s),
    // NodeHandle.path is a canonical (lower-cased on case-insensitive file systems) path, so resolve to the node and
    // read SourceFile.fileName instead.
    declarations: (s) =>
      (s.declarations ?? []).map((h) => {
        const node = h.resolve(project);
        return { fileName: node ? node.getSourceFile().fileName : h.path, node };
      }),
    typeAt: (n) => checker.getTypeAtLocation(n),
    typeSymbolName: (t) => t.getSymbol()?.name,
    isExported: (n) => (n.modifiers ?? []).some((m) => m.kind === K.ExportKeyword),
    columnsOfTable(sym) {
      if (!sym) return null;
      const t = checker.getTypeOfSymbol(sym);
      const p = t && checker.getPropertyOfType(t, '$inferSelect');
      if (!p) return null;
      return checker.getPropertiesOfType(checker.getTypeOfSymbol(p)).map((x) => x.name).sort();
    },
    discriminatedUnion(sym) {
      if (!sym) return null;
      const t = checker.getDeclaredTypeOfSymbol(sym);
      if (!t.isUnionType()) return null;
      const lit = (m) => {
        const o = new Map();
        for (const p of checker.getPropertiesOfType(m)) {
          const pt = checker.getTypeOfSymbol(p);
          if (pt?.isStringLiteralType()) o.set(p.name, pt.value);
        }
        return o;
      };
      const maps = t.getTypes().map(lit);
      const keys = [...maps[0].keys()].filter((k) => maps.every((m) => m.has(k))).sort();
      if (!keys.length) return null;
      return { discriminant: keys[0], members: maps.map((m) => m.get(keys[0])).sort() };
    },
    signatureOf(decl) {
      const s = checker.getSignatureFromDeclaration(decl);
      if (!s) return null;
      return {
        params: s.getParameters().map((p) => ({ name: p.name, type: checker.typeToString(checker.getTypeOfSymbol(p)) })),
        returns: checker.typeToString(checker.getReturnTypeOfSignature(s)),
      };
    },
    diagnostics: (f) => [...program.getSyntacticDiagnostics(f), ...program.getSemanticDiagnostics(f)].map((d) => d.code),
    close() {
      api.close();
    },
  };
}
