// `npm run db:generate [-- --name <name>] [-- --custom] [-- --hints <json> | --hints-file <path>] [-- --json]`
// (E26-02, ADR-016): drizzle-kit 1.0.0-rc.6 generates migrations/<time>_<name>/migration.sql and snapshot.json from
// apps/api/src/db-schema.ts. Nothing touches a database. The new migration is checked at once: the history rules of
// db:check, and the interim rule of ADR-016 condition (3) (shown as "not applied automatically").
// Exit 0: generated, or no schema change (nothing written). Exit 1: drizzle-kit or a check failed. Exit 2: refused,
// nothing written (an argument not allowed, or drizzle-kit needs hints: rerun with --hints, see the JSON it printed).
import { err, first, out, parseArgs, PATH_VALUE } from "./lib/args.ts";
import { runDrizzleKit } from "./lib/drizzle-kit.ts";
import { historyProblems, MIGRATION_NAME, migrationIds, readMigration } from "./lib/migrations.ts";
import { describeFlags } from "./lib/sql-flags.ts";

const parsed = parseArgs("db:generate", process.argv.slice(2), {
  values: {
    "--name": (v) => /^[a-z0-9_]{1,60}$/.test(v),
    "--hints": (v) => v.trim().startsWith("["),
    "--hints-file": PATH_VALUE,
  },
  switches: ["--custom", "--json"],
});
if (typeof parsed === "string") {
  err(parsed);
  process.exit(2);
}
const json = parsed.switches.has("--json");
const root = process.cwd();
const finish = (code: number, result: Record<string, unknown>, lines: readonly string[]): never => {
  if (json) out(JSON.stringify(result, null, 2));
  else for (const l of lines) (code === 0 ? out : err)(l);
  process.exit(code);
};

const before = historyProblems(root);
if (before.length > 0) {
  finish(1, { status: "history_problem", problems: before }, [...before.map((p) => `${p.where}: ${p.message}`), "Fix the migration history first (npm run db:check)."]);
}

// drizzle-kit names the folder by the UTC second. Two folders with the same second would be applied by Wrangler in
// name order (ADR-016 condition (1)), so wait until the second of the newest folder has passed.
const ids = migrationIds(root);
const newest = MIGRATION_NAME.exec(ids[ids.length - 1] ?? "")?.[1] ?? "";
const utcSecond = () => new Date().toISOString().replace(/\D/g, "").slice(0, 14);
for (let waited = 0; utcSecond() <= newest; waited += 100) {
  if (waited > 3000) finish(1, { status: "clock", newest }, [`The newest migration (${newest}, UTC) is later than this computer's clock. Check the system time.`]);
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100);
}

const args: string[] = [];
const name = first(parsed, "--name");
if (name !== undefined) args.push("--name", name);
if (parsed.switches.has("--custom")) args.push("--custom");
const hints = first(parsed, "--hints");
if (hints !== undefined) args.push("--hints", hints);
const hintsFile = first(parsed, "--hints-file");
if (hintsFile !== undefined) args.push("--hints-file", hintsFile);

const kit = runDrizzleKit(root, "generate", args);
const status = kit.json?.status;
if (status === "no_changes") finish(0, { status: "no_changes" }, ["No schema changes: nothing generated."]);
if (status === "missing_hints") {
  finish(2, { status: "missing_hints", unresolved: kit.json?.unresolved }, [
    "drizzle-kit needs a decision for these changes (nothing was generated):",
    JSON.stringify(kit.json?.unresolved),
    'Run again with --hints \'[{"type":"rename",...}]\' or --hints \'[{"type":"create",...}]\' (drizzle-kit 1.0 hints).',
  ]);
}
if (kit.status !== 0 || status !== "ok") {
  finish(1, { status: "failed", exit: kit.status, output: (kit.stdout + kit.stderr).trim() }, [`drizzle-kit generate failed (exit ${String(kit.status)}):`, (kit.stdout + kit.stderr).trim()]);
}

const created = migrationIds(root).filter((id) => !ids.includes(id));
const after = historyProblems(root);
if (created.length !== 1 || after.length > 0) {
  finish(1, { status: "history_problem", created, problems: after }, [`Generated ${created.join(", ") || "nothing"}, but the history check failed:`, ...after.map((p) => `${p.where}: ${p.message}`)]);
}
const migration = readMigration(root, created[0] ?? "");
const reasons = describeFlags(migration.flags);
const auto = migration.flags.length === 0;
finish(
  0,
  { status: "ok", migration: { id: migration.id, file: migration.file, auto_apply: auto, flags: migration.flags, reasons } },
  [
    `Generated ${migration.file}.`,
    ...(auto
      ? ["Apply it with npm run db:migrate:local."]
      : [
          "This migration will NOT be applied automatically (ADR-016 condition (3): it may remove or change rows through foreign keys on D1):",
          ...reasons.map((r) => `  ${r}`),
          "Rewrite it as a custom migration (npm run db:generate -- --custom) with the safe rebuild procedure R2 (KataStudio docs/spikes/E26-04.md) and try it on a copy of the data,",
          `or, if the local data may be lost, apply it by name: npm run db:migrate:local -- --allow-flagged ${migration.id}`,
        ]),
  ],
);
