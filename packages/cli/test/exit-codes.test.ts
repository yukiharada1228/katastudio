// E32-01-AT03: the exit code table, checked against the Claude Code Hook rule (only exit 2 blocks;
// code.claude.com/docs/en/hooks, retrieved 2026-12-10). A Hook handler maps every non-success kata result to 2.
import { describe, expect, it } from 'vitest';
import { COMMAND_STATUSES, EXIT_CODE_TABLE, EXIT_CODES, HOOK_EXIT, STATUS_EXIT_CODE, hookExitCode } from '../src/contracts/index.ts';

describe('exit code table (design §22.2, ADR-024)', () => {
  it('keeps the measured meanings 0/2/3/4/5 and reserves 1 for internal errors', () => {
    expect(EXIT_CODES).toEqual({ success: 0, internal: 1, input: 2, conflict: 3, verification: 4, recovery: 5 });
  });

  it('gives every status exactly one exit code, and every exit code at least one status', () => {
    for (const s of COMMAND_STATUSES) expect(Object.values(EXIT_CODES)).toContain(STATUS_EXIT_CODE[s]);
    for (const row of EXIT_CODE_TABLE) expect(row.statuses.length).toBeGreaterThan(0);
  });

  it('matches the table recorded in ADR-023', () => {
    expect(EXIT_CODE_TABLE.map((r) => [r.code, r.name, r.statuses.join('|'), r.hookExitCode])).toEqual([
      [0, 'success', 'ok|planned|already-applied', 0],
      [1, 'internal', 'internal-error', 2],
      [2, 'input', 'invalid-input|incompatible|plan-mismatch', 2],
      [3, 'conflict', 'conflict|busy', 2],
      [4, 'verification', 'verification-failed', 2],
      [5, 'recovery', 'recovery-pending|recovery-required', 2],
    ]);
  });
});

describe('Claude Code Hook mapping (AT03)', () => {
  it('a verification failure blocks (exit 2), although kata exits 4', () => {
    expect(EXIT_CODES.verification).not.toBe(HOOK_EXIT.block);
    expect(hookExitCode(EXIT_CODES.verification)).toBe(HOOK_EXIT.block);
  });

  it('only success proceeds; crashes, timeouts (null) and unknown codes block', () => {
    expect(hookExitCode(0)).toBe(0);
    for (const c of [1, 2, 3, 4, 5, 124, 137, 255, null]) expect(hookExitCode(c)).toBe(2);
  });
});
