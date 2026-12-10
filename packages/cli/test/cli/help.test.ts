// E32-05 test plan (normal): every subcommand shows --help with exit 0; golden help text; command discovery.
import { describe, expect, it } from 'vitest';
import { COMMANDS } from '../../src/contracts/output.ts';
import { loadCommands } from '../../src/main.ts';
import { expectGolden } from './golden.ts';
import { kata, tempDir } from './helpers.ts';

const cwd = tempDir('help');

describe('command discovery', () => {
  it('registers one command per file in src/commands/, each a contract command', async () => {
    const commands = await loadCommands();
    expect(commands.map((c) => c.name)).toEqual(['add', 'doctor', 'init', 'list', 'search']);
    for (const c of commands) expect(COMMANDS).toContain(c.name);
  });
});

describe('--help', () => {
  it('kata --help prints the golden main help on stdout and exits 0', async () => {
    const r = await kata(['--help'], { cwd });
    expect(r).toMatchObject({ code: 0, stderr: '' });
    expectGolden('help.txt', r.stdout);
    expect(await kata(['-h'], { cwd })).toEqual(r);
    expect(await kata(['help'], { cwd })).toEqual(r);
  });

  it.each(['add', 'doctor', 'init', 'list', 'search'])('kata %s --help prints the golden help and exits 0 (also with --json, -h, help <cmd>)', async (name) => {
    const r = await kata([name, '--help'], { cwd });
    expect(r).toMatchObject({ code: 0, stderr: '' });
    expectGolden(`help-${name}.txt`, r.stdout);
    for (const argv of [[name, '-h'], ['--help', name], ['help', name], [name, '--help', '--json']]) expect(await kata(argv, { cwd })).toEqual(r);
  });

  it('help never runs the command or the registry self-check (works with a broken registry)', async () => {
    const r = await kata(['list', '--help'], { cwd, registry: { root: '/nonexistent', indexSha256: '0'.repeat(64) } });
    expect(r.code).toBe(0);
  });

  it('no command: usage on stderr, exit 2', async () => {
    const r = await kata([], { cwd });
    expect(r.code).toBe(2);
    expect(r.stdout).toBe('');
    expect(r.stderr).toContain('Usage:');
  });

  it('an unknown command: stderr only (stdout empty even with --json), exit 2, the typed name is not echoed', async () => {
    const r = await kata(['frobnicate-x9', '--json'], { cwd });
    expect(r).toMatchObject({ code: 2, stdout: '' });
    expect(r.stderr).not.toContain('frobnicate-x9');
  });

  it('a contract command this version does not implement: help exits 2, a run reports command-not-available as JSON', async () => {
    expect((await kata(['check', '--help'], { cwd })).code).toBe(2);
    const r = await kata(['check', '--json'], { cwd });
    expect(r.code).toBe(2);
    expect(JSON.parse(r.stdout)).toMatchObject({ command: 'check', status: 'invalid-input', exitCode: 2, planDigest: null, diagnostics: [{ ruleId: 'kata/command-not-available' }] });
  });
});
