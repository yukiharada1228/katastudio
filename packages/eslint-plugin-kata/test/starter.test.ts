// Test plan "normal": the whole generated-app template (packages/starter, including its booking fixture app) passes
// the db policy with 0 errors, with the layer globs of the starter's own interim persistence boundary
// (packages/starter/eslint.config.js, E29-01), so the starter can switch to this plugin later.
//
// - ORM boundary (E16-01 evaluation): always runs. The starter's node_modules is not needed (packages are external
//   by name, as in packages/analyzer-ts/test/starter-smoke.test.ts).
// - Type-aware rules: need the starter's own node_modules (drizzle-orm and @cloudflare/workers-types types). The
//   starter is not a root workspace and CI does not install it in the root job, so this part runs only where
//   `npm ci --ignore-scripts` was run in packages/starter (locally; the result is recorded in the PR).
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, test } from 'vitest';
import { checkOrmBoundary } from '../src/orm-boundary.ts';
import { lint, TODAY } from './helpers.ts';

const STARTER = fileURLToPath(new URL('../../starter/', import.meta.url));
const INSTALLED = existsSync(join(STARTER, 'node_modules/drizzle-orm/package.json')) && existsSync(join(STARTER, 'node_modules/@cloudflare/workers-types/package.json'));

/** packages/starter/eslint.config.js: `inApp` (the app and the fixture apps under test/fixtures/) */
const inApp = (pattern: string): string[] => [pattern, `test/fixtures/*/${pattern}`];
export const STARTER_POLICY = {
  files: [...inApp('apps/api/src/**/*.ts'), ...inApp('packages/**/*.ts')],
  ignores: ['test/fixtures/*/packages/modules/*/test/**', '**/*.test.ts'],
  persistence: { files: [...inApp('packages/modules/*/adapters/**/*.ts'), ...inApp('packages/platform/db/**/*.ts')], ignores: inApp('packages/modules/*/adapters/router.ts') },
  schema: { files: inApp('packages/modules/*/adapters/schema.ts') },
  compositionRoot: { files: inApp('apps/api/src/composition.ts') },
};

describe('packages/starter', () => {
  test('ORM boundary: no Domain, Application or Presentation dependency on the ORM, nothing unresolved', () => {
    const r = checkOrmBoundary(STARTER, { today: TODAY, tsconfig: 'tsconfig.architecture.json' });
    assert.ok(r.ok, JSON.stringify(!r.ok && r.issues));
    assert.deepEqual(r.findings, []);
    assert.equal(r.passed, true);
  });

  test.skipIf(!INSTALLED)('db-policy rules: 0 findings on the starter and its booking fixture (needs packages/starter/node_modules)', async () => {
    const r = await lint({
      cwd: STARTER,
      parserOptions: { project: ['./tsconfig.json', './tsconfig.test.json'], tsconfigRootDir: STARTER },
      policy: STARTER_POLICY,
      // as a db-policy run: inline comments do not switch rules off (and the starter's comments name rules not loaded here)
      noInlineConfig: true,
      patterns: ['apps/api/src', 'packages', 'test/fixtures/booking/apps/api/src', 'test/fixtures/booking/packages'],
    });
    assert.ok(r.files.length > 30, `linted ${r.files.length} files`);
    assert.ok(r.files.includes('test/fixtures/booking/packages/modules/booking/adapters/drizzle-booking-repository.ts'));
    assert.deepEqual(r.messages, []);
    // not vacuous: with types resolved, the starter's composition root checked as ordinary app code is reported
    const probe = await lint({
      cwd: STARTER,
      parserOptions: { project: ['./tsconfig.json'], tsconfigRootDir: STARTER },
      policy: { ...STARTER_POLICY, compositionRoot: { files: ['none/**'] } },
      noInlineConfig: true,
      patterns: ['apps/api/src/composition.ts'],
    });
    assert.deepEqual([...new Set(probe.messages.map((m) => m.ruleId))].sort(), ['db-policy/d1-binding-escape', 'db-policy/driver-import']);
  });
});
