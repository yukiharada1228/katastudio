// Pure rules for the "two TypeScripts" toolchain (used by check-toolchain.ts; tested in tests/ci/check-toolchain.test.ts).
//
// Two packages in one install provide a bin named `tsc`: the native TypeScript 7 (`@typescript/native`, the compiler
// every script uses) and the Analyzer's TypeScript 6 engine (`ts6`, ADR-052). npm links one of them to
// node_modules/.bin/tsc, and which one depends on bin-link order (sorted by path on a clean install, first-come on an
// incremental one; a consumer whose TS7 is named `typescript` always gets ts6 because "ts6" sorts first). So no
// script may run `tsc` through .bin: each one runs the TS7 entry by its path inside the project's own node_modules
// (`@typescript/native` is a direct devDependency of the project root, so npm always places it there).
import { posix } from 'node:path';

/** Path of the native TypeScript 7 compiler, relative to the root of the npm project that depends on it. */
export const TSC7_ENTRY = 'node_modules/@typescript/native/bin/tsc';

/** The Analyzer's engine as ADR-052 requires: an alias other than `typescript`, pinned exactly. */
export const ENGINE_ALIAS = 'ts6';
export const ENGINE_SPEC = 'npm:typescript@6.0.3';
export const ENGINE_VERSION = '6.0.3';

/**
 * The only accepted way for a script in `packageDir` to run tsc: `node <relative path to the project root>/<TSC7_ENTRY>`.
 * Both directories are repository-relative POSIX paths ('.' for the repository root).
 */
export function tscCommand(projectDir: string, packageDir: string): string {
  const rel = posix.relative(posix.normalize(packageDir), posix.normalize(projectDir));
  return `node ${rel ? `${rel}/` : ''}${TSC7_ENTRY}`;
}

/** A command word that runs tsc: `tsc`, `tsc.cmd`, `.bin/tsc`, `<pkg>/bin/tsc`, `npx tsc`, … (not `tsc6`, not `tscx`). */
const TSC_WORD = /^(?:.*[\\/])?tsc(?:\.(?:cmd|ps1|exe|js|mjs|cjs))?$/i;

/**
 * Every invocation of tsc in the scripts must be exactly `expected` followed by arguments. Commands are split at the
 * shell separators npm passes through (`&&`, `||`, `;`, `|`, `&`, newlines); any word naming tsc anywhere in a
 * command (also behind `npx`, `npm exec`, `cross-env`, env assignments) makes the command subject to the rule, so a
 * new way of reaching .bin/tsc cannot slip through.
 */
export function tscInvocationProblems(scripts: Record<string, string> | undefined, expected: string, where: string): string[] {
  const problems: string[] = [];
  for (const [name, script] of Object.entries(scripts ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    for (const raw of script.split(/&&|\|\||[;|&\n]/)) {
      const command = raw.trim().replace(/\s+/g, ' ');
      const words = command.split(' ').map((w) => w.replace(/^["']|["']$/g, ''));
      if (!words.some((w) => TSC_WORD.test(w))) continue;
      if (command === expected || command.startsWith(`${expected} `)) continue;
      problems.push(`${where} script "${name}": "${command}" must run TypeScript 7 as "${expected} …" (a bare or other tsc resolves through node_modules/.bin, where the Analyzer's ts6 can win the bin link)`);
    }
  }
  return problems;
}

interface DependencyFields {
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
}

/** ADR-052: a package that declares the engine pins it exactly under the alias, and never as `typescript` or `@typescript/typescript6`. */
export function engineDeclarationProblems(manifest: DependencyFields, where: string): string[] {
  const problems: string[] = [];
  const fields = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const;
  const declared = fields.flatMap((f) => Object.entries(manifest[f] ?? {}).map(([name, spec]) => ({ field: f, name, spec })));
  const engine = declared.filter((d) => d.name === ENGINE_ALIAS);
  for (const d of engine) {
    if (d.field !== 'dependencies') problems.push(`${where}: "${ENGINE_ALIAS}" must be a runtime dependency (found in ${d.field})`);
    if (d.spec !== ENGINE_SPEC) problems.push(`${where}: "${ENGINE_ALIAS}" must be exactly "${ENGINE_SPEC}" (got "${d.spec}")`);
  }
  if (engine.length > 0)
    for (const d of declared)
      if (d.name === 'typescript' || d.name === '@typescript/typescript6')
        problems.push(`${where}: the Analyzer engine must not also be declared as "${d.name}" (ADR-052: overrides.typescript and dedupe can replace it)`);
  return problems;
}
