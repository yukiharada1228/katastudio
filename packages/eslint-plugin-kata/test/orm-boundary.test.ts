// The ORM layer boundary over the E16-01 rule evaluation (E29-02-AT04): tests/fixtures/db-policy/boundary. Each
// negative file states `expect: <ruleId> <reason>` in its first line; the findings must equal those exactly.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { test } from 'vitest';
import { checkOrmBoundary, isBindingPackage, isOrmPackage } from '../src/orm-boundary.ts';
import { FIXTURES, TODAY } from './helpers.ts';

const ROOT = join(FIXTURES, 'boundary');

function expected(): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (p.endsWith('.ts')) {
        const m = /expect: (\S+) (\S+)$/.exec(readFileSync(p, 'utf8').split('\n')[0] ?? '');
        if (m) out.push(`${relative(ROOT, p).split(sep).join('/')} ${m[1]} ${m[2]}`);
      }
    }
  };
  walk(join(ROOT, 'apps'));
  walk(join(ROOT, 'packages'));
  return out.sort();
}

test('AT04 Domain, Application and Presentation dependencies on the ORM are found (type-only imports included)', () => {
  const r = checkOrmBoundary(ROOT, { today: TODAY });
  assert.ok(r.ok, JSON.stringify(!r.ok && r.issues));
  const got = r.findings.map((f) => `${f.sourcePath} ${f.ruleId} ${f.reason}`).sort();
  assert.deepEqual(got, expected());
  assert.ok(got.includes('packages/modules/users/domain/neg-schema-type.ts arch/dep/domain-pure persistence-file'));
  assert.equal(r.passed, false);
  for (const f of r.findings) {
    assert.equal(f.status, f.reason === 'unresolved' ? 'unknown' : 'violation');
    assert.ok(f.sourceRange && f.sourceRange.startLine >= 1, `${f.sourcePath} has a position`);
  }
});

test('positive files have no boundary finding', () => {
  const r = checkOrmBoundary(ROOT, { today: TODAY });
  assert.ok(r.ok);
  const files = new Set(r.findings.map((f) => f.sourcePath));
  for (const f of ['packages/modules/users/domain/user.ts', 'packages/modules/users/application/ports.ts', 'packages/modules/users/adapters/user-repository.ts', 'packages/modules/users/adapters/schema.ts', 'apps/api/src/composition.ts', 'packages/platform/db/db.ts']) {
    assert.ok(!files.has(f), f);
  }
});

test('an unresolvable import never passes (an unknown diagnostic is a finding)', () => {
  const r = checkOrmBoundary(ROOT, { today: TODAY });
  assert.ok(r.ok);
  const u = r.findings.filter((f) => f.reason === 'unresolved');
  assert.deepEqual(u.map((f) => `${f.sourcePath} ${f.status}`), ['packages/modules/users/domain/neg-dynamic.ts unknown']);
});

test('the DB binding: its type package and the bindings file are persistence dependencies (scope: ORM and DB binding)', () => {
  const r = checkOrmBoundary(ROOT, { today: TODAY });
  assert.ok(r.ok);
  const got = r.findings.filter((f) => f.reason === 'binding-package' || f.reason === 'binding-file').map((f) => `${f.sourcePath} ${f.reason}`).sort();
  assert.deepEqual(got, ['packages/modules/users/application/neg-bindings.ts binding-file', 'packages/modules/users/domain/neg-binding-type.ts binding-package']);
  for (const p of ['@cloudflare/workers-types', '@cloudflare/workers-types/experimental']) assert.ok(isBindingPackage(p), p);
  assert.ok(!isBindingPackage('@cloudflare/workers-typesx'));
});

test('invalid rules: nothing is checked and the result is not ok', () => {
  const r = checkOrmBoundary(ROOT, { today: TODAY, rules: { version: 'architecture-rules@0' } });
  assert.equal(r.ok, false);
});

test('ORM packages: drizzle-orm, drizzle-kit and the drivers, with subpaths', () => {
  for (const p of ['drizzle-orm', 'drizzle-orm/sqlite-core', 'drizzle-kit', 'node:sqlite', 'better-sqlite3', '@libsql/client', 'pg']) assert.ok(isOrmPackage(p), p);
  for (const p of ['zod', 'hono', 'drizzle-ormx', 'pgx', 'node:fs']) assert.ok(!isOrmPackage(p), p);
});
