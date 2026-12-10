// The common frame of every kata command (E32-05, ADR-023, design §22.2): argument parsing -> bundled registry
// self-check -> command -> result normalization -> JSON or text -> exit code.
//
// - With `--json`, stdout carries exactly one JSON document that passed CommandOutputSchema and the command's own
//   strict data schema, and nothing else. Logs and diagnostics go to stderr, and never a secret or file content.
// - The exit code is STATUS_EXIT_CODE[status] (0 success, 1 internal, 2 input, 3 conflict, 4 verification,
//   5 recovery). A name that is not a kata command cannot be expressed in the JSON contract, so it prints usage to
//   stderr only (stdout stays empty) and exits 2.
// - Commands are discovered from src/commands/ (one file per command exporting `command`), so a new command never
//   edits this file.
// - The CLI does not depend on the Studio management API, the network or Claude Code.
// - Inside a project, every invocation of a contract command appends one redacted record to the local operation log
//   (src/oplog.ts, E37-06, ADR-030). A failure to write it never changes the result; it is a warning on stderr.
//   `kata init` logs into the project it has just created (CommandResult.createdProjectRoot).
import { randomBytes } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { validate } from './contracts/issues.ts';
import { EXIT_CODE_TABLE, STATUS_EXIT_CODE } from './contracts/exit-codes.ts';
import { COMMANDS, CommandOutputSchema, OUTPUT_SCHEMA_VERSION, type CommandOutput, type Diagnostic } from './contracts/output.ts';
import type { CommandArgs, CommandDefinition, CommandName, CommandResult } from './cli/command.ts';
import { findProjectRoot, PROJECT_MARKERS, readRevision, type Revision } from './cli/project.ts';
import { appendOperation, defaultSafeValues, detectInvoker, redactArgs, type ProcessEnv } from './oplog.ts';
import { BUNDLED_REGISTRY } from './registry/pinned.ts';
import { verifyBundledRegistry, type BundledRegistryRef } from './registry/verify.ts';

export interface RunEnvironment {
  cwd: string;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
  /** Tests only (in-process); the bin always uses the bundled registry. There is no flag or variable for this. */
  registry?: BundledRegistryRef;
  /** Tests only: a fixed operation ID for golden output. */
  operationId?: string;
  /** Process environment, read only for the operation log's invoker markers and redaction. Default: process.env. */
  env?: ProcessEnv;
  /** Whether stdin is a terminal (operation log). Default: process.stdin.isTTY. */
  stdinIsTTY?: boolean;
  /** Clock (operation log). Default: the system clock. */
  now?: () => Date;
}

const EXIT_CODE_MEANINGS: Record<number, string> = {
  0: 'success (a report with drift or warnings is still a success)',
  1: 'internal error: a bug, a damaged kata installation (bundled registry self-check failed) or the environment',
  2: 'invalid input or incompatible request; nothing changed',
  3: 'conflict; nothing of yours was overwritten',
  4: 'verification failed; the project is unchanged or rolled back',
  5: 'recovery required (for example an unreadable module lock)',
};

const GLOBAL_OPTIONS = {
  json: { type: 'boolean', description: 'print exactly one JSON document (schemaVersion 1) on stdout; logs go to stderr' },
  help: { type: 'boolean', short: 'h', description: 'show help' },
} as const;

const isCommandName = (s: string): s is CommandName => (COMMANDS as readonly string[]).includes(s);

/** Loads every src/commands/<name>.(ts|js) that exports `command` with the same name. Sorted by name. */
export async function loadCommands(): Promise<CommandDefinition[]> {
  const ext = import.meta.url.endsWith('.ts') ? '.ts' : '.js';
  const dir = new URL('./commands/', import.meta.url);
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(ext) && !f.endsWith(`.d${ext}`) && /^[a-z][a-z-]*\.(ts|js)$/.test(f))
    .sort();
  const commands: CommandDefinition[] = [];
  for (const file of files) {
    const mod = (await import(new URL(file, dir).href)) as { command?: CommandDefinition };
    const name = file.slice(0, -ext.length);
    if (!mod.command || mod.command.name !== name || !isCommandName(name))
      throw new Error(`src/commands/${file} must export \`command\` named "${name}", one of the contract's commands`);
    commands.push(mod.command);
  }
  return commands;
}

