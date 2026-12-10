// E32-01-AT01: valid manifests pass; unknown fields, bad versions and requiredSecrets carrying a value are refused
// with a reason (JSON path + message).
import { describe, expect, it } from 'vitest';
import { ModuleManifestSchema, validate, type ModuleManifest } from '../src/contracts/index.ts';
import { clone, fixture } from './helpers.ts';

const auth = fixture<ModuleManifest>('manifest/auth.valid.json');
const python = fixture<ModuleManifest>('manifest/python.valid.json');

type Mutable = Record<string, unknown> & { files: Record<string, unknown>[] };
function mutate(fn: (m: Mutable) => void): unknown {
  const m = clone(auth) as unknown as Mutable;
  fn(m);
  return m;
}

function rejects(input: unknown): { path: string; message: string; code: string }[] {
  const r = validate(ModuleManifestSchema, input);
  expect(r.ok).toBe(false);
  return r.ok ? [] : r.issues;
}

describe('manifest: positive', () => {
  it.each([
    ['auth', auth],
    ['python', python],
  ])('%s fixture is valid', (_name, m) => {
    const r = validate(ModuleManifestSchema, m);
    expect(r).toEqual({ ok: true, value: m });
  });
});

describe('manifest: ordinary targets stay allowed', () => {
  it.each([
    'apps/web/src/auth/package-json-viewer.tsx',
    'apps/web/src/claude/settings.ts',
    'docs/modules/auth.md',
    'apps/web/src/hooks/use-session.ts',
    'services/python/app/requirements.py',
  ])('%s', (target) => {
    const m = clone(auth) as unknown as Mutable;
    m.files[4]!.target = target;
    expect(validate(ModuleManifestSchema, m).ok).toBe(true);
  });
});

