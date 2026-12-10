// Design §9.1.1 / ADR-016: tables come only from generated migrations applied by Wrangler. `drizzle-kit push`
// (changes the database without a migration), drizzle-kit's other database commands and its programmatic API,
// Drizzle's migrator (`__drizzle_migrations`, a second history) and DDL run by the app are not used. drizzle-kit is
// started only by scripts/db/lib/drizzle-kit.ts, which runs `generate` and `check` and nothing else.
//
// This is a static check of the app's files, not a sandbox. What it reads:
// - package.json scripts (any mention of drizzle-kit), and every file a script names by a relative path;
// - every JS/TS file of the app (all folders except node_modules, build output and Wrangler state), parsed with
//   TypeScript so that comments are ignored and strings spread over several lines, joined with `+`, written as
//   template literals or passed as separate array elements / call arguments (["drizzle-kit", "push"]) are read as
//   one command line;
// - shell, PowerShell, batch and Python files and Makefiles anywhere in the app (text, comments included).
// What it cannot see: names built at run time (a variable holding "push", string methods, decoding), code outside the
// app folder, and programs started without a file in the app. db:check is a guard against mistakes and the usual
// spellings; the review of the change and the generated-app boundaries (ADR-016, ADR-031) remain the controls.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { isAbsolute, join, normalize, relative, sep } from "node:path";
import ts from "typescript";

export interface PolicyFinding {
  readonly rule: "drizzle-kit-push" | "drizzle-kit-command" | "drizzle-kit-api" | "drizzle-migrator" | "startup-ddl";
  /** `package.json#scripts.<name>` or `<file>:<line>`. */
  readonly where: string;
  readonly text: string;
  readonly message: string;
}

const MESSAGES: Record<PolicyFinding["rule"], string> = {
  "drizzle-kit-push": "drizzle-kit push changes the database without a migration. Change the schema, then run npm run db:generate and npm run db:migrate:local.",
  "drizzle-kit-command": "drizzle-kit is started only by npm run db:generate and npm run db:check (scripts/db/lib/drizzle-kit.ts), which run generate and check and nothing else.",
  "drizzle-kit-api": "drizzle-kit's programmatic API (drizzle-kit/api-*, drizzle-kit/cli, drizzle-kit/payload/*) can push a schema to a database. Use npm run db:generate and npm run db:migrate:local.",
  "drizzle-migrator": "Drizzle's migrator keeps a second history (__drizzle_migrations). Migrations are applied by Wrangler: npm run db:migrate:local.",
  "startup-ddl": "The app does not create or change tables itself. Declare tables in the schema and generate a migration (npm run db:generate).",
};
/** When one place matches several drizzle-kit rules, the first one here is reported. */
const KIT_ORDER: readonly PolicyFinding["rule"][] = ["drizzle-kit-push", "drizzle-kit-api", "drizzle-kit-command"];

const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const SHELL = /(?:\.(?:sh|bash|zsh|ksh|fish|ps1|psm1|cmd|bat|py)|^(?:Makefile|GNUmakefile|makefile|justfile))$/;
const SKIP_DIRS = new Set(["node_modules", ".git", "dist", ".wrangler", "storybook-static", "coverage", "logs"]);
/**
 * The only files exempt from the drizzle-kit rules: the runner (the one place that starts drizzle-kit, with a fixed
 * list of commands) and this checker (its rules and messages); the test that feeds it negative fixtures is not
 * scanned. Every other file, including any other file under scripts/db/, is checked.
 */
const KIT_EXEMPT = new Set(["scripts/db/lib/drizzle-kit.ts", "scripts/db/lib/policy.ts"]);
const FIXTURES = new Set(["test/contract/db-scripts.test.ts"]);
/** Folders whose code runs in the app (Workers): DDL there would create or change tables at run time. */
const APP_CODE = /^(?:apps|packages)\//;

const PUSH = /\bdrizzle-kit\b[\s\S]*?\bpush\b/;
/**
 * drizzle-kit as a command word followed by one of its commands that read or change a database, start a server or
 * export DDL (options in between allowed). Only `generate` and `check` are run; prose such as "drizzle-kit needs ..."
 * is not a command.
 */
