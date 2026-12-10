// Exit code table of every kata command (ADR-023, design §22.2) and how a Claude Code Hook must translate it.
//
// Claude Code treats only exit code 2 of a command hook as blocking; exit 1 and other non-zero codes are
// non-blocking errors that let the action proceed (code.claude.com/docs/en/hooks, retrieved 2026-12-10; recorded in
// docs/planning/research/02-claude-code.md F-46/F-47). kata's own codes keep the §22.2 meaning, which E32-12 and
// ADR-024/ADR-040 already measured and rely on (2 = input, 4 = verification failed, ...). So a Hook must never pass
// kata's exit code through: passed through, a verification failure (4) would be non-blocking, and an input error (2)
// would block as if the check had failed. Hook handlers map with `hookExitCode()` instead.

export const EXIT_CODES = {
  success: 0,
  /** Unexpected internal error (an uncaught exception also exits 1 in Node). Never a judgement about the project. */
  internal: 1,
  /** Invalid input or incompatible request: bad arguments, unknown module, version/compatibility mismatch, plan digest mismatch. Nothing changed. */
  input: 2,
  /** Conflict: a target changed after planning (preimage mismatch), another apply holds the lock (busy). Nothing of the user's was overwritten. */
  conflict: 3,
  /** Verification failed: staging checks, `kata check` findings, a protected path not writable. The project is unchanged or rolled back. */
  verification: 4,
  /** Recovery required: an unfinished journal or another party's edit during apply; `kata recover` or the user must resolve it. */
  recovery: 5,
} as const;

export type ExitCode = (typeof EXIT_CODES)[keyof typeof EXIT_CODES];
export const EXIT_CODE_VALUES = Object.values(EXIT_CODES) as [ExitCode, ...ExitCode[]];

/**
 * Status of a command result. Each status has exactly one exit code (STATUS_EXIT_CODE), so a caller can use either.
 * - ok: done (or, for read-only commands, the report is complete).
 * - planned: dry-run; the plan (planDigest) was produced and nothing was written.
 * - already-applied: re-adding the same module version or re-applying the same plan; no-op.
 * - invalid-input / incompatible / plan-mismatch: refused before any change.
 * - conflict / busy: refused at apply; nothing of the user's was overwritten.
 * - verification-failed: checks failed; the project is unchanged or rolled back.
 * - recovery-pending: an unfinished journal blocks plan/apply; recovery-required: this run needs recovery.
 * - internal-error: a bug or an unexpected environment failure.
 */
export const STATUS_EXIT_CODE = {
  ok: EXIT_CODES.success,
  planned: EXIT_CODES.success,
  'already-applied': EXIT_CODES.success,
  'internal-error': EXIT_CODES.internal,
  'invalid-input': EXIT_CODES.input,
  incompatible: EXIT_CODES.input,
  'plan-mismatch': EXIT_CODES.input,
  conflict: EXIT_CODES.conflict,
  busy: EXIT_CODES.conflict,
  'verification-failed': EXIT_CODES.verification,
  'recovery-pending': EXIT_CODES.recovery,
  'recovery-required': EXIT_CODES.recovery,
} as const satisfies Record<string, ExitCode>;

export type CommandStatus = keyof typeof STATUS_EXIT_CODE;
export const COMMAND_STATUSES = Object.keys(STATUS_EXIT_CODE) as [CommandStatus, ...CommandStatus[]];

/** Claude Code command hook exit codes (code.claude.com/docs/en/hooks): 0 proceeds, 2 blocks and shows stderr to Claude. */
export const HOOK_EXIT = { proceed: 0, block: 2 } as const;

/**
 * Exit code a Claude Code Hook handler returns for a kata result. Only success proceeds; every other outcome,
 * including an internal error, an exit code this table does not know, a crash (null) or a timeout, blocks: a check
 * that did not run is not a pass (ADR-028 criterion "未検証を合格としない"). The handler prints a short summary of the
 * JSON diagnostics to stderr (Claude Code shows it to Claude) and never secrets. Whether a given Hook event can block at
 * all (e.g. PostToolUse cannot undo a tool call) and the retry limit are ADR-028's decision (E37-01), not this table's.
 */
export function hookExitCode(kataExitCode: number | null): (typeof HOOK_EXIT)[keyof typeof HOOK_EXIT] {
  return kataExitCode === EXIT_CODES.success ? HOOK_EXIT.proceed : HOOK_EXIT.block;
}

/** The table as data, for documentation and tests: kata exit code → meaning → Hook exit code. */
export const EXIT_CODE_TABLE = (Object.entries(EXIT_CODES) as [keyof typeof EXIT_CODES, ExitCode][]).map(([name, code]) => ({
  code,
  name,
  statuses: COMMAND_STATUSES.filter((s) => STATUS_EXIT_CODE[s] === code),
  hookExitCode: hookExitCode(code),
}));
