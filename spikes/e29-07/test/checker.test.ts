import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { run } from '../src/cli.ts';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), '../fixtures/app');

function markers(kind: 'expect' | 'expect-excepted'): Set<string> {
  const out = new Set<string>();
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (p.endsWith('.ts')) {
        fs.readFileSync(p, 'utf8').split('\n').forEach((line, i) => {
          const m = new RegExp(`// ${kind}: (.*)$`).exec(line);
          if (m) for (const r of m[1]!.trim().split(/\s+/)) out.add(`${path.relative(ROOT, p)}:${i + 1}:${r}`);
        });
      }
    }
  };
  walk(path.join(ROOT, 'src'));
  return out;
}

test('fixture findings equal the expect markers exactly (no false positives / negatives)', () => {
  const res = run(ROOT, '2026-12-10');
  const got = new Set(res.findings.filter((f) => f.status !== 'excepted').map((f) => `${f.sourcePath}:${f.sourceRange.start.line}:${f.ruleId}`));
  const want = markers('expect');
  assert.deepEqual([...got].filter((x) => !want.has(x)).sort(), [], 'unexpected findings');
  assert.deepEqual([...want].filter((x) => !got.has(x)).sort(), [], 'missed findings');
  const excepted = new Set(res.findings.filter((f) => f.status === 'excepted').map((f) => `${f.sourcePath}:${f.sourceRange.start.line}:${f.ruleId}`));
  assert.deepEqual([...excepted].sort(), [...markers('expect-excepted')].sort());
  assert.equal(res.ok, false);
  assert.deepEqual(res.registryProblems, []);
});

test('positive files produce no findings', () => {
  const res = run(ROOT, '2026-12-10');
  for (const f of ['src/persistence/user-repository.ts', 'src/db/schema/users.ts', 'src/composition/root.ts', 'src/persistence/reexport.ts']) {
    assert.deepEqual(res.findings.filter((x) => x.sourcePath === f), [], f);
  }
});

test('documented limits are really not detected (limits.ts)', () => {
  const res = run(ROOT, '2026-12-10');
  const lines = fs.readFileSync(path.join(ROOT, 'src/persistence/limits.ts'), 'utf8').split('\n');
  const limitLines = lines.flatMap((l, i) => (l.includes('// limit:') ? [i + 1] : []));
  assert.equal(limitLines.length, 6);
  assert.deepEqual(res.findings.filter((f) => f.sourcePath === 'src/persistence/limits.ts'), []);
});

test('unresolved findings carry status "unresolved" (never pass)', () => {
  const res = run(ROOT, '2026-12-10');
  const u = res.findings.filter((f) => f.ruleId === 'db-policy/unresolved');
  assert.ok(u.length >= 5);
  assert.ok(u.every((f) => f.status === 'unresolved'));
});

test('output shape: ruleId, severity, sourcePath, sourceRange, status', () => {
  const res = run(ROOT, '2026-12-10');
  for (const f of res.findings) {
    assert.equal(f.severity, 'error');
    assert.match(f.ruleId, /^db-policy\//);
    assert.ok(f.sourceRange.start.line >= 1 && f.sourceRange.end.line >= f.sourceRange.start.line);
  }
});
