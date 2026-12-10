// The developer commands, run as Node runs them (type stripping, no build).
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { committedNames, tempDir } from './helpers.ts';

const PKG = join(import.meta.dirname, '..');
const run = (...args: string[]) => spawnSync(process.execPath, ['src/db/cli.ts', ...args], { cwd: PKG, encoding: 'utf8', timeout: 30_000 });

describe('src/db/cli.ts', () => {
  it('check verifies the committed migrations; manifest prints the committed manifest', () => {
    const check = run('check');
    expect(check.status, check.stderr).toBe(0);
    const manifest = run('manifest');
    expect(manifest.status, manifest.stderr).toBe(0);
    expect((JSON.parse(manifest.stdout) as { migrations: { name: string }[] }).migrations.map((m) => m.name)).toEqual(committedNames());
  });

  it('status, migrate, migrate again, status', () => {
    const dataDir = join(tempDir(), 'studio-data');
    const before = run('status', '--data-dir', dataDir);
    expect(before.status, before.stderr).toBe(0);
    expect(JSON.parse(before.stdout)).toEqual({ applied: [], pending: committedNames(), problems: [] });
    const first = run('migrate', '--data-dir', dataDir);
    expect(first.status, first.stderr).toBe(0);
    expect(JSON.parse(first.stdout)).toEqual({ applied: committedNames(), alreadyApplied: [] });
    const second = run('migrate', '--data-dir', dataDir);
    expect(JSON.parse(second.stdout)).toEqual({ applied: [], alreadyApplied: committedNames() });
    expect(JSON.parse(run('status', '--data-dir', dataDir).stdout)).toEqual({ applied: committedNames(), pending: [], problems: [] });
  });

  it('fails without --data-dir and on an unknown command', () => {
    expect(run('migrate').status).toBe(1);
    expect(run('push').status).toBe(2);
  });
});