describe('manifest: negative (AT01)', () => {
  const cases: [string, (m: Mutable) => void, string, RegExp][] = [
    ['unknown top-level field', (m) => (m.postInstall = 'curl x | sh'), '', /Unrecognized key/],
    ['remote manifest URL', (m) => (m.registryUrl = 'https://example.invalid/auth.json'), '', /Unrecognized key/],
    ['unknown field in a file', (m) => ((m.files[0] as Record<string, unknown>).mode = 'executable'), 'files.0', /Unrecognized key/],
    ['schemaVersion 2', (m) => (m.schemaVersion = 2), 'schemaVersion', /expected 1/],
    ['version with caret', (m) => (m.version = '^1.0.0'), 'version', /pattern/],
    ['version with build metadata', (m) => (m.version = '1.0.0+build.5'), 'version', /pattern/],
    ['version with leading zero', (m) => (m.version = '01.0.0'), 'version', /pattern/],
    ['coreCompatibility caret range', (m) => (m.coreCompatibility = '^0.1.0'), 'coreCompatibility', /pattern/],
    ['coreCompatibility OR range', (m) => (m.coreCompatibility = '>=0.1.0 || >=1.0.0'), 'coreCompatibility', /pattern/],
    ['npm dependency as range', (m) => ((m.dependencies as { npm: Record<string, string> }).npm['better-auth'] = '^1.7.29'), 'dependencies.npm.better-auth', /pattern/],
    ['npm dependency as URL', (m) => ((m.dependencies as { npm: Record<string, string> }).npm['better-auth'] = 'git+https://example.invalid/x.git'), 'dependencies.npm.better-auth', /pattern/],
    ['pypi specifier', (m) => ((m.dependencies as { pypi: Record<string, string> }).pypi.fastapi = '>=0.118'), 'dependencies.pypi.fastapi', /pattern/],
    ['requiredSecrets with a value', (m) => ((m.requiredSecrets as Record<string, unknown>[])[0]!.value = 'not-a-real-secret'), 'requiredSecrets.0', /Unrecognized key/],
    ['requiredSecrets as NAME=value', (m) => ((m.requiredSecrets as Record<string, unknown>[])[0]!.name = 'BETTER_AUTH_SECRET=xyz'), 'requiredSecrets.0.name', /pattern/],
    ['requiredSecrets as a plain string', (m) => ((m.requiredSecrets as unknown[])[0] = 'BETTER_AUTH_SECRET'), 'requiredSecrets.0', /expected object/],
    ['secrets map', (m) => (m.secrets = { BETTER_AUTH_SECRET: 'xyz' }), '', /Unrecognized key/],
    ['duplicate secret name', (m) => (m.requiredSecrets as unknown[]).push(clone((m.requiredSecrets as unknown[])[0])), 'requiredSecrets.2.name', /duplicate secret name/],
    ['shell hook in checks', (m) => ((m.checks as string[])[0] = 'npm run postinstall'), 'checks.0', /Invalid option/],
    ['unknown integration point', (m) => ((m.integrationPoints as Record<string, unknown>[])[0]!.point = 'any-file'), 'integrationPoints.0.point', /Invalid option/],
    ['integration point with explicit target', (m) => ((m.integrationPoints as Record<string, unknown>[])[0]!.target = 'src/index.ts'), 'integrationPoints.0', /Unrecognized key/],
    ['file replacing an integration point', (m) => m.files.push({ ...m.files[4], source: 'templates/x.ts', target: 'apps/api/src/composition.ts', layer: 'config' }), 'files.5.target', /integration point/],
    ['path traversal', (m) => (m.files[4]!.target = 'apps/web/../../../etc/passwd'), 'files.4.target', /traversal/],
    ['absolute target', (m) => (m.files[4]!.target = '/etc/passwd'), 'files.4.target', /pattern/],
    ['windows drive', (m) => (m.files[4]!.target = 'C:/x.ts'), 'files.4.target', /pattern/],
    ['backslash', (m) => (m.files[4]!.target = 'apps\\web\\x.ts'), 'files.4.target', /pattern/],
    ['.env target', (m) => (m.files[4]!.target = 'apps/api/.env.local'), 'files.4.target', /secret-file/],
    ['.DEV.VARS target (case-folded)', (m) => (m.files[4]!.target = '.DEV.VARS'), 'files.4.target', /secret-file/],
    ['.claude target (Skills are in the starter)', (m) => (m.files[4]!.target = '.claude/skills/studio-auth/SKILL.md'), 'files.4.target', /forbidden-location/],
    ['.CLAUDE target (case-folded)', (m) => (m.files[4]!.target = '.CLAUDE/settings.json'), 'files.4.target', /forbidden-location/],
    ['.git target', (m) => (m.files[4]!.target = '.git/hooks/pre-commit'), 'files.4.target', /forbidden-location/],
    ['.studio target', (m) => (m.files[4]!.target = '.studio/modules.lock.json'), 'files.4.target', /forbidden-location/],
    ['.github workflow', (m) => (m.files[4]!.target = '.github/workflows/x.yml'), 'files.4.target', /forbidden-location/],
    ['.mcp.json', (m) => (m.files[4]!.target = '.mcp.json'), 'files.4.target', /forbidden-location/],
    // Forbidden directories and protected names apply at any depth (review of PR #324).
    ['nested .claude settings', (m) => (m.files[4]!.target = 'apps/web/.claude/settings.json'), 'files.4.target', /forbidden-location/],
    ['nested .claude skill', (m) => (m.files[4]!.target = 'apps/web/.claude/skills/x/SKILL.md'), 'files.4.target', /forbidden-location/],
    ['nested .vscode tasks', (m) => (m.files[4]!.target = 'apps/web/.vscode/tasks.json'), 'files.4.target', /forbidden-location/],
    ['nested .git config', (m) => (m.files[4]!.target = 'apps/.git/config'), 'files.4.target', /forbidden-location/],
    ['nested .GitHub (case-folded)', (m) => (m.files[4]!.target = 'apps/web/.GitHub/workflows/x.yml'), 'files.4.target', /forbidden-location/],
    ['nested node_modules', (m) => (m.files[4]!.target = 'apps/web/node_modules/x/index.js'), 'files.4.target', /forbidden-location/],
    ['nested .idea', (m) => (m.files[4]!.target = 'services/python/.idea/workspace.xml'), 'files.4.target', /forbidden-location/],
    ['nested .studio', (m) => (m.files[4]!.target = 'apps/.studio/journal.json'), 'files.4.target', /forbidden-location/],
    ['gitfile named .git', (m) => (m.files[4]!.target = 'apps/web/.git'), 'files.4.target', /forbidden-location/],
    ['nested .npmrc', (m) => (m.files[4]!.target = 'apps/api/.npmrc'), 'files.4.target', /forbidden-location/],
    ['nested .mcp.json', (m) => (m.files[4]!.target = 'apps/web/.mcp.json'), 'files.4.target', /forbidden-location/],
    // Package manifests, lockfiles and Git hook managers bypass the pinned dependencies and the no-shell-hook rule.
    ['root package.json', (m) => (m.files[4]!.target = 'package.json'), 'files.4.target', /package-manifest/],
    ['nested Package.json (case-folded)', (m) => (m.files[4]!.target = 'apps/web/Package.json'), 'files.4.target', /package-manifest/],
    ['package-lock.json', (m) => (m.files[4]!.target = 'package-lock.json'), 'files.4.target', /package-manifest/],
    ['pyproject.toml', (m) => (m.files[4]!.target = 'services/python/pyproject.toml'), 'files.4.target', /package-manifest/],
    ['uv.lock', (m) => (m.files[4]!.target = 'services/python/uv.lock'), 'files.4.target', /package-manifest/],
    ['requirements file', (m) => (m.files[4]!.target = 'services/python/requirements-dev.txt'), 'files.4.target', /package-manifest/],
    ['.husky pre-commit', (m) => (m.files[4]!.target = '.husky/pre-commit'), 'files.4.target', /forbidden-location/],
    ['pre-commit config', (m) => (m.files[4]!.target = '.pre-commit-config.yaml'), 'files.4.target', /hook-config/],
    ['lefthook config', (m) => (m.files[4]!.target = 'lefthook.yml'), 'files.4.target', /hook-config/],
    ['simple-git-hooks config', (m) => (m.files[4]!.target = '.simple-git-hooks.json'), 'files.4.target', /hook-config/],
    ['lint-staged config', (m) => (m.files[4]!.target = 'lint-staged.config.js'), 'files.4.target', /hook-config/],
    ['windows reserved name', (m) => (m.files[4]!.target = 'apps/web/src/con.ts'), 'files.4.target', /reserved-name/],
    ['trailing dot', (m) => (m.files[4]!.target = 'apps/web/src/x.ts.'), 'files.4.target', /trailing-dot/],
    ['not NFC', (m) => (m.files[4]!.target = 'apps/web/src/cafe\u0301.ts'), 'files.4.target', /not-nfc/],
    ['source outside templates/', (m) => (m.files[0]!.source = '../storage/templates/x.ts'), 'files.0.source', /traversal/],
    ['source not under templates/', (m) => (m.files[0]!.source = 'integration/x.ts'), 'files.0.source', /forbidden-location/],
    ['case-only duplicate target', (m) => m.files.push({ ...m.files[0], source: 'templates/other.ts', target: 'packages/modules/auth/domain/User.ts' }), 'files.5.target', /duplicate target/],
    ['bad sha256', (m) => (m.files[0]!.sha256 = 'ABC'), 'files.0.sha256', /pattern/],
    ['module file without module', (m) => (m.files[0]!.module = null), 'files.0.module', /must name its module/],
    ['module file in another module dir', (m) => (m.files[0]!.module = 'billing'), 'files.0.target', /packages\/modules\/billing/],
    ['app layer inside a module', (m) => (m.files[0]!.layer = 'web'), 'files.0.layer', /not a module layer/],
    ['module layer outside modules', (m) => (m.files[4]!.layer = 'domain'), 'files.4.layer', /only valid inside/],
    ['unknown layer', (m) => (m.files[0]!.layer = 'service'), 'files.0.layer', /Invalid option/],
    ['provides a core capability', (m) => (m.provides as string[]).push('database'), 'provides.2', /core capability/],
    ['requires and conflicts the same', (m) => (m.conflicts as string[]).push('database'), 'conflicts.0', /both required and conflicting/],
    ['reserved name', (m) => (m.name = 'studio'), 'name', /reserved/],
    ['upper-case name', (m) => (m.name = 'Auth'), 'name', /pattern/],
    ['tables without migration', (m) => (m.migration = { required: false }), 'migration', /must declare a migration/],
    ['migration without engine', (m) => (m.migration = { required: true }), 'migration.engine', /expected "drizzle-kit"/],
    ['migration without db:verify', (m) => (m.checks = ['typecheck']), 'checks', /db:verify/],
    ['credentials as persistence', (m) => ((m.persistence as Record<string, unknown>[])[1]!.kind = 'credentials'), 'persistence.1.kind', /Invalid option/],
    ['non-MIT license', (m) => (m.license = 'PolyForm-Noncommercial-1.0.0'), 'license', /expected "MIT"/],
    ['control character in summary', (m) => (m.summary = 'a\u0007b'), 'summary', /pattern/],
    ['missing persistence', (m) => delete m.persistence, 'persistence', /expected array/],
  ];

  it.each(cases)('%s', (_name, fn, path, message) => {
    const issues = rejects(mutate(fn));
    const hit = issues.find((i) => i.path === path && message.test(i.message));
    expect(hit, `expected an issue at "${path}" matching ${message}; got ${JSON.stringify(issues)}`).toBeDefined();
  });
});
