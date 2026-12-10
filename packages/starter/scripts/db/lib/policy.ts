// Design §9.1.1 / ADR-016: tables come only from generated migrations applied by Wrangler. `drizzle-kit push`
// (changes the database without a migration), Drizzle's migrator (`__drizzle_migrations`, a second history) and DDL
// run by the app at startup are not used. This is a text check of the places that run code: package.json scripts,
// scripts/ (except scripts/db/, which runs drizzle-kit generate/check itself), the app (apps/, packages/) and the
// tool configs at the root. Tests and fixtures under test/ are not scanned.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

export interface PolicyFinding {
  readonly rule: "drizzle-kit-push" | "drizzle-kit-command" | "drizzle-migrator" | "startup-ddl";
  /** `package.json#scripts.<name>` or `<file>:<line>`. */
  readonly where: string;
  readonly text: string;
  readonly message: string;
}

const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const SKIP = new Set(["node_modules", "dist", ".wrangler", "storybook-static", "coverage", "logs"]);
/** drizzle-kit subcommands that change or read a database, or start a server. Only generate and check are run. */
const KIT_DB_COMMAND = /\bdrizzle-kit\b[^\n;&|]*?\b(push|migrate|up|pull|studio|mcp)\b/;
const PUSH = /\bdrizzle-kit\b[^\n;&|]*?\bpush\b/;
const MIGRATOR = /\bdrizzle-orm\/[\w-]+(?:\/[\w-]+)*\/migrator\b/;
const DDL = /\b(?:CREATE|ALTER|DROP)\s+(?:(?:TEMP|TEMPORARY|UNIQUE|VIRTUAL)\s+)?(?:TABLE|INDEX|VIEW|TRIGGER)\b/i;

function walk(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((n) => {
    if (SKIP.has(n)) return [];
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : SOURCE.test(n) ? [p] : [];
  });
}

/** A line that is only a comment (`//`, `/*`, `*`) is documentation, not code that runs. */
const isComment = (line: string) => /^\s*(?:\/\/|\/\*|\*)/.test(line);

export function policyFindings(root: string): PolicyFinding[] {
  const findings: PolicyFinding[] = [];
  const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { scripts?: Record<string, string> };
  for (const [name, script] of Object.entries(manifest.scripts ?? {})) {
    const where = `package.json#scripts.${name}`;
    if (PUSH.test(script)) {
      findings.push({ rule: "drizzle-kit-push", where, text: script, message: "drizzle-kit push changes the database without a migration. Change the schema, then run npm run db:generate and npm run db:migrate:local." });
    } else if (/\bdrizzle-kit\b/.test(script)) {
      findings.push({ rule: "drizzle-kit-command", where, text: script, message: "Run drizzle-kit only through npm run db:generate / db:check (scripts/db/), which allow generate and check only." });
    }
  }
  const files = [
    ...walk(join(root, "scripts")).filter((f) => !relative(root, f).split(sep).join("/").startsWith("scripts/db/")),
    ...walk(join(root, "apps")),
    ...walk(join(root, "packages")),
    ...readdirSync(root).filter((n) => SOURCE.test(n)).map((n) => join(root, n)),
  ];
  for (const file of files) {
    const rel = relative(root, file).split(sep).join("/");
    const inApp = rel.startsWith("apps/") || rel.startsWith("packages/");
    readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (isComment(line)) return;
      const where = `${rel}:${i + 1}`;
      const text = line.trim();
      if (PUSH.test(line)) {
        findings.push({ rule: "drizzle-kit-push", where, text, message: "drizzle-kit push changes the database without a migration. Use npm run db:generate and npm run db:migrate:local." });
      } else if (KIT_DB_COMMAND.test(line)) {
        findings.push({ rule: "drizzle-kit-command", where, text, message: "Only drizzle-kit generate and check run, through scripts/db/." });
      }
      if (MIGRATOR.test(line)) {
        findings.push({ rule: "drizzle-migrator", where, text, message: "Drizzle's migrator keeps a second history (__drizzle_migrations). Migrations are applied by Wrangler: npm run db:migrate:local." });
      }
      if (inApp && DDL.test(line)) {
        findings.push({ rule: "startup-ddl", where, text, message: "The app does not create or change tables itself. Declare tables in the schema and generate a migration (npm run db:generate)." });
      }
    });
  }
  return findings;
}
