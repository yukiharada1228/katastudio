// SBOM (CycloneDX 1.5 JSON) from a package-lock.json (ADR-048, docs/operations/dependency-policy.md): the root one,
// or that of a project excluded from the root workspaces (`!packages/starter`, own lockfile), one SBOM per lockfile.
//
// Why not `npm sbom`: npm 11.20.0 refuses this repository's tree. It stops with ESBOMPROBLEMS on the invalid
// optional peer `@typescript/native` (typescript-eslint asks for TypeScript 7.1 dev builds; the repository pins
// 7.0.2 on purpose, see README "TypeScript") and with EINVALIDPURLTYPE because the private root package.json
// has no version. This generator follows npm's CycloneDX output (lib/utils/sbom-cyclonedx.js: bom-ref
// `<name>@<version>`, purl, SHA-512 from the lockfile integrity, scope, cdx:npm properties) and needs no new
// dependency; tests/ci/sbom.test.ts checks it against `npm sbom` on a tree npm accepts. Offline.
//
//   node scripts/ci/sbom.ts --check                          validate an SBOM for every lockfile project (npm run check)
//   node scripts/ci/sbom.ts [--project <dir>] --out <file>   write the SBOM of the root or of <dir> (CI uploads it)
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { packageName, readLockfile, resolveDependency, type LockEntry, type Lockfile } from './lockfile.ts';
import { listLockfileProjects } from './workspaces.ts';

const ALGORITHMS: Record<string, string> = { sha1: 'SHA-1', sha256: 'SHA-256', sha384: 'SHA-384', sha512: 'SHA-512' };

export interface CdxComponent {
  'bom-ref': string;
  type: string;
  name: string;
  version: string;
  scope: 'required' | 'optional';
  purl: string;
  hashes?: { alg: string; content: string }[];
  licenses?: ({ license: { id: string } } | { expression: string })[];
  properties: { name: string; value: string }[];
  externalReferences: { type: string; url: string }[];
}

export interface CdxBom {
  $schema: string;
  bomFormat: 'CycloneDX';
  specVersion: '1.5';
  serialNumber: string;
  version: 1;
  metadata: { timestamp: string; lifecycles: { phase: string }[]; tools: { vendor: string; name: string; version: string }[]; component: CdxComponent };
  components: CdxComponent[];
  dependencies: { ref: string; dependsOn: string[] }[];
}

export function purl(name: string, version: string): string {
  const [scope, bare] = name.startsWith('@') ? (name.split('/') as [string, string]) : [undefined, name];
  return `pkg:npm/${scope ? `${encodeURIComponent(scope)}/` : ''}${encodeURIComponent(bare)}@${encodeURIComponent(version)}`;
}

function component(name: string, version: string, entry: LockEntry, type: string): CdxComponent {
  const c: CdxComponent = {
    'bom-ref': `${name}@${version}`,
    type,
    name,
    version,
    // npm (arborist) treats dev-only packages as devOptional, so they are 'optional' like optional ones
    scope: entry.optional || entry.devOptional || entry.dev ? 'optional' : 'required',
    purl: purl(name, version),
    properties: [],
    externalReferences: [],
  };
  const integrity = /^(sha1|sha256|sha384|sha512)-([A-Za-z0-9+/=]+)/.exec(entry.integrity ?? '');
  if (integrity?.[1] && integrity[2])
    c.hashes = [{ alg: ALGORITHMS[integrity[1]] ?? 'SHA-512', content: Buffer.from(integrity[2], 'base64').toString('hex') }];
  if (entry.license) c.licenses = /\s(?:AND|OR|WITH)\s|[()]/.test(entry.license) ? [{ expression: entry.license }] : [{ license: { id: entry.license } }];
  if (entry.dev) c.properties.push({ name: 'cdx:npm:package:development', value: 'true' });
  if (entry.inBundle) c.properties.push({ name: 'cdx:npm:package:bundled', value: 'true' });
  if (entry.resolved && !entry.link) c.externalReferences.push({ type: 'distribution', url: entry.resolved });
  return c;
}

/** The lockfile entry a path really is (a workspace link resolves to the workspace directory). */
function target(lock: Lockfile, path: string): string {
  const e = lock.packages[path];
  return e?.link && e.resolved ? e.resolved : path;
}

function ref(lock: Lockfile, path: string): string | undefined {
  const real = target(lock, path);
  const e = lock.packages[real];
  if (!e) return undefined;
  return real === '' ? `${lock.name ?? 'root'}@${lock.version ?? e.version ?? '0.0.0'}` : `${packageName(real, e)}@${e.version ?? '0.0.0'}`;
}

