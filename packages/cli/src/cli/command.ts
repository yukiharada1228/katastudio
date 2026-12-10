// The shape of one kata subcommand (E32-05 technical design: each command is a function `(context, args) ->
// CommandResult`; the common frame in main.ts parses arguments, runs it, normalizes the result, prints JSON or text
// and maps the status to the exit code). A command lives in one file under src/commands/ and exports `command`;
// main.ts discovers the files, so adding a command never edits main.ts.
import type { z } from 'zod';
import type { CommandStatus } from '../contracts/exit-codes.ts';
import type { COMMANDS, Diagnostic, RecoveryFileSchema } from '../contracts/output.ts';
import type { VerifiedRegistry } from '../registry/verify.ts';

export type CommandName = (typeof COMMANDS)[number];

export interface OptionSpec {
  type: 'boolean' | 'string';
  short?: string;
  /** Placeholder shown in help for a string option, e.g. "<name>". */
  valueName?: string;
  /** 'digest': the value is a hex digest (Git commit, SHA-256); only then does the operation log keep it (E37-06). */
  valueKind?: 'digest';
  description: string;
}

export interface PositionalSpec {
  name: string;
  required: boolean;
  description: string;
}

export interface CommandContext {
  /** Working directory the CLI was started in (absolute). Never printed: it may contain the user's name. */
  cwd: string;
  /** Project root (absolute), or null outside a project. Commands with `requiresProject` always get a string. */
  projectRoot: string | null;
  /** The bundled registry, already verified (ADR-023). */
  registry: VerifiedRegistry;
}

export interface CommandArgs {
  positionals: string[];
  options: Record<string, string | boolean | undefined>;
}

export interface CommandResult<D> {
  status: CommandStatus;
  diagnostics: Diagnostic[];
  data?: D;
  recovery?: z.infer<typeof RecoveryFileSchema>[];
}

export interface CommandDefinition<D = unknown> {
  name: CommandName;
  /** One line for `kata --help`. */
  summary: string;
  /** Paragraphs for `kata <name> --help`. */
  description: string[];
  positionals: PositionalSpec[];
  /** Command-specific options; `--json` and `--help` are global. */
  options: Record<string, OptionSpec>;
  /** true: refuse with an input error (exit 2) outside a kata project. */
  requiresProject: boolean;
  /** Strict schema of `data` in the --json output; the frame validates every output against it before printing. */
  dataSchema: z.ZodType<D>;
  run(context: CommandContext, args: CommandArgs): CommandResult<D> | Promise<CommandResult<D>>;
  /** Human-readable report (stdout without --json). Diagnostics are printed to stderr by the frame. */
  render(result: CommandResult<D>): string[];
}

/** Identity helper that keeps `D` tied between dataSchema, run and render. */
export function defineCommand<D>(definition: CommandDefinition<D>): CommandDefinition<D> {
  return definition;
}
