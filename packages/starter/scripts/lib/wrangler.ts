// How the scripts run Wrangler (E09-04, ADR-016 condition (6), ADR-050): only local commands, with telemetry, the
// banner's update check and Miniflare's cf.json download switched off. No script reaches a Cloudflare account.
import { join } from "node:path";

/** Wrangler's entry inside the app's own node_modules (the version fixed by the lockfile, never a global one). */
export const WRANGLER_ENTRY = join("node_modules", "wrangler", "bin", "wrangler.js");

/** Set for every Wrangler process. `send_metrics: false` in wrangler.jsonc stops the telemetry as well. */
export const WRANGLER_ENV = {
  WRANGLER_SEND_METRICS: "false",
  WRANGLER_HIDE_BANNER: "true",
  CLOUDFLARE_CF_FETCH_ENABLED: "false",
} as const;

const REMOTE_FLAGS = /^--(?:remote|x-remote-bindings|experimental-remote-bindings|env-file|account-id)(?:=|$)/;

/**
 * Why Wrangler must not run with `args`, or null. Allowed: `dev` (local), `deploy --dry-run` (bundles locally,
 * uploads nothing) and `d1 migrations list|apply` with `--local`. Everything else (login, remote access, a real
 * deploy, raw SQL through `d1 execute`) is refused.
 */
export function wranglerArgsProblem(args: readonly string[]): string | null {
  const remote = args.find((a) => REMOTE_FLAGS.test(a));
  if (remote !== undefined) return `"${remote}" is not allowed: the app's scripts only use local resources.`;
  const [command, sub, action] = args;
  if (command === "dev") return null;
  if (command === "deploy") return args.includes("--dry-run") ? null : `"wrangler deploy" runs only with --dry-run here (it bundles locally and uploads nothing).`;
  if (command === "d1" && sub === "migrations" && (action === "list" || action === "apply")) {
    return args.includes("--local") ? null : `"wrangler d1 migrations ${action}" runs only with --local here.`;
  }
  return `"wrangler ${args.slice(0, 3).join(" ")}" is not one of the commands the app's scripts run (dev, deploy --dry-run, d1 migrations list|apply --local).`;
}
