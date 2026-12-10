// `node scripts/wrangler.ts <args>`: runs the app's own Wrangler with the local-only guard and environment of
// scripts/lib/wrangler.ts. Used by `build`, `db:status` and `db:migrate:local` (and by scripts/dev.ts).
import { spawnSync } from "node:child_process";
import { WRANGLER_ENTRY, WRANGLER_ENV, wranglerArgsProblem } from "./lib/wrangler.ts";

const args = process.argv.slice(2);
const problem = wranglerArgsProblem(args);
if (problem !== null) {
  process.stderr.write(`${problem}\n`);
  process.exit(2);
}
const result = spawnSync(process.execPath, [WRANGLER_ENTRY, ...args], {
  stdio: "inherit",
  env: { ...process.env, ...WRANGLER_ENV },
});
if (result.error !== undefined) {
  process.stderr.write(`Could not start Wrangler (${WRANGLER_ENTRY}): ${result.error.message}. Run "npm ci" first.\n`);
  process.exit(1);
}
process.exit(result.status ?? 1);
