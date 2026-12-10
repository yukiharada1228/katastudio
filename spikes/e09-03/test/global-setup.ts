// Bundles the Worker once with wrangler (local esbuild; `--dry-run` uploads nothing) for the workerd tests.
// Wrangler's outbound traffic is switched off as required by ADR-016 condition (6) / ADR-050.
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export const spikeRoot = fileURLToPath(new URL("..", import.meta.url));

export const quietWranglerEnv = {
  ...process.env,
  WRANGLER_SEND_METRICS: "false",
  WRANGLER_HIDE_BANNER: "true",
  CLOUDFLARE_CF_FETCH_ENABLED: "false",
  CI: "1",
};

export default function setup() {
  execFileSync("npx", ["wrangler", "deploy", "--dry-run", "--outdir", ".bundle"], {
    cwd: spikeRoot, env: quietWranglerEnv, stdio: "ignore",
  });
}
