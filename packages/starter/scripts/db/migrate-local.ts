// `npm run db:migrate:local [-- --persist-to <dir>] [-- --allow-flagged <migration id> ...]` (E26-02, ADR-016): applies
// the pending migrations to the local D1 database with the app's Wrangler (`d1 migrations apply DB --local`, through
// scripts/wrangler.ts). Before that it checks the history (as db:check does) and refuses when a pending migration
// contains a statement of ADR-016 condition (3) (DROP TABLE, a rebuilt __new_ table, PRAGMA foreign_keys, REPLACE,
// DELETE) unless that migration is named with --allow-flagged. The danger rules, restore points and the state
// machine are E27's. Exit 0: applied, or nothing to apply. Exit 1: a check, the database or Wrangler failed.
// Exit 2: refused, nothing applied (an argument not allowed, or a flagged migration not named).
import { spawnSync } from "node:child_process";
import { err, first, out, parseArgs, PATH_VALUE } from "./lib/args.ts";
import { BINDING, DEFAULT_PERSIST_TO } from "./lib/local-d1.ts";
import { historyProblems, MIGRATION_NAME } from "./lib/migrations.ts";
import { computeStatus } from "./lib/status.ts";

const parsed = parseArgs("db:migrate:local", process.argv.slice(2), {
  values: { "--persist-to": PATH_VALUE, "--allow-flagged": (v) => MIGRATION_NAME.test(v) },
  repeat: ["--allow-flagged"],
  switches: [],
});
if (typeof parsed === "string") {
  err(parsed);
  process.exit(2);
}
const root = process.cwd();
const persistTo = first(parsed, "--persist-to");

const history = historyProblems(root);
if (history.length > 0) {
  for (const p of history) err(`${p.where}: ${p.message}`);
  err("Nothing was applied. Fix the migration history first (npm run db:check).");
  process.exit(1);
}

const status = computeStatus(root, persistTo ?? DEFAULT_PERSIST_TO);
if (status.status === "unknown" || status.migrations === null) {
  err(`Local D1 database: unknown. ${status.reason ?? ""}`);
  err("Nothing was applied.");
  process.exit(1);
}
const pending = status.migrations.pending;
const allowed = parsed.values.get("--allow-flagged") ?? [];
const flagged = pending.filter((p) => !p.auto_apply);
const stray = allowed.filter((id) => !flagged.some((p) => p.id === id));
if (stray.length > 0) {
  err(`--allow-flagged names ${stray.join(", ")}, which is not a pending migration that needs it. Nothing was applied.`);
  process.exit(2);
}
const refused = flagged.filter((p) => !allowed.includes(p.id));
if (refused.length > 0) {
  for (const p of refused) {
    err(`${p.id} is not applied automatically (ADR-016 condition (3): on D1 it may remove or change rows through foreign keys):`);
    for (const r of p.reasons) err(`  ${r}`);
  }
  err("Nothing was applied. Rewrite the migration (safe rebuild procedure R2) and try it on a copy of the data, or, if the local");
  err(`data may be lost, name it: npm run db:migrate:local -- ${refused.map((p) => `--allow-flagged ${p.id}`).join(" ")}`);
  process.exit(2);
}
if (pending.length === 0) {
  out("No migrations to apply.");
  process.exit(0);
}

const args = ["scripts/wrangler.ts", "d1", "migrations", "apply", BINDING, "--local", ...(persistTo === undefined ? [] : ["--persist-to", persistTo])];
const r = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit" });
if (r.error !== undefined) {
  err(`Could not start scripts/wrangler.ts: ${r.error.message}`);
  process.exit(1);
}
process.exit(r.status ?? 1);
