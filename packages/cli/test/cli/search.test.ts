// E32-05-AT01: in a starter project, `kata search --json` passes the JSON schema; auth, storage and python are
// available, ai, billing and queue are not.
import { describe, expect, it } from 'vitest';
import { CommandOutputSchema } from '../../src/contracts/output.ts';
import { SearchDataSchema, type SearchData } from '../../src/commands/search.ts';
import { expectGolden } from './golden.ts';
import { buildRegistry, kata, makeProject, tempDir, treeDigest } from './helpers.ts';

const registry = buildRegistry(tempDir('registry'));
const project = makeProject(tempDir('starter'));

async function searchJson(argv: string[] = []) {
  const r = await kata(['search', ...argv, '--json'], { cwd: project, registry });
  return { ...r, out: JSON.parse(r.stdout) as { data: SearchData } & Record<string, unknown> };
}

describe('kata search --json (AT01)', () => {
  it('passes the output schema and the strict data schema; P0 bundled modules available, P1 unavailable', async () => {
    const before = treeDigest(project);
    const { code, stdout, stderr, out } = await searchJson();
    expect(code).toBe(0);
    expect(stderr).toBe('');
    expect(CommandOutputSchema.safeParse(out).success).toBe(true);
    expect(SearchDataSchema.safeParse(out.data).success).toBe(true);
    const byName = Object.fromEntries(out.data.modules.map((m) => [m.name, m]));
    for (const n of ['auth', 'storage', 'python']) expect(byName[n]).toMatchObject({ available: true, priority: 'P0', unavailableReason: null });
    for (const n of ['ai', 'billing', 'queue']) expect(byName[n]).toMatchObject({ available: false, priority: 'P1', version: null, unavailableReason: 'not-in-bundled-registry' });
    expect(out.data.modules).toHaveLength(6);
    expectGolden('search.json', stdout);
    expect(treeDigest(project)).toBe(before);
  });

  it('filters by name, summary and capability, case-insensitively', async () => {
    expect((await searchJson(['AUTH'])).out.data.modules.map((m) => m.name)).toEqual(['auth']);
    expect((await searchJson(['file-storage'])).out.data.modules.map((m) => m.name)).toEqual(['storage']);
    expect((await searchJson(['stripe'])).out.data.modules.map((m) => m.name)).toEqual(['billing']);
    const none = await searchJson(['zzz-nothing']);
    expect(none.code).toBe(0);
    expect(none.out.data.modules).toEqual([]);
  });

  it('refuses a malformed query with exit 2 and does not echo it', async () => {
    for (const q of ['../etc', 'a'.repeat(65), '$(id)', '']) {
      const r = await kata(['search', q, '--json'], { cwd: project, registry });
      expect(r.code).toBe(2);
      const out = JSON.parse(r.stdout) as { status: string; diagnostics: { ruleId: string }[] };
      expect(out).toMatchObject({ status: 'invalid-input', diagnostics: [{ ruleId: 'kata/invalid-query' }] });
      if (q) expect(r.stdout).not.toContain(q);
    }
  });

  it('refuses a second positional argument and an unknown option with exit 2', async () => {
    expect((await kata(['search', 'a', 'b', '--json'], { cwd: project, registry })).code).toBe(2);
    expect((await kata(['search', '--url', 'https://example.invalid', '--json'], { cwd: project, registry })).code).toBe(2);
  });

  it('works outside a project too (it reads only the bundled registry)', async () => {
    expect((await kata(['search', '--json'], { cwd: tempDir('outside'), registry })).code).toBe(0);
  });

  it('prints a table without --json', async () => {
    const r = await kata(['search'], { cwd: project, registry });
    expect(r.code).toBe(0);
    expectGolden('search.txt', r.stdout);
  });
});
