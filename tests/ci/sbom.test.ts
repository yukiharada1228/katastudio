import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readLockfile, type Lockfile } from '../../scripts/ci/lockfile.ts';
import { generateSbom, purl, validateSbom, type CdxBom } from '../../scripts/ci/sbom.ts';
import { isolatedNpmEnv } from '../helpers/npm-env.ts';
import { tmpRepo } from '../helpers/tmp-repo.ts';

const integrity = (s: string) => `sha512-${createHash('sha512').update(s).digest('base64')}`;
const reg = (name: string, version: string, extra: object = {}) => ({
  version, resolved: `https://registry.npmjs.org/${name}/-/${name.split('/').pop()}-${version}.tgz`, integrity: integrity(`${name}@${version}`), license: 'MIT', ...extra,
});

// A tree npm accepts: nested versions, a scoped package, an npm alias, a dev and an optional dependency.
const manifest = { name: 'p', version: '1.0.0', dependencies: { a: '1.0.0', '@s/b': '2.0.0', c: 'npm:d@3.0.0' }, devDependencies: { t: '1.0.0' }, optionalDependencies: { o: '1.0.0' } };
const lock: Lockfile = {
  name: 'p', version: '1.0.0', lockfileVersion: 3,
  packages: {
    '': { name: 'p', version: '1.0.0', dependencies: manifest.dependencies, devDependencies: manifest.devDependencies, optionalDependencies: manifest.optionalDependencies },
    'node_modules/a': reg('a', '1.0.0', { dependencies: { e: '^1.0.0' } }),
    'node_modules/@s/b': reg('@s/b', '2.0.0', { dependencies: { e: '^2.0.0' }, license: '(MIT OR Apache-2.0)' }),
    'node_modules/@s/b/node_modules/e': reg('e', '2.0.0'),
    'node_modules/c': { ...reg('d', '3.0.0'), name: 'd' },
    'node_modules/e': reg('e', '1.0.0'),
    'node_modules/t': reg('t', '1.0.0', { dev: true }),
    'node_modules/o': reg('o', '1.0.0', { optional: true }),
  },
};
const fixed = { npmVersion: 'test', timestamp: '2026-12-10T00:00:00.000Z', serial: '00000000-0000-4000-8000-000000000000' };

describe('SBOM (CycloneDX 1.5)', () => {
  it('builds purls like npm-package-arg (scoped names are percent-encoded)', () => {
    expect(purl('@s/b', '2.0.0')).toBe('pkg:npm/%40s/b@2.0.0');
    expect(purl('a', '1.0.0-rc.1')).toBe('pkg:npm/a@1.0.0-rc.1');
  });

  it('lists every installed package with hashes, scope, licenses and the dependency graph', () => {
    const bom = generateSbom(lock, fixed);
    expect(validateSbom(bom, lock)).toEqual([]);
    expect(bom.components.map((c) => c['bom-ref'])).toEqual(['@s/b@2.0.0', 'e@2.0.0', 'a@1.0.0', 'd@3.0.0', 'e@1.0.0', 'o@1.0.0', 't@1.0.0']);
    const byRef = new Map(bom.components.map((c) => [c['bom-ref'], c]));
    expect(byRef.get('o@1.0.0')?.scope).toBe('optional');
    expect(byRef.get('a@1.0.0')?.scope).toBe('required');
    expect(byRef.get('t@1.0.0')?.properties).toEqual([{ name: 'cdx:npm:package:development', value: 'true' }]);
    expect(byRef.get('@s/b@2.0.0')?.licenses).toEqual([{ expression: '(MIT OR Apache-2.0)' }]);
    expect(byRef.get('a@1.0.0')?.hashes?.[0]).toEqual({ alg: 'SHA-512', content: createHash('sha512').update('a@1.0.0').digest('hex') });
    const deps = new Map(bom.dependencies.map((d) => [d.ref, d.dependsOn]));
    expect(deps.get('p@1.0.0')?.sort()).toEqual(['@s/b@2.0.0', 'a@1.0.0', 'd@3.0.0', 'o@1.0.0', 't@1.0.0']);
    expect(deps.get('@s/b@2.0.0')).toEqual(['e@2.0.0']);
    expect(deps.get('a@1.0.0')).toEqual(['e@1.0.0']);
  });

  it('agrees with `npm sbom` on components, purls, hashes, scope and dependencies', () => {
    const root = tmpRepo({ 'package.json': manifest, 'package-lock.json': lock });
    const r = spawnSync('npm', ['sbom', '--sbom-format', 'cyclonedx', '--package-lock-only'], { cwd: root, env: isolatedNpmEnv(), encoding: 'utf8' });
    expect(r.status, r.stderr).toBe(0);
    const npmBom = JSON.parse(r.stdout) as CdxBom;
    const ours = generateSbom(lock, fixed);
    const view = (b: CdxBom) => b.components.map((c) => ({ ref: c['bom-ref'], purl: c.purl, scope: c.scope, hashes: c.hashes })).sort((x, y) => x.ref.localeCompare(y.ref));
    expect(view(ours)).toEqual(view(npmBom));
    const graph = (b: CdxBom) => Object.fromEntries(b.dependencies.map((d) => [d.ref, [...d.dependsOn].sort()]));
    expect(graph(ours)).toEqual(graph(npmBom));
    expect(ours.metadata.component.purl).toBe(npmBom.metadata.component.purl);
  }, 60_000);

  // Normal (test plan): an SBOM can be generated from the current lockfile.
  it('is generated and valid for the repository lockfile', () => {
    const repoLock = readLockfile(join(process.cwd(), 'package-lock.json'));
    const bom = generateSbom(repoLock, fixed);
    expect(validateSbom(bom, repoLock)).toEqual([]);
    expect(bom.components.length).toBeGreaterThan(100);
    expect(bom.components.find((c) => c.name === 'vitest')?.purl).toMatch(/^pkg:npm\/vitest@/);
    // the npm alias `@typescript/native` -> typescript@7 appears under its real name
    expect(bom.components.some((c) => c['bom-ref'].startsWith('typescript@7.'))).toBe(true);
  });

  // E09-02 review: packages/starter has its own lockfile, outside the root one; it gets its own SBOM.
  it('is generated and valid for the packages/starter lockfile', () => {
    const starterLock = readLockfile(join(process.cwd(), 'packages/starter/package-lock.json'));
    const bom = generateSbom(starterLock, fixed);
    expect(validateSbom(bom, starterLock)).toEqual([]);
    expect(bom.metadata.component.name).toBe('kata-starter');
    expect(bom.components.find((c) => c.name === 'hono')?.purl).toMatch(/^pkg:npm\/hono@/);
  });
});
