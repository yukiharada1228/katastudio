// Compat fixtures (E38-07, ADR-048): the cases a dependency update PR must pass. Every case runs a real command of the
// repository (the starter's dependency check, `npm ls`, the pinned tsc, Node's type stripping, the vulnerability scan
// on a saved report) and compares its exit code and output with tests/fixtures/compat/cases.json.
// Procedure: docs/operations/dependency-update.md.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const repoRoot = process.cwd();
const COMPAT = 'tests/fixtures/compat';
const DOC = 'docs/operations/dependency-update.md';

interface Case {
  id: string;
  kind: 'deps-check' | 'npm-ls' | 'tsc' | 'node-run' | 'audit-report';
  dir?: string;
  file?: string;
  today?: string;
  why: string;
  expect: { exit?: number; findings?: string[]; problems?: string[]; diagnostics?: string[]; stdout?: string; output?: string[] };
}

const { cases } = JSON.parse(readFileSync(join(COMPAT, 'cases.json'), 'utf8')) as { cases: Case[] };

function run(cmd: string, args: string[]): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(cmd, args, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return { status: r.status, stdout: r.stdout, stderr: r.stderr };
}

// "  - [version] @scope/name (package.json dependencies): ..." -> "version @scope/name"
function findings(stderr: string): string[] {
  return [...stderr.matchAll(/^ {2}- \[(\w+)\] (.+?) \(/gm)].map((m) => `${m[1]} ${m[2]}`);
}

function runCase(c: Case): void {
  switch (c.kind) {
    case 'deps-check': {
      const args = ['packages/starter/scripts/check-dependencies.mjs', '--dir', c.dir ?? ''];
      if (c.today) args.push('--today', c.today);
      const r = run(process.execPath, args);
      expect({ exit: r.status, findings: findings(r.stderr) }, r.stdout + r.stderr).toEqual({ exit: c.expect.exit, findings: c.expect.findings });
      return;
    }
    case 'npm-ls': {
      // Offline: reads node_modules and the lockfile only.
      const r = run('npm', ['ls', '--all', '--json', '--offline', '--prefix', c.dir ?? '.']);
      const out = JSON.parse(r.stdout) as { problems?: string[] };
      const problems = (out.problems ?? []).map((p) => p.split(`${repoRoot}/`).join('')).sort();
      expect(problems, r.stderr).toEqual([...(c.expect.problems ?? [])].sort());
      return;
    }
    case 'tsc': {
      const r = run(process.execPath, ['node_modules/@typescript/native/bin/tsc', '-p', c.dir ?? '']);
      const codes = [...r.stdout.matchAll(/error (TS\d+):/g)].map((m) => m[1]);
      expect({ exit: r.status, diagnostics: codes }, r.stdout).toEqual({ exit: c.expect.exit, diagnostics: c.expect.diagnostics });
      return;
    }
    case 'node-run': {
      const r = run(process.execPath, [c.file ?? '']);
      expect({ exit: r.status, stdout: r.stdout.trim() }, r.stderr).toEqual({ exit: c.expect.exit, stdout: c.expect.stdout });
      return;
    }
    case 'audit-report': {
      const r = run(process.execPath, ['scripts/ci/audit-deps.ts', '--report', c.file ?? '']);
      expect(r.status, r.stdout + r.stderr).toBe(c.expect.exit);
      for (const s of c.expect.output ?? []) expect(r.stdout + r.stderr).toContain(s);
      return;
    }
  }
}

describe('compat fixtures (E38-07, tests/fixtures/compat/cases.json)', () => {
  for (const c of cases) it(`${c.id}: ${c.why}`, () => { runCase(c); });
});

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe('compat fixture set', () => {
  it('has unique ids, known kinds and existing paths', () => {
    const ids = cases.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const c of cases) {
      expect(['deps-check', 'npm-ls', 'tsc', 'node-run', 'audit-report']).toContain(c.kind);
      expect(c.why.length, c.id).toBeGreaterThan(10);
      expect(c.expect.exit ?? c.expect.problems, c.id).toBeDefined();
      for (const p of [c.dir, c.file]) if (p !== undefined) expect(existsSync(p), `${c.id}: ${p}`).toBe(true);
    }
  });

  it('runs every fixture it contains (no fixture is left out of cases.json)', () => {
    const used = cases.flatMap((c) => [c.dir, c.file]).filter((p): p is string => p !== undefined);
    const files = walk(COMPAT).map((p) => relative(repoRoot, join(repoRoot, p))).filter((p) => !/\/(cases\.json|README\.md)$/.test(p));
    const orphans = files.filter((f) => !used.some((u) => f === u || f.startsWith(`${u}/`)));
    expect(orphans).toEqual([]);
  });

  it('covers the test plan: the current lockfiles, a patch update, a linked peer update and a vulnerable version', () => {
    const outcome = (id: string) => cases.find((c) => c.id === id)?.expect.exit;
    expect(outcome('starter-current')).toBe(0);
    expect(outcome('patch-update-consistent')).toBe(0);
    expect(outcome('patch-update-allowlist-not-updated')).toBe(1);
    expect(outcome('peer-linked-both-updated')).toBe(0);
    expect(outcome('peer-linked-one-updated')).toBe(1);
    expect(outcome('vulnerable-advisory')).toBe(1);
    expect(outcome('vulnerable-not-yet-updated')).toBe(1);
  });

  // Security (test plan): no secret-shaped canary or personal data in the fixtures or the procedure.
  it('keeps e-mail addresses and credential names out of the fixtures and the procedure', () => {
    for (const f of [...walk(COMPAT), DOC]) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+[a-z]/i);
      expect(text, f).not.toMatch(/ANTHROPIC_(API_KEY|AUTH_TOKEN)=|sk-ant-|CLAUDE_CODE_OAUTH_TOKEN=|\.credentials\.json/);
    }
  });

  it('the procedure names only scripts and files that exist', () => {
    const text = readFileSync(DOC, 'utf8');
    const paths = [...new Set([...text.matchAll(/`((?:scripts|packages|tests|docs|\.github)\/[^`\s<>*]+?)`/g)].map((m) => m[1] ?? ''))];
    expect(paths.length).toBeGreaterThan(5);
    expect(paths.filter((p) => !existsSync(p.replace(/\/$/, '')))).toEqual([]);
  });
});
