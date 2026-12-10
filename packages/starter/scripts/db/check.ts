// `npm run db:check [-- --json]` (E26-02, ADR-016): checks the migration history without a database. Fails (exit 1)
// on a malformed folder, two migrations with the same time prefix (condition (1)), a broken snapshot chain or a
// conflict drizzle-kit check reports, schema changes that no migration holds, and on `drizzle-kit push`, Drizzle's
// migrator or DDL in the app (design §9.1.1). Migrations that are not applied automatically (condition (3)) are
// listed, not failed: they are allowed in the history, db:migrate:local asks for them by name. Exit 2: bad argument.
import { err, out, parseArgs } from "./lib/args.ts";
import { runDrizzleKit } from "./lib/drizzle-kit.ts";
import { historyProblems, migrationIds, readMigration } from "./lib/migrations.ts";
import { policyFindings } from "./lib/policy.ts";
import { describeFlags } from "./lib/sql-flags.ts";

const parsed = parseArgs("db:check", process.argv.slice(2), { values: {}, switches: ["--json"] });
if (typeof parsed === "string") {
  err(parsed);
  process.exit(2);
}
const root = process.cwd();

interface Finding {
  readonly check: "history" | "drizzle-kit-check" | "schema" | "policy";
  readonly rule: string;
  readonly where: string;
  readonly message: string;
}
const findings: Finding[] = [];

const history = historyProblems(root);
for (const p of history) findings.push({ check: "history", ...p });

// drizzle-kit's own check (snapshot collisions) and the schema against the newest snapshot. Both need a readable
// history, so they run only when the checks above found nothing.
if (history.length === 0) {
  const kit = runDrizzleKit(root, "check", []);
  if (kit.status !== 0 || kit.json?.status !== "ok") {
    findings.push({ check: "drizzle-kit-check", rule: "check", where: "migrations", message: `drizzle-kit check failed (exit ${String(kit.status)}): ${(kit.stdout + kit.stderr).trim().split("\n").slice(-5).join(" ")}` });
  }
  const explain = runDrizzleKit(root, "generate", ["--explain"]);
  const statements = explain.json?.statements;
  const none = explain.status === 0 && (explain.json?.status === "no_changes" || (Array.isArray(statements) && statements.length === 0));
  if (!none) {
    const detail = explain.json?.status === "missing_hints" ? `hints needed: ${JSON.stringify(explain.json.unresolved)}` : Array.isArray(statements) ? `${statements.length} statement(s)` : (explain.stderr.trim() || explain.stdout.trim()).split("\n").slice(-3).join(" ");
    findings.push({ check: "schema", rule: "not-generated", where: "apps/api/src/db-schema.ts", message: `The schema has changes that no migration holds (${detail}). Run npm run db:generate.` });
  }
}

for (const f of policyFindings(root)) findings.push({ check: "policy", rule: f.rule, where: f.where, message: `${f.message} (${f.text})` });

const manual = migrationIds(root)
  .map((id) => readMigration(root, id))
  .filter((m) => m.flags.length > 0)
  .map((m) => ({ id: m.id, reasons: describeFlags(m.flags) }));

if (parsed.switches.has("--json")) {
  out(JSON.stringify({ status: findings.length === 0 ? "ok" : "failed", findings, not_applied_automatically: manual }, null, 2));
} else {
  for (const f of findings) err(`${f.where}: ${f.message} [${f.check}/${f.rule}]`);
  for (const m of manual) out(`${m.id}: not applied automatically (ADR-016 condition (3)): ${m.reasons.join("; ")}`);
  out(findings.length === 0 ? `db:check: ${migrationIds(root).length} migration(s), no problem found.` : `db:check: ${findings.length} problem(s) found.`);
}
process.exit(findings.length === 0 ? 0 : 1);
