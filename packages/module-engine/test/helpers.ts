// Fixtures for the engine tests: module specs whose template hashes are real, a registry directory with those
// templates, a starter-shaped project, a seeded PRNG for the property tests, and a digest of a whole tree (path,
// type, mode, mtime, size, content) to prove that planning changed nothing.
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect } from 'vitest';
import type { InstalledState, ModuleSpec, RegistryView } from '../src/index.ts';

export const sha = (s: string | Uint8Array): string => createHash('sha256').update(s).digest('hex');
export const REGISTRY_COMMIT = '0123456789abcdef0123456789abcdef01234567';
export const BASE_REVISION = '1e87270000000000000000000000000000000001';
export const LOCK_PATH = '.studio/modules.lock.json';

export const INTEGRATION_PATHS: Record<string, string> = {
  'api-composition-root': 'apps/api/src/composition.ts',
  'api-router': 'apps/api/src/router.ts',
  'api-bindings': 'apps/api/src/bindings.ts',
  'database-schema-index': 'apps/api/src/db-schema.ts',
  'wrangler-config': 'wrangler.jsonc',
};

export const templateContent = (module: string, version: string, source: string): string => `// ${module}@${version} ${source}\n`;

export interface SpecInput {
  name: string;
  version?: string;
  coreCompatibility?: string;
  requires?: string[];
  provides?: string[];
  conflicts?: string[];
  npm?: Record<string, string>;
  pypi?: Record<string, string>;
  /** target paths; the source is derived from the target. */
  files?: string[];
  points?: string[];
  migration?: boolean;
  secrets?: { name: string; required: boolean }[];
  external?: { id: string; required: boolean }[];
}

export function spec(i: SpecInput): ModuleSpec {
  const version = i.version ?? '1.0.0';
  const files = (i.files ?? [`packages/modules/${i.name}/index.ts`]).map((target) => {
    const source = `templates/${target.split('/').slice(-2).join('-')}`.normalize('NFC');
    return { source, target, sha256: sha(templateContent(i.name, version, source)) };
  });
  const integrationPoints = (i.points ?? []).map((point) => {
    const source = `integration/${point}.fragment`;
    return { point, path: INTEGRATION_PATHS[point]!, source, sha256: sha(templateContent(i.name, version, source)) };
  });
  const body = {
    name: i.name,
    version,
    coreCompatibility: i.coreCompatibility ?? '>=0.1.0 <0.2.0',
    requires: i.requires ?? ['core'],
    provides: i.provides ?? [i.name],
    conflicts: i.conflicts ?? [],
    dependencies: { npm: i.npm ?? {}, pypi: i.pypi ?? {} },
    files,
    integrationPoints,
    migration: i.migration ? { required: true, engine: 'drizzle-kit' } : { required: false },
    requiredSecrets: i.secrets ?? [],
    externalCapabilities: i.external ?? [],
  };
  return { ...body, manifestSha256: sha(JSON.stringify(body)) };
}

export const registryOf = (modules: ModuleSpec[]): RegistryView => ({ registryCommit: REGISTRY_COMMIT, modules });

export function tempDir(prefix: string): string {
  return realpathSync(mkdtempSync(join(tmpdir(), `kata-engine-${prefix}-`)));
}

export function writeFile(root: string, rel: string, content: string | Uint8Array): void {
  const p = join(root, ...rel.split('/'));
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, content);
}

/** Writes every template and integration payload of `modules` under `<root>/<name>/<version>/`. */
export function writeRegistry(root: string, modules: ModuleSpec[]): string {
  for (const m of modules)
    for (const s of [...m.files.map((f) => f.source), ...m.integrationPoints.map((p) => p.source)]) writeFile(root, `${m.name}/${m.version}/${s}`, templateContent(m.name, m.version, s));
  return root;
}

/** A starter-shaped project: package.json declaring the CLI, the integration point files and a local database file. */
export function makeProject(root: string, deps: Record<string, string> = {}): string {
  writeFile(root, 'package.json', `${JSON.stringify({ name: 'my-app', private: true, dependencies: deps, devDependencies: { '@katastudio/cli': '0.0.0' } }, null, 2)}\n`);
  for (const p of Object.values(INTEGRATION_PATHS)) writeFile(root, p, `// ${p} of the core template\n`);
  writeFile(root, '.wrangler/state/v3/d1/miniflare-D1DatabaseObject/db.sqlite', 'SQLite format 3\u0000fixture');
  writeFile(root, LOCK_PATH, '{"schemaVersion":1,"coreVersion":"0.1.0","modules":[]}\n');
  return root;
}

export const noModules = (coreVersion: string | null = '0.1.0'): InstalledState => ({ coreVersion, modules: [] });

export function installedOf(specs: ModuleSpec[], coreVersion = '0.1.0'): InstalledState {
  return {
    coreVersion,
    modules: specs.map((s, i) => ({ name: s.name, version: s.version, manifestSha256: s.manifestSha256, installSeq: i, files: s.files.map((f) => ({ path: f.target })) })),
  };
}

/** mulberry32: a small seeded PRNG, so that a failing property case can be replayed from its seed. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** SHA-256 over every entry of a tree: relative path, type, mode, mtime (ns), size and content or link target. */
export function treeDigest(root: string): string {
  const h = createHash('sha256');
  const walk = (rel: string) => {
    const abs = rel ? join(root, rel) : root;
    for (const name of readdirSync(abs).sort()) {
      const r = rel ? `${rel}/${name}` : name;
      const st = lstatSync(join(root, r), { bigint: true });
      h.update(`${r}\0${st.mode}\0${st.mtimeNs}\0${st.ctimeNs}\0${st.size}\0`);
      if (st.isSymbolicLink()) h.update(readlinkSync(join(root, r)));
      else if (st.isDirectory()) walk(r);
      else h.update(readFileSync(join(root, r)));
    }
  };
  walk('');
  return h.digest('hex');
}

const GOLDEN_DIR = new URL('../../../tests/fixtures/module-plans/', import.meta.url);

/** Golden plans live in tests/fixtures/module-plans/. KATA_UPDATE_GOLDEN=1 rewrites them after an intended change. */
export function expectGoldenPlan(name: string, plan: unknown): void {
  const file = new URL(name, GOLDEN_DIR);
  const actual = `${JSON.stringify(plan, null, 2)}\n`;
  if (process.env.KATA_UPDATE_GOLDEN === '1' || !existsSync(file)) {
    if (process.env.CI) throw new Error(`golden ${name} is missing; run the tests locally with KATA_UPDATE_GOLDEN=1`);
    mkdirSync(GOLDEN_DIR, { recursive: true });
    writeFileSync(file, actual);
  }
  expect(actual).toBe(readFileSync(file, 'utf8'));
}