export function generateSbom(lock: Lockfile, opts: { npmVersion: string; timestamp?: string; serial?: string }): CdxBom {
  const rootEntry = lock.packages[''] ?? {};
  const rootName = lock.name ?? 'root';
  const rootVersion = lock.version ?? rootEntry.version ?? '0.0.0';
  const byRef = new Map<string, { path: string; component: CdxComponent }>();
  for (const [path, entry] of Object.entries(lock.packages).sort(([a], [b]) => a.localeCompare(b, 'en'))) {
    if (path === '' || entry.link) continue;
    const name = packageName(path, entry);
    const c = component(name, entry.version ?? '0.0.0', entry, 'library');
    if (!byRef.has(c['bom-ref'])) byRef.set(c['bom-ref'], { path, component: c });
  }
  const depsOf = (path: string): string[] => {
    const e = lock.packages[path] ?? {};
    const isProject = !path.includes('node_modules/');
    const names = { ...e.peerDependencies, ...e.optionalDependencies, ...(isProject ? e.devDependencies : {}), ...e.dependencies };
    return [...new Set(Object.keys(names).map((d) => resolveDependency(lock, path, d)).filter((p): p is string => !!p).map((p) => ref(lock, p)).filter((r): r is string => !!r))];
  };
  return {
    $schema: 'http://cyclonedx.org/schema/bom-1.5.schema.json',
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    serialNumber: `urn:uuid:${opts.serial ?? randomUUID()}`,
    version: 1,
    metadata: {
      timestamp: opts.timestamp ?? new Date().toISOString(),
      lifecycles: [{ phase: 'pre-build' }],
      tools: [{ vendor: 'katastudio', name: 'scripts/ci/sbom.ts', version: `npm ${opts.npmVersion}` }],
      component: component(rootName, rootVersion, rootEntry, 'application'),
    },
    components: [...byRef.values()].map((v) => v.component),
    dependencies: [
      { ref: `${rootName}@${rootVersion}`, dependsOn: depsOf('') },
      ...[...byRef.values()].map((v) => ({ ref: v.component['bom-ref'], dependsOn: depsOf(v.path) })),
    ],
  };
}

/** Structural checks: every installed package is a component, refs are unique and resolvable, registry packages carry a hash. */
export function validateSbom(bom: CdxBom, lock: Lockfile): string[] {
  const errors: string[] = [];
  const refs = new Set<string>();
  for (const c of bom.components) {
    if (refs.has(c['bom-ref'])) errors.push(`duplicate bom-ref ${c['bom-ref']}`);
    refs.add(c['bom-ref']);
    if (!c.purl.startsWith('pkg:npm/')) errors.push(`${c['bom-ref']}: bad purl`);
  }
  refs.add(bom.metadata.component['bom-ref']);
  for (const [path, e] of Object.entries(lock.packages)) {
    if (path === '' || e.link) continue;
    const r = `${packageName(path, e)}@${e.version ?? '0.0.0'}`;
    if (!refs.has(r)) errors.push(`${path}: missing component ${r}`);
    if (e.integrity && !bom.components.find((c) => c['bom-ref'] === r)?.hashes?.length) errors.push(`${r}: missing hash`);
  }
  for (const d of bom.dependencies) for (const r of [d.ref, ...d.dependsOn]) if (!refs.has(r)) errors.push(`dependency graph refers to unknown ${r}`);
  return errors;
}

if (import.meta.main) {
  const root = process.cwd();
  const arg = (flag: string) => { const i = process.argv.indexOf(flag); return i >= 0 ? process.argv[i + 1] : undefined; };
  const out = arg('--out');
  const project = arg('--project');
  const all = listLockfileProjects(root);
  const projects = out || project ? all.filter((p) => p.dir === (project ?? '.')) : all;
  if (projects.length === 0) {
    console.error(`SBOM: no lockfile project ${project ?? '.'} (known: ${all.map((p) => p.dir).join(', ')})`);
    process.exit(1);
  }
  const npmVersion = execFileSync('npm', ['--version'], { encoding: 'utf8' }).trim();
  let failed = false;
  for (const p of projects) {
    const lock = readLockfile(join(root, p.lockfile));
    const bom = generateSbom(lock, { npmVersion });
    const errors = validateSbom(bom, lock);
    if (errors.length) {
      failed = true;
      console.error(`SBOM check failed for ${p.lockfile} (${errors.length}):`);
      for (const e of errors) console.error(`  - ${e}`);
      continue;
    }
    if (out) writeFileSync(out, `${JSON.stringify(bom, null, 2)}\n`);
    console.log(`SBOM (CycloneDX 1.5) ${p.lockfile}: ${bom.components.length} components${out ? ` written to ${out}` : ' (validated, not written)'}`);
  }
  if (failed) process.exit(1);
}
