// E29-01-AT02: no type of drizzle-orm is referenced by the domain or the application (shared, modules/*/domain,
// modules/*/application, in the starter and in the fixtures). The check uses the type checker (TypeScript 6 API,
// the `typescript` alias that typescript-eslint also uses): every identifier's symbol and every node's type is
// resolved, and a finding is a declaration in node_modules/drizzle-orm. So it also sees ORM types that arrive
// without an import of drizzle-orm (a port returning a row type inferred from a schema, a value typed by an adapter).
// tsconfig.inner.json and ESLint (eslint.config.js) forbid the imports; this check counts the references.
// Two probes (virtual files, the repository is not written) prove that the check finds both kinds of reference.
import { dirname, join, relative, sep } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const STARTER = join(import.meta.dirname, "../..");
const INNER = /(?:^|\/)packages\/(?:shared\/|modules\/[^/]+\/(?:domain|application)\/)/;
const DRIZZLE = `${sep}node_modules${sep}drizzle-orm${sep}`;
const PROBE_DIR = join(STARTER, "test/fixtures/booking/packages/modules/booking/application");

interface Finding {
  readonly file: string;
  readonly line: number;
  readonly text: string;
  readonly declaration: string;
}

function fromDrizzle(declarations: readonly ts.Declaration[] | undefined): string | null {
  for (const d of declarations ?? []) {
    const file = d.getSourceFile().fileName;
    if (file.split("/").join(sep).includes(DRIZZLE)) return relative(STARTER, file);
  }
  return null;
}

function typeFromDrizzle(checker: ts.TypeChecker, type: ts.Type, depth = 0): string | null {
  if (depth > 4) return null;
  const own = fromDrizzle(type.aliasSymbol?.declarations) ?? fromDrizzle(type.getSymbol()?.declarations);
  if (own) return own;
  const parts = type.isUnionOrIntersection() ? type.types : [];
  const args = [...(type.aliasTypeArguments ?? []), ...(type.flags & ts.TypeFlags.Object ? checker.getTypeArguments(type as ts.TypeReference) : [])];
  for (const part of [...parts, ...args]) {
    const found = typeFromDrizzle(checker, part, depth + 1);
    if (found) return found;
  }
  return null;
}

/** Drizzle references in the inner-layer files of the program (all of them, or those passing `only`). */
function scan(program: ts.Program, only: (file: string) => boolean = () => true): { files: string[]; findings: Finding[] } {
  const checker = program.getTypeChecker();
  const files: string[] = [];
  const findings: Finding[] = [];
  for (const source of program.getSourceFiles()) {
    const file = relative(STARTER, source.fileName).split(sep).join("/");
    if (file.startsWith("..") || file.includes("node_modules/") || !INNER.test(file) || !only(file)) continue;
    files.push(file);
    // Inside import / export declarations only the symbols are resolved (the checker has no type for those nodes).
    const visit = (node: ts.Node, inModuleSyntax = false): void => {
      let declaration: string | null = null;
      if (ts.isIdentifier(node)) {
        let symbol = checker.getSymbolAtLocation(node);
        if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
        declaration = fromDrizzle(symbol?.declarations);
      }
      const typed =
        ts.isExpression(node) || ts.isTypeNode(node) || ts.isVariableDeclaration(node) || ts.isParameter(node) || ts.isPropertySignature(node) || ts.isPropertyDeclaration(node);
      if (!declaration && !inModuleSyntax && typed) {
        declaration = typeFromDrizzle(checker, checker.getTypeAtLocation(node));
      }
      if (declaration) {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart(source));
        findings.push({ file, line: line + 1, text: node.getText(source).slice(0, 60), declaration });
        return; // one finding per outermost node
      }
      const moduleSyntax = inModuleSyntax || ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isImportEqualsDeclaration(node);
      ts.forEachChild(node, (child) => visit(child, moduleSyntax));
    };
    visit(source);
  }
  return { files, findings };
}

function createProgram(extra: Record<string, string> = {}): ts.Program {
  const configPath = join(STARTER, "tsconfig.test.json");
  const read = ts.readConfigFile(configPath, (p) => ts.sys.readFile(p));
  const parsed = ts.parseJsonConfigFileContent(read.config, ts.sys, dirname(configPath));
  const host = ts.createCompilerHost(parsed.options);
  const getSourceFile = host.getSourceFile.bind(host);
  const fileExists = host.fileExists.bind(host);
  const readFile = host.readFile.bind(host);
  host.getSourceFile = (name, version, onError, create) =>
    name in extra ? ts.createSourceFile(name, extra[name] ?? "", version) : getSourceFile(name, version, onError, create);
  host.fileExists = (name) => name in extra || fileExists(name);
  host.readFile = (name) => extra[name] ?? readFile(name);
  return ts.createProgram({ rootNames: [...parsed.fileNames, ...Object.keys(extra)], options: parsed.options, host });
}

describe("AT02: drizzle-orm types in the domain and the application", () => {
  it("are referenced 0 times", () => {
    const { files, findings } = scan(createProgram());
    // The scan saw the starter's shared kit and the fixture's domain and application (not an empty set).
    expect(files).toContain("packages/shared/result.ts");
    expect(files).toContain("packages/shared/persistence-error.ts");
    expect(files).toContain("test/fixtures/booking/packages/modules/booking/domain/booking.ts");
    expect(files).toContain("test/fixtures/booking/packages/modules/booking/application/ports.ts");
    expect(findings).toEqual([]);
  });

  it("the check finds a direct import and an inferred row type (probes)", () => {
    const direct = join(PROBE_DIR, "probe-direct.ts");
    const inferred = join(PROBE_DIR, "probe-inferred.ts");
    const program = createProgram({
      [direct]: `import type { SQL } from "drizzle-orm";\nexport interface Leak { readonly where: SQL }\n`,
      // No import of drizzle-orm: the row type comes from the adapter's schema.
      [inferred]: `import { bookings } from "../adapters/schema";\nexport type Row = typeof bookings.$inferSelect;\nexport const idOf = (row: Row): string => row.id;\n`,
    });
    const { findings } = scan(program, (file) => file.includes("/probe-"));
    const byFile = (name: string) => findings.filter((f) => f.file.endsWith(name));
    expect(byFile("probe-direct.ts").length).toBeGreaterThan(0);
    expect(byFile("probe-direct.ts")[0]?.declaration).toMatch(/^node_modules\/drizzle-orm\//);
    expect(byFile("probe-inferred.ts").length).toBeGreaterThan(0);
    // Found after the import line too: in the row type and in the function that takes it.
    expect(byFile("probe-inferred.ts").filter((f) => f.line > 1).length).toBeGreaterThan(0);
  });
});