const KIT_DB_COMMAND = /(?:^|[\s/\\"'`])drizzle-kit(?:\.c?js)?(?:\s+--?[\w-]+(?:=\S*)?)*\s+(?:push|migrate|up|pull|introspect|studio|mcp|export|drop)\b/;
/** drizzle-kit as a whole value or a path segment (the package folder, node_modules/.bin/drizzle-kit, a subpath). */
const KIT_PATH = /(?:^|[\s/\\])drizzle-kit(?:[/\\]|$)/;
const KIT_API = /(?:^|[\s/\\])drizzle-kit[/\\](?:api|cli|payload)\b/;
const MIGRATOR = /\bdrizzle-orm\/[\w-]+(?:\/[\w-]+)*\/migrator\b/;
const DDL = /\b(?:CREATE|ALTER|DROP)\s+(?:(?:TEMP|TEMPORARY|UNIQUE|VIRTUAL)\s+)?(?:TABLE|INDEX|VIEW|TRIGGER)\b/i;

const posix = (p: string) => p.split(sep).join("/");

function walk(root: string, dir: string, out: string[]): void {
  if (!existsSync(dir)) return;
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    const st = statSync(p);
    if (st.isDirectory()) {
      if (!SKIP_DIRS.has(n)) walk(root, p, out);
    } else if (SOURCE.test(n) || SHELL.test(n)) {
      out.push(posix(relative(root, p)));
    }
  }
}

/** The kit rules a command line or string value matches (strongest first). */
function kitRules(value: string, opts: { readonly bareImport: boolean }): PolicyFinding["rule"][] {
  const rules: PolicyFinding["rule"][] = [];
  if (PUSH.test(value)) rules.push("drizzle-kit-push");
  if (KIT_API.test(value)) rules.push("drizzle-kit-api");
  // `import { defineConfig } from "drizzle-kit"` (drizzle.config.ts) is the package's config helper only.
  if (!(opts.bareImport && value === "drizzle-kit") && KIT_PATH.test(value)) rules.push("drizzle-kit-command");
  if (KIT_DB_COMMAND.test(value)) rules.push("drizzle-kit-command");
  return rules;
}

interface Hit {
  readonly rule: PolicyFinding["rule"];
  readonly line: number;
  readonly text: string;
}

/** The string value of an expression built from literals: `+` chains, templates; unknown parts become a space. */
function stringValue(node: ts.Expression): string | null {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map((s) => (stringValue(s.expression) ?? " ") + s.literal.text).join("");
  if (ts.isTaggedTemplateExpression(node)) return stringValue(node.template);
  if (ts.isParenthesizedExpression(node)) return stringValue(node.expression);
  if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) {
    const l = stringValue(node.left);
    const r = stringValue(node.right);
    if (l === null && r === null) return null;
    return (l ?? " ") + (r ?? " ");
  }
  return null;
}

/** A command line spread over array elements or call arguments: the string parts joined with spaces. */
function joined(items: readonly ts.Expression[]): string {
  return items
    .flatMap((e) => (ts.isArrayLiteralExpression(e) ? e.elements.map((x) => (ts.isSpreadElement(x) ? null : stringValue(x))) : [stringValue(e)]))
    .filter((v): v is string => v !== null)
    .join(" ");
}

