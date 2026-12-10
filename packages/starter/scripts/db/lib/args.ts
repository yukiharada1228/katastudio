// Argument parsing of the db scripts: an allow list, like scripts/lib/wrangler.ts. Unknown arguments are refused
// with exit code 2 (ADR-021: refused, nothing done) instead of being passed on to drizzle-kit or Wrangler.

export interface ArgSpec {
  /** Options that take a value (`--x v` or `--x=v`), with a check of the value. Repeatable when `repeat` lists them. */
  readonly values: Readonly<Record<string, (value: string) => boolean>>;
  readonly repeat?: readonly string[];
  /** Options without a value. */
  readonly switches: readonly string[];
}

export interface ParsedArgs {
  readonly values: ReadonlyMap<string, readonly string[]>;
  readonly switches: ReadonlySet<string>;
}

export const PATH_VALUE = (v: string) => v !== "" && !v.startsWith("-");

export function parseArgs(command: string, args: readonly string[], spec: ArgSpec): ParsedArgs | string {
  const values = new Map<string, string[]>();
  const switches = new Set<string>();
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (spec.switches.includes(arg)) {
      switches.add(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    const name = eq === -1 ? arg : arg.slice(0, eq);
    const check = Object.hasOwn(spec.values, name) ? spec.values[name] : undefined;
    if (!arg.startsWith("--") || check === undefined) return `"${arg}" is not an option of npm run ${command}.`;
    const value = eq === -1 ? args[++i] : arg.slice(eq + 1);
    if (value === undefined || !check(value)) return `"${name}" needs a valid value with npm run ${command} (found ${JSON.stringify(value ?? "")}).`;
    const seen = values.get(name) ?? [];
    if (seen.length > 0 && !(spec.repeat ?? []).includes(name)) return `"${name}" may be given only once.`;
    values.set(name, [...seen, value]);
  }
  return { values, switches };
}

export const first = (p: ParsedArgs, name: string): string | undefined => p.values.get(name)?.[0];

/** Writes `text` and a newline to stdout or stderr. */
export const out = (text: string) => process.stdout.write(`${text}\n`);
export const err = (text: string) => process.stderr.write(`${text}\n`);