function exitCodeLines(): string[] {
  return ['Exit codes:', ...EXIT_CODE_TABLE.map((r) => `  ${r.code}  ${EXIT_CODE_MEANINGS[r.code] ?? r.name}`)];
}

function optionLines(options: Record<string, { short?: string; valueName?: string; description: string }>): string[] {
  const rows = Object.entries(options).map(([name, o]) => [`${o.short ? `-${o.short}, ` : '    '}--${name}${o.valueName ? ` ${o.valueName}` : ''}`, o.description] as const);
  const width = Math.max(...rows.map(([l]) => l.length));
  return rows.map(([l, d]) => `  ${l.padEnd(width)}  ${d}`);
}

export function mainHelp(commands: CommandDefinition[]): string {
  const width = Math.max(...commands.map((c) => c.name.length));
  return [
    'kata: the KataStudio command line (local; no Studio server, network or account needed)',
    '',
    'Usage:',
    '  kata <command> [options]',
    '  kata <command> --help',
    '',
    'Commands:',
    ...commands.map((c) => `  ${c.name.padEnd(width)}  ${c.summary}`),
    '',
    'Global options:',
    ...optionLines(GLOBAL_OPTIONS),
    '',
    ...exitCodeLines(),
    '',
  ].join('\n');
}

export function commandHelp(c: CommandDefinition): string {
  const positionals = c.positionals.map((p) => (p.required ? `<${p.name}>` : `[${p.name}]`)).join(' ');
  return [
    `Usage: kata ${c.name}${positionals ? ` ${positionals}` : ''} [options]`,
    '',
    ...c.description.flatMap((p) => [p, '']),
    ...(c.positionals.length > 0 ? ['Arguments:', ...c.positionals.map((p) => `  ${p.name}  ${p.description}`), ''] : []),
    'Options:',
    ...optionLines({ ...c.options, ...GLOBAL_OPTIONS }),
    '',
    ...(c.requiresProject ? [`Runs inside a kata project: the nearest directory upward with ${PROJECT_MARKERS.join(' or ')}.`, ''] : []),
    ...exitCodeLines(),
    '',
  ].join('\n');
}

/** Option names as typed, without any `=value` part, so that a mistyped `--token=...` never echoes the value. */
function safeOptionName(token: string): string | null {
  const name = token.split('=')[0]!;
  return /^--?[A-Za-z0-9][A-Za-z0-9-]{0,40}$/.test(name) ? name : null;
}

function invalidInput(ruleId: string, message: string): CommandResult<never> {
  return { status: 'invalid-input', diagnostics: [{ ruleId, severity: 'error', message }] };
}

function renderDiagnostic(d: Diagnostic): string {
  return `${d.severity} ${d.ruleId}${d.sourcePath ? ` ${d.sourcePath}` : ''}: ${d.message}\n`;
}

