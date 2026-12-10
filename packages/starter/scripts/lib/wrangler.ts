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

/**
 * The arguments each allowed command accepts after its fixed prefix. Wrangler parses its arguments with yargs,
 * where the last value of a flag wins, `--no-x` and `--x=false` negate `--x`, and short aliases (`dev -r` is
 * `--remote`) exist. A deny list cannot follow all of that, so this is an allow list: `flags` take a value
 * (`--flag value` or `--flag=value`) that must pass the check, `switches` are accepted only in exactly the spelling
 * listed, `required` switches must be present, and exactly `positionals` plain values (binding names) must appear. Anything else,
 * including every short option, every `--no-*` and every `--x=false`, is refused.
 */
interface CommandSpec {
  readonly prefix: readonly string[];
  readonly flags: Readonly<Record<string, (value: string) => boolean>>;
  readonly switches: readonly string[];
  readonly required: readonly string[];
  readonly positionals: number;
}

const LOOPBACK_IPS = new Set(["127.0.0.1", "::1", "localhost"]);
const PORT = (value: string) => /^\d{1,5}$/.test(value) && Number(value) >= 1 && Number(value) <= 65535;
const PATH = (value: string) => value !== "" && !value.startsWith("-");
const BINDING = /^[A-Za-z_][A-Za-z0-9_-]*$/;

const COMMANDS: readonly CommandSpec[] = [
  {
    prefix: ["dev"],
    flags: { "--ip": (v) => LOOPBACK_IPS.has(v), "--port": PORT, "--local-protocol": (v) => v === "http" },
    switches: ["--show-interactive-dev-session=false"],
    required: [],
    positionals: 0,
  },
  { prefix: ["deploy"], flags: { "--outdir": PATH }, switches: ["--dry-run"], required: ["--dry-run"], positionals: 0 },
  ...(["list", "apply"] as const).map((action): CommandSpec => ({
    prefix: ["d1", "migrations", action],
    flags: { "--persist-to": PATH },
    switches: ["--local"],
    required: ["--local"],
    positionals: 1,
  })),
];

const ALLOWED = "dev, deploy --dry-run, d1 migrations list|apply --local";

function startsWith(args: readonly string[], prefix: readonly string[]): boolean {
  return prefix.every((part, i) => args[i] === part);
}

function rest(spec: CommandSpec, args: readonly string[]): string | null {
  const name = spec.prefix.join(" ");
  const seen = new Set<string>();
  let positionals = 0;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (spec.switches.includes(arg)) {
      seen.add(arg);
      continue;
    }
    if (arg.startsWith("-")) {
      const eq = arg.indexOf("=");
      const flag = eq === -1 ? arg : arg.slice(0, eq);
      const check = Object.hasOwn(spec.flags, flag) ? spec.flags[flag] : undefined;
      if (check === undefined) return `"${arg}" is not allowed with "wrangler ${name}": the app's scripts only use local resources.`;
      const value = eq === -1 ? args[++i] : arg.slice(eq + 1);
      if (value === undefined || !check(value)) return `"${flag}" has a value that is not allowed with "wrangler ${name}" (${JSON.stringify(value ?? "")}).`;
      continue;
    }
    positionals++;
    if (positionals > spec.positionals || !BINDING.test(arg)) return `"${arg}" is not allowed with "wrangler ${name}".`;
  }
  if (positionals < spec.positionals) return `"wrangler ${name}" needs the database binding (e.g. DB).`;
  const missing = spec.required.find((r) => !seen.has(r));
  if (missing !== undefined) return `"wrangler ${name}" runs only with ${missing} here.`;
  return null;
}

/**
 * Why Wrangler must not run with `args`, or null. Allowed: `dev` on loopback, `deploy --dry-run` (bundles locally,
 * uploads nothing) and `d1 migrations list|apply <binding> --local`, each with the few options the scripts pass.
 * Everything else (login, remote access, a real deploy, raw SQL through `d1 execute`, another config file) is refused.
 */
export function wranglerArgsProblem(args: readonly string[]): string | null {
  const spec = COMMANDS.find((c) => startsWith(args, c.prefix));
  if (spec === undefined) {
    return `"wrangler ${args.slice(0, 3).join(" ")}" is not one of the commands the app's scripts run (${ALLOWED}).`;
  }
  return rest(spec, args.slice(spec.prefix.length));
}