function scanSource(file: string, text: string, kit: boolean, ddl: boolean): Hit[] {
  const kind = file.endsWith("x") ? (file.endsWith(".jsx") ? ts.ScriptKind.JSX : ts.ScriptKind.TSX) : /\.[cm]?js$/.test(file) ? ts.ScriptKind.JS : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  const hits: Hit[] = [];
  // Strings already reported as part of a command line (array or call), so that a command is reported once, where
  // it starts.
  const covered = new Set<ts.Node>();
  const add = (node: ts.Node, value: string, bareImport: boolean, parts: readonly ts.Node[] = []) => {
    const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
    const shown = value.replace(/\s+/g, " ").trim().slice(0, 160);
    const rules = kit && !covered.has(node) ? kitRules(value, { bareImport }) : [];
    if (rules.length > 0) for (const p of parts) covered.add(p);
    for (const rule of rules) hits.push({ rule, line, text: shown });
    if (MIGRATOR.test(value)) hits.push({ rule: "drizzle-migrator", line, text: shown });
    if (ddl && DDL.test(value)) hits.push({ rule: "startup-ddl", line, text: shown });
  };
  const isSpecifier = (node: ts.Node) => {
    const p = node.parent;
    return (
      (ts.isImportDeclaration(p) || ts.isExportDeclaration(p)) && p.moduleSpecifier === node
    ) || (ts.isCallExpression(p) && (p.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(p.expression) && p.expression.text === "require")));
  };
  const visit = (node: ts.Node): void => {
    const parts = (items: readonly ts.Expression[]) => items.flatMap((e) => (ts.isArrayLiteralExpression(e) ? [e, ...e.elements] : [e]));
    if (ts.isArrayLiteralExpression(node)) add(node, joined(node.elements.filter((e) => !ts.isSpreadElement(e))), false, parts(node.elements));
    if ((ts.isCallExpression(node) || ts.isNewExpression(node)) && node.arguments !== undefined && node.arguments.length > 1) {
      add(node, joined(node.arguments), false, parts(node.arguments));
    }
    if (ts.isExpression(node)) {
      const v = stringValue(node);
      // Report a `+` chain or template once, as a whole, not again for each part.
      const parentValue = ts.isExpression(node.parent) && !ts.isCallExpression(node.parent) && !ts.isArrayLiteralExpression(node.parent) ? stringValue(node.parent) : null;
      if (v !== null && parentValue === null) add(node, v, isSpecifier(node));
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return hits;
}

function scanText(text: string, kit: boolean): Hit[] {
  const hits: Hit[] = [];
  const lineOf = (i: number) => text.slice(0, i).split("\n").length;
  const lines = text.split("\n");
  if (kit) {
    for (const m of text.matchAll(/\bdrizzle-kit\b/g)) {
      const line = lineOf(m.index);
      // The rest of the command: up to a command separator or a line that does not continue it.
      const command = text.slice(m.index, m.index + 400).split(/[;&|]|\n(?![ \t])/)[0] ?? "";
      hits.push({ rule: PUSH.test(command) ? "drizzle-kit-push" : "drizzle-kit-command", line, text: (lines[line - 1] ?? "").trim() });
    }
  }
  for (const m of text.matchAll(new RegExp(MIGRATOR.source, "g"))) {
    const line = lineOf(m.index);
    hits.push({ rule: "drizzle-migrator", line, text: (lines[line - 1] ?? "").trim() });
  }
  return hits;
}

/** Relative paths a package.json script names (`node tools/x.ts`, `sh ./push.sh`, `bash scripts/a`). */
function scriptPaths(root: string, script: string): string[] {
  return script
    .split(/[\s"'`;&|()<>=]+/)
    .filter((t) => t.length > 0 && !t.startsWith("-") && !isAbsolute(t) && (t.includes("/") || /\.\w+$/.test(t)))
    .map((t) => posix(normalize(t)))
    .filter((t) => !t.startsWith("../") && t !== ".." && existsSync(join(root, t)) && statSync(join(root, t)).isFile());
}

export function policyFindings(root: string): PolicyFinding[] {
  const findings: PolicyFinding[] = [];
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { scripts?: Record<string, string> };
  const scanned: string[] = [];
  walk(root, root, scanned);
  const all = new Set(scanned);
  for (const [name, script] of Object.entries(manifest.scripts ?? {})) {
    const where = `package.json#scripts.${name}`;
    const rules = kitRules(script, { bareImport: false });
    if (/\bdrizzle-kit\b/.test(script) && !rules.includes("drizzle-kit-command")) rules.push("drizzle-kit-command");
    const rule = KIT_ORDER.find((r) => rules.includes(r));
    if (rule !== undefined) findings.push({ rule, where, text: script, message: MESSAGES[rule] });
    if (MIGRATOR.test(script)) findings.push({ rule: "drizzle-migrator", where, text: script, message: MESSAGES["drizzle-migrator"] });
    for (const p of scriptPaths(root, script)) all.add(p);
  }
  for (const rel of [...all].sort()) {
    const text = readFileSync(join(root, rel), "utf8");
    if (FIXTURES.has(rel) || text.includes("\0")) continue;
    const kit = !KIT_EXEMPT.has(rel);
    const hits = SOURCE.test(rel) ? scanSource(rel, text, kit, APP_CODE.test(rel)) : scanText(text, kit);
    // One finding per place and rule; of the drizzle-kit rules only the strongest.
    const byLine = new Map<number, Hit[]>();
    for (const h of hits) byLine.set(h.line, [...(byLine.get(h.line) ?? []), h]);
    for (const [line, list] of [...byLine].sort((a, b) => a[0] - b[0])) {
      const where = `${rel}:${line}`;
      const kitRule = KIT_ORDER.find((r) => list.some((h) => h.rule === r));
      const rules = [...(kitRule === undefined ? [] : [kitRule]), ...(["drizzle-migrator", "startup-ddl"] as const).filter((r) => list.some((h) => h.rule === r))];
      for (const rule of rules) {
        const hit = list.find((h) => h.rule === rule);
        findings.push({ rule, where, text: hit?.text ?? "", message: MESSAGES[rule] });
      }
    }
  }
  return findings;
}
