// TypeScript 6 classic Compiler API (in-process). `typescript` here is npm:@typescript/typescript6 (re-exports typescript@6).
import ts from 'typescript';
import { join } from 'node:path';

export function createTs6Engine(root) {
  const configPath = join(root, 'tsconfig.json');
  const parsed = ts.getParsedCommandLineOfConfigFile(configPath, {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: (d) => { throw new Error(ts.flattenDiagnosticMessageText(d.messageText, '\n')); } });
  const program = ts.createProgram({ rootNames: parsed.fileNames, options: parsed.options, projectReferences: parsed.projectReferences });
  const checker = program.getTypeChecker();
  const resolutionCache = ts.createModuleResolutionCache(root, (f) => (ts.sys.useCaseSensitiveFileNames ? f : f.toLowerCase()), parsed.options);

  return {
    name: 'ts6',
    version: ts.version,
    SyntaxKind: ts.SyntaxKind,
    sourceFile: (f) => program.getSourceFile(f),
    forEachChild: (n, cb) => ts.forEachChild(n, (c) => void cb(c)),
    text: (n) => n.getText(),
    symbolAt: (n) => checker.getSymbolAtLocation(n),
    // Module resolution through the public resolver (same options, same mode as the program), not through the symbol
    // of the specifier: a module without exports, or a non-TS asset matched by an ambient `declare module '*.css'`,
    // has no (or the wrong) module symbol.
    resolveModule(spec, sf) {
      const mode = ts.getModeForUsageLocation(sf, spec, parsed.options);
      const m = ts.resolveModuleName(spec.text, sf.fileName, parsed.options, ts.sys, resolutionCache, undefined, mode).resolvedModule;
      return m ? m.resolvedFileName : null;
    },
    isAlias: (s) => (s.flags & ts.SymbolFlags.Alias) !== 0,
    aliased: (s) => checker.getAliasedSymbol(s),
    declarations: (s) => (s.declarations ?? []).map((d) => ({ fileName: d.getSourceFile().fileName, node: d })),
    typeAt: (n) => checker.getTypeAtLocation(n),
    typeSymbolName: (t) => t.getSymbol()?.getName(),
    isExported: (n) => (ts.getCombinedModifierFlags(n) & ts.ModifierFlags.Export) !== 0,
    columnsOfTable(sym) {
      if (!sym) return null;
      const t = checker.getTypeOfSymbol(sym);
      const p = checker.getPropertyOfType(t, '$inferSelect');
      if (!p) return null;
      return checker.getPropertiesOfType(checker.getTypeOfSymbol(p)).map((x) => x.getName()).sort();
    },
    discriminatedUnion(sym) {
      if (!sym) return null;
      const t = checker.getDeclaredTypeOfSymbol(sym);
      if (!t.isUnion()) return null;
      const lit = (m) => {
        const o = new Map();
        for (const p of checker.getPropertiesOfType(m)) {
          const pt = checker.getTypeOfSymbol(p);
          if (pt.isStringLiteral()) o.set(p.getName(), pt.value);
        }
        return o;
      };
      const maps = t.types.map(lit);
      const keys = [...maps[0].keys()].filter((k) => maps.every((m) => m.has(k))).sort();
      if (!keys.length) return null;
      return { discriminant: keys[0], members: maps.map((m) => m.get(keys[0])).sort() };
    },
    signatureOf(decl) {
      const s = checker.getSignatureFromDeclaration(decl);
      if (!s) return null;
      return {
        params: s.getParameters().map((p) => ({ name: p.getName(), type: checker.typeToString(checker.getTypeOfSymbolAtLocation(p, decl)) })),
        returns: checker.typeToString(checker.getReturnTypeOfSignature(s)),
      };
    },
    diagnostics(f) {
      const sf = program.getSourceFile(f);
      return [...program.getSyntacticDiagnostics(sf), ...program.getSemanticDiagnostics(sf)].map((d) => d.code);
    },
    close() {},
  };
}
