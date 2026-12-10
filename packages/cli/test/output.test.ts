// E32-01-AT02: golden --json outputs (success, conflict, verification failure, plus dry-run and recovery-required)
// all pass the common output schema; outputs that break the contract are refused.
import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CommandOutputSchema, validate, type CommandOutput } from '../src/contracts/index.ts';
import { clone, fixture } from './helpers.ts';

const GOLDEN = readdirSync(new URL('./fixtures/golden/', import.meta.url)).filter((f) => f.endsWith('.json')).sort();

describe('golden outputs (AT02)', () => {
  it('covers success, conflict and verification failure', () => {
    expect(GOLDEN).toEqual(expect.arrayContaining(['add-success.json', 'add-conflict.json', 'check-verification-failed.json']));
  });

  it.each(GOLDEN)('%s is valid', (file) => {
    const out = fixture(`golden/${file}`);
    const r = validate(CommandOutputSchema, out);
    expect(r, JSON.stringify(r)).toEqual({ ok: true, value: out });
  });
});

describe('output: data', () => {
  it('accepts a command-specific payload without forbidden keys', () => {
    const o = clone(fixture<CommandOutput>('golden/add-success.json')) as unknown as Record<string, unknown>;
    o.data = { modules: [{ name: 'auth', version: '0.1.0', requiredSecrets: ['BETTER_AUTH_SECRET'] }], count: 1 };
    expect(validate(CommandOutputSchema, o).ok).toBe(true);
  });
});

describe('output: negative', () => {
  const success = fixture<CommandOutput>('golden/add-success.json');
  const conflict = fixture<CommandOutput>('golden/add-conflict.json');
  const failed = fixture<CommandOutput>('golden/check-verification-failed.json');
  const cases: [string, CommandOutput, (o: Record<string, unknown>) => void, string, RegExp][] = [
    ['exit code that does not match status', success, (o) => (o.exitCode = 3), 'exitCode', /has exit code 0/],
    ['verification failure passed through as Hook-blocking 2', failed, (o) => (o.exitCode = 2), 'exitCode', /has exit code 4/],
    ['unknown exit code', success, (o) => (o.exitCode = 7), 'exitCode', /Invalid input/],
    ['unknown status', success, (o) => (o.status = 'partial'), 'status', /Invalid option/],
    ['failure without an error diagnostic', failed, (o) => (o.diagnostics = []), 'diagnostics', /at least one error/],
    ['success with an error diagnostic', success, (o) => ((o.diagnostics as Record<string, unknown>[])[0]!.severity = 'error'), 'diagnostics', /no error diagnostic/],
    ['add without planDigest', success, (o) => (o.planDigest = null), 'planDigest', /reports the planDigest/],
    ['planHash instead of planDigest', success, (o) => (o.planHash = o.planDigest), '', /Unrecognized key/],
    ['check with a planDigest', failed, (o) => (o.planDigest = 'a'.repeat(64)), 'planDigest', /has no plan/],
    ['conflict without paths', conflict, (o) => delete o.conflicts, 'conflicts', /lists the conflicting paths/],
    ['planned but not a dry-run', success, (o) => (o.status = 'planned'), 'dryRun', /dry-run/],
    ['check dry-run', failed, (o) => (o.dryRun = true), 'dryRun', /has no dry-run/],
    ['bad rule id', failed, (o) => ((o.diagnostics as Record<string, unknown>[])[0]!.ruleId = 'Domain Pure'), 'diagnostics.0.ruleId', /pattern/],
    ['range without path', failed, (o) => delete (o.diagnostics as Record<string, unknown>[])[0]!.sourcePath, 'diagnostics.0.sourceRange', /requires sourcePath/],
    ['inverted range', failed, (o) => ((o.diagnostics as Record<string, unknown>[])[0]!.sourceRange = { startLine: 5, endLine: 4 }), 'diagnostics.0.sourceRange', /endLine < startLine/],
    ['absolute sourcePath', failed, (o) => ((o.diagnostics as Record<string, unknown>[])[0]!.sourcePath = '/Users/someone/app/x.ts'), 'diagnostics.0.sourcePath', /pattern/],
    ['file content in a change', success, (o) => ((o.changes as Record<string, unknown>[])[0]!.content = 'x'), 'changes.0', /Unrecognized key/],
    ['create with a preimage', success, (o) => ((o.changes as Record<string, unknown>[])[0]!.preimageSha256 = 'a'.repeat(64)), 'changes.0', /do not match action create/],
    ['unknown command', success, (o) => (o.command = 'deploy'), 'command', /Invalid option/],
    ['file content in data', success, (o) => (o.data = { content: 'x' }), 'data.content', /ADR-025/],
    ['env in data', success, (o) => (o.data = { env: { SECRET: 'x' } }), 'data.env', /ADR-025/],
    ['nested credential key in data', success, (o) => (o.data = { modules: [{ name: 'auth', apiKey: 'x' }] }), 'data.modules.0.apiKey', /ADR-025/],
    ['database rows in data', success, (o) => (o.data = { table: { rows: [] } }), 'data.table.rows', /ADR-025/],
  ];
  it.each(cases)('rejects: %s', (_n, base, fn, path, message) => {
    const o = clone(base) as unknown as Record<string, unknown>;
    fn(o);
    const r = validate(CommandOutputSchema, o);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.some((i) => i.path === path && message.test(i.message)), JSON.stringify(r.issues)).toBe(true);
  });
});