export async function run(argv: string[], env: RunEnvironment): Promise<number> {
  const commands = await loadCommands();
  const byName = new Map(commands.map((c) => [c.name as string, c]));

  // Global flags may appear anywhere; the first positional is the command.
  const loose = parseArgs({ args: argv, options: { json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } }, allowPositionals: true, strict: false });
  const name = loose.positionals[0] === 'help' ? (loose.positionals[1] ?? null) : (loose.positionals[0] ?? null);
  const wantsHelp = loose.values.help === true || loose.positionals[0] === 'help';
  const json = loose.values.json === true;

  if (name === null) {
    if (wantsHelp) {
      env.stdout(mainHelp(commands));
      return 0;
    }
    env.stderr(mainHelp(commands));
    return STATUS_EXIT_CODE['invalid-input'];
  }
  if (!isCommandName(name)) {
    env.stderr(`kata: unknown command. Run "kata --help" for the list of commands.\n`);
    return STATUS_EXIT_CODE['invalid-input'];
  }
  const command = byName.get(name);
  if (wantsHelp) {
    if (command) {
      env.stdout(commandHelp(command));
      return 0;
    }
    env.stderr(`kata ${name}: not available in this version of kata. Run "kata --help" for the available commands.\n`);
    return STATUS_EXIT_CODE['invalid-input'];
  }

  const now = env.now ?? (() => new Date());
  const startedAt = now();
  const projectRoot = findProjectRoot(env.cwd);
  // Read once, before the command runs: the output reports the revision the command started from, and a planning
  // command binds its plan to the same value.
  const revision = readRevision(projectRoot);
  const result = await execute(command, name, argv, env, projectRoot, revision);
  const output: CommandOutput = {
    schemaVersion: OUTPUT_SCHEMA_VERSION,
    command: name,
    operationId: env.operationId ?? randomBytes(12).toString('base64url'),
    status: result.status,
    exitCode: STATUS_EXIT_CODE[result.status],
    dryRun: result.dryRun ?? false,
    revision,
    planDigest: result.planDigest ?? null,
    diagnostics: result.diagnostics,
    ...(result.changes ? { changes: result.changes } : {}),
    ...(result.conflicts ? { conflicts: result.conflicts } : {}),
    ...(result.recovery ? { recovery: result.recovery } : {}),
    ...(result.data !== undefined ? { data: result.data as Record<string, unknown> } : {}),
  };
  const checked = checkOutput(output, command);
  if (json) env.stdout(`${JSON.stringify(checked, null, 2)}\n`);
  else {
    if (command && checked.status === result.status && checked.data !== undefined) for (const line of command.render(result)) env.stdout(`${line}\n`);
    for (const d of checked.diagnostics) env.stderr(renderDiagnostic(d));
  }
  // `kata init` creates a project where there was none; its own run is the first record of that project's log.
  const logRoot = projectRoot ?? (checked.status === 'ok' ? (result.createdProjectRoot ?? null) : null);
  if (logRoot !== null) recordOperation(logRoot, argv, command, checked, startedAt, now(), env);
  return checked.exitCode;
}

/** Appends the operation to the project's local log (E37-06). Never throws and never changes the result. */
function recordOperation(
  projectRoot: string,
  argv: string[],
  command: CommandDefinition | undefined,
  output: CommandOutput,
  startedAt: Date,
  endedAt: Date,
  env: RunEnvironment,
): void {
  try {
    const processEnv = env.env ?? process.env;
    // A command this version does not implement has no option table yet; the contract's --dry-run is still kept.
    const options = { ...(command?.options ?? { 'dry-run': { type: 'boolean' as const } }), ...GLOBAL_OPTIONS };
    const result = appendOperation(projectRoot, {
      v: 1,
      ts: startedAt.toISOString(),
      operationId: output.operationId,
      command: output.command,
      args: redactArgs(argv, { options, safeValues: defaultSafeValues() }, processEnv),
      status: output.status,
      exitCode: output.exitCode,
      dryRun: output.dryRun,
      planDigest: output.planDigest,
      durationMs: Math.max(0, Math.round(endedAt.getTime() - startedAt.getTime())),
      invoker: detectInvoker(processEnv, env.stdinIsTTY ?? process.stdin.isTTY === true),
    });
    if (!result.ok) env.stderr(`kata: warning: the operation log (.studio/logs) was not written (${result.reason}); the result above is unchanged\n`);
  } catch {
    env.stderr('kata: warning: the operation log (.studio/logs) was not written (error); the result above is unchanged\n');
  }
}

