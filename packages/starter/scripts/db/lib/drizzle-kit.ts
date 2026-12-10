// How the db scripts run drizzle-kit (ADR-016): the app's own drizzle-kit 1.0.0-rc.6 by its path (never npx or a
// global one), always with drizzle.config.ts and `--output json`, and only `generate` and `check`. `push`, `migrate`,
// `up`, `pull`, `studio`, `export` and `mcp` are never run: tables come from generated migrations applied by Wrangler.
import { spawnSync } from "node:child_process";
import { join } from "node:path";

export const DRIZZLE_KIT_ENTRY = join("node_modules", "drizzle-kit", "bin.js");
export const DRIZZLE_CONFIG = "drizzle.config.ts";

export const KIT_COMMANDS = ["generate", "check"] as const;
export type KitCommand = (typeof KIT_COMMANDS)[number];

export interface KitResult {
  /** drizzle-kit's exit code, or null when it did not start or was killed. */
  readonly status: number | null;
  /** The JSON object drizzle-kit printed (the last line of stdout that parses as one), or null. */
  readonly json: Record<string, unknown> | null;
  readonly stdout: string;
  readonly stderr: string;
}

/** Runs `drizzle-kit <command> --config drizzle.config.ts --output json <args>` in `root`. */
export function runDrizzleKit(root: string, command: KitCommand, args: readonly string[]): KitResult {
  // Checked at run time too: a caller that is not type-checked (or casts) still cannot start another command.
  if (!(KIT_COMMANDS as readonly string[]).includes(command)) throw new Error(`drizzle-kit ${String(command)} is not run here (ADR-016): only ${KIT_COMMANDS.join(" and ")}.`);
  const r = spawnSync(process.execPath, [DRIZZLE_KIT_ENTRY, command, "--config", DRIZZLE_CONFIG, "--output", "json", ...args], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1", FORCE_COLOR: "0" },
  });
  if (r.error !== undefined) {
    return { status: null, json: null, stdout: "", stderr: `Could not start drizzle-kit (${DRIZZLE_KIT_ENTRY}): ${r.error.message}. Run "npm ci" first.` };
  }
  let json: Record<string, unknown> | null = null;
  for (const line of r.stdout.split("\n").reverse()) {
    const t = line.trim();
    if (!t.startsWith("{")) continue;
    try {
      json = JSON.parse(t) as Record<string, unknown>;
      break;
    } catch {
      // not the result line
    }
  }
  return { status: r.status, json, stdout: r.stdout, stderr: r.stderr };
}
