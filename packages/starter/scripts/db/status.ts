// `npm run db:status [-- --json] [-- --persist-to <dir>]` (E26-02, ADR-016): the migrations not yet applied to the
// local D1 database, whether each may be applied automatically, how the database differs from the schema the
// migrations declare, and schema changes not yet generated into a migration. Reads the database read-only.
// Exit 0: the state was read (pending migrations included). Exit 1: the database could not be read; the state is
// reported as "unknown", never as "nothing to apply". Exit 2: an argument is not allowed.
import { err, first, out, parseArgs, PATH_VALUE } from "./lib/args.ts";
import { runDrizzleKit } from "./lib/drizzle-kit.ts";
import { DEFAULT_PERSIST_TO, isEmptyDiff } from "./lib/local-d1.ts";
import { computeStatus } from "./lib/status.ts";

const parsed = parseArgs("db:status", process.argv.slice(2), { values: { "--persist-to": PATH_VALUE }, switches: ["--json"] });
if (typeof parsed === "string") {
  err(parsed);
  process.exit(2);
}
const root = process.cwd();
const status = computeStatus(root, first(parsed, "--persist-to") ?? DEFAULT_PERSIST_TO);

// Schema changes in apps/api/src/db-schema.ts that no migration holds yet (drizzle-kit generate --explain writes nothing).
const explain = runDrizzleKit(root, "generate", ["--explain"]);
const statements = explain.json?.statements;
const notGenerated =
  explain.status === 0 && explain.json?.status === "no_changes"
    ? { status: "none" as const, statements: [] }
    : explain.status === 0 && explain.json?.status === "ok" && Array.isArray(statements)
      ? { status: statements.length === 0 ? ("none" as const) : ("pending" as const), statements }
      : explain.json?.status === "missing_hints"
        ? { status: "pending" as const, statements: [], unresolved: explain.json.unresolved }
        : { status: "unknown" as const, statements: [], reason: (explain.stderr.trim() || explain.stdout.trim()).split("\n").slice(-3).join(" ") };

const report = { ...status, schema_changes_not_generated: notGenerated };

if (parsed.switches.has("--json")) {
  out(JSON.stringify(report, null, 2));
} else if (status.status === "unknown") {
  err(`Local D1 database: unknown. ${status.reason ?? ""}`);
  err("Nothing is known about which migrations are applied. Check the path, stop other programs that hold the file, or remove the state folder to start over.");
} else {
  const m = status.migrations;
  out(`Local D1 database: ${status.database} (${status.database_file ?? ""})`);
  if (m !== null) {
    out(`Migrations: ${m.total} in migrations/, ${m.applied.length} applied, ${m.pending.length} pending.`);
    if (m.pending.length === 0) out("No migrations to apply.");
    else {
      out("Migrations to be applied:");
      for (const p of m.pending) {
        out(`  ${p.id}${p.auto_apply ? "" : "  (not applied automatically: ADR-016 condition (3))"}`);
        for (const r of p.reasons) out(`      ${r}`);
      }
    }
    if (m.applied_but_missing.length > 0) out(`Applied in the database but not in migrations/: ${m.applied_but_missing.join(", ")}`);
  }
  const d = status.declared_vs_database;
  if (d !== null) {
    if (isEmptyDiff(d)) out("Schema: the database matches the schema the migrations declare.");
    else out(`Schema: the database differs from the schema the migrations declare: ${JSON.stringify(d)}`);
  }
  if (notGenerated.status === "pending") out("Schema changes not generated yet: run npm run db:generate.");
  if (notGenerated.status === "unknown") out("Schema changes not generated yet: unknown (drizzle-kit could not compare the schema).");
}
process.exit(status.status === "unknown" ? 1 : 0);