async function execute(
  command: CommandDefinition | undefined,
  name: CommandName,
  argv: string[],
  env: RunEnvironment,
  projectRoot: string | null,
  revision: Revision,
): Promise<CommandResult<unknown>> {
  // Every command, including one this version does not implement, first checks the bundled registry (ADR-023). A
  // failure is a damaged kata installation, not a judgement about the project, so it is internal-error (exit 1,
  // ADR-023 (5)); exit 4 stays reserved for checks of the project. Reinstalling the CLI repairs it.
  const verification = verifyBundledRegistry(env.registry ?? BUNDLED_REGISTRY);
  if (!verification.ok) return { status: 'internal-error', diagnostics: verification.diagnostics };
  if (!command) return invalidInput('kata/command-not-available', `kata ${name} is not available in this version of kata`);

  let args: CommandArgs;
  try {
    const options = Object.fromEntries(
      Object.entries({ ...command.options, ...GLOBAL_OPTIONS }).map(([k, o]) => [k, { type: o.type, ...('short' in o && o.short ? { short: o.short } : {}) }]),
    );
    const parsed = parseArgs({ args: argv, options, allowPositionals: true, strict: true });
    // Drop the command name itself (the first positional).
    const positionals = parsed.positionals.slice(1);
    if (positionals.length > command.positionals.length)
      return invalidInput('kata/invalid-arguments', `kata ${name} takes at most ${command.positionals.length} argument(s)`);
    const missing = command.positionals.slice(positionals.length).find((p) => p.required);
    if (missing) return invalidInput('kata/invalid-arguments', `kata ${name} requires <${missing.name}>`);
    args = { positionals, options: parsed.values };
  } catch (e) {
    const known = new Set(['--', ...Object.entries({ ...command.options, ...GLOBAL_OPTIONS }).flatMap(([k, o]) => [`--${k}`, ...('short' in o && o.short ? [`-${o.short}`] : [])])]);
    const token = argv.find((a) => a.startsWith('-') && !known.has(a.split('=')[0]!));
    const shown = token ? safeOptionName(token) : null;
    const reason = (e as { code?: string }).code === 'ERR_PARSE_ARGS_INVALID_OPTION_VALUE' ? 'has a missing or invalid value' : 'is not an option of this command';
    return invalidInput('kata/invalid-arguments', shown ? `${shown} ${reason}. Run "kata ${name} --help".` : `invalid option. Run "kata ${name} --help".`);
  }

  if (command.requiresProject && projectRoot === null)
    return invalidInput('kata/not-a-project', `not inside a kata project (looked upward for ${PROJECT_MARKERS.join(' or ')}, stopping at a Git repository root)`);

  try {
    return await command.run({ cwd: env.cwd, projectRoot, registry: verification.registry, registryRoot: (env.registry ?? BUNDLED_REGISTRY).root, revision }, args);
  } catch {
    return { status: 'internal-error', diagnostics: [{ ruleId: 'kata/internal-error', severity: 'error', message: `kata ${name} failed with an unexpected internal error` }] };
  }
}

/**
 * Validates the output against the common contract and the command's own data schema. An output that fails is a
 * bug of the CLI: it is replaced by an internal-error output without data, so stdout never carries an unchecked
 * document. The replacement names only the JSON paths, never the values.
 */
function checkOutput(output: CommandOutput, command: CommandDefinition | undefined): CommandOutput {
  const common = validate(CommandOutputSchema, output);
  const data = output.data !== undefined && command ? validate(command.dataSchema, output.data) : ({ ok: true } as const);
  if (common.ok && data.ok) return common.value;
  const paths = [...(common.ok ? [] : common.issues.map((i) => i.path)), ...(data.ok ? [] : data.issues.map((i) => `data.${i.path}`))];
  const fallback: CommandOutput = {
    ...output,
    status: 'internal-error',
    exitCode: STATUS_EXIT_CODE['internal-error'],
    diagnostics: [
      { ruleId: 'kata/internal-error', severity: 'error', message: `kata produced output that does not match its own contract at: ${[...new Set(paths)].slice(0, 10).join(', ') || '(root)'}` },
    ],
  };
  delete fallback.data;
  delete fallback.recovery;
  delete fallback.changes;
  delete fallback.conflicts;
  fallback.planDigest = null;
  return fallback;
}
