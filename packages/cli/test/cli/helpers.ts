// Test helpers for the kata command frame: an in-process runner, a fixture registry built with real SHA-256 digests,
// fixture projects, and a digest of a whole directory tree (to prove that a command changed nothing).
import { createHash } from 'node:crypto';
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, readlinkSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import type { ModuleLock } from '../../src/contracts/lock.ts';
import type { ModuleManifest } from '../../src/contracts/manifest.ts';
import { run } from '../../src/main.ts';
import type { BundledRegistryRef } from '../../src/registry/verify.ts';
import { clone, fixture } from '../helpers.ts';

export const sha = (s: string | Uint8Array) => createHash('sha256').update(s).digest('hex');
export const FIXTURE_REGISTRY_COMMIT = '0123456789abcdef0123456789abcdef01234567';
export const GOLDEN_OPERATION_ID = 'golden-operation-0001';

export function tempDir(prefix: string): string {
  // realpath: on macOS the temp directory is behind the /var -> /private/var symlink.
  return realpathSync(mkdtempSync(join(tmpdir(), `kata-${prefix}-`)));
}

export function writeFile(root: string, rel: string, content: string | Uint8Array): void {
  const p = join(root, ...rel.split('/'));
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, content);
}

export interface CliResult {
  code: number;
  stdout: string;
  stderr: string;
}

export interface KataOptions {
  cwd: string;
  registry?: BundledRegistryRef;
  operationId?: string;
  env?: Record<string, string | undefined>;
  stdinIsTTY?: boolean;
  /** true: a random operation ID, as the bin uses. */
  randomOperationId?: boolean;
}

export async function kata(argv: string[], opts: KataOptions): Promise<CliResult> {
  let stdout = '', stderr = '';
  const code = await run(argv, {
    cwd: opts.cwd,
    stdout: (t) => (stdout += t),
    stderr: (t) => (stderr += t),
    ...(opts.registry ? { registry: opts.registry } : {}),
    ...(opts.randomOperationId === true ? {} : { operationId: opts.operationId ?? GOLDEN_OPERATION_ID }),
    ...(opts.env ? { env: opts.env } : {}),
    ...(opts.stdinIsTTY !== undefined ? { stdinIsTTY: opts.stdinIsTTY } : {}),
  });
  return { code, stdout, stderr };
}

/** Template contents by module; the manifests' sha256 fields are recomputed from these. */
function storageManifest(): ModuleManifest {
  return {
    schemaVersion: 1,
    name: 'storage',
    version: '1.0.0',
    license: 'MIT',
    summary: 'R2 storage port and adapter, file metadata and upload/download contract',
    coreCompatibility: '>=0.1.0 <0.2.0',
    requires: ['core', 'database'],
    provides: ['file-storage'],
    conflicts: [],
    dependencies: { npm: {}, pypi: {} },
    files: [
      { source: 'templates/application/storage-port.ts', target: 'packages/modules/storage/application/storage-port.ts', sha256: '0'.repeat(64), module: 'storage', layer: 'application' },
      { source: 'templates/adapters/r2.ts', target: 'packages/modules/storage/adapters/r2.ts', sha256: '0'.repeat(64), module: 'storage', layer: 'adapter' },
    ],
    integrationPoints: [{ point: 'api-bindings', source: 'integration/bindings.ts.fragment', sha256: '0'.repeat(64) }],
    migration: { required: false },
    skills: [],
    requiredSecrets: [],
    externalCapabilities: [],
    checks: ['typecheck', 'test'],
    persistence: [{ kind: 'local-r2', summary: 'objects in the local R2 equivalent and their metadata' }],
  };
}

export function fixtureManifests(): ModuleManifest[] {
  return [clone(fixture<ModuleManifest>('manifest/auth.valid.json')), storageManifest(), clone(fixture<ModuleManifest>('manifest/python.valid.json'))];
}

/**
 * Writes a registry (index.json, manifests, templates, integration payloads) and returns its reference with the
 * index digest pinned, exactly as src/registry/pinned.ts pins the bundled one.
 */
export function buildRegistry(root: string, manifests: ModuleManifest[] = fixtureManifests()): BundledRegistryRef & { manifestSha256: Record<string, string> } {
  const modules = [];
  const manifestSha256: Record<string, string> = {};
  for (const m of manifests) {
    const dir = `${m.name}/${m.version}`;
    for (const f of m.files) {
      const content = `// ${m.name} ${f.source}\n`;
      writeFile(root, `${dir}/${f.source}`, content);
      f.sha256 = sha(content);
    }
    for (const p of m.integrationPoints) {
      const content = `// ${m.name} ${p.point}\n`;
      writeFile(root, `${dir}/${p.source}`, content);
      p.sha256 = sha(content);
    }
    const bytes = `${JSON.stringify(m, null, 2)}\n`;
    writeFile(root, `${dir}/manifest.json`, bytes);
    manifestSha256[m.name] = sha(bytes);
    modules.push({ name: m.name, version: m.version, manifestPath: `${dir}/manifest.json`, manifestSha256: sha(bytes) });
  }
  const index = `${JSON.stringify({ schemaVersion: 1, registryCommit: FIXTURE_REGISTRY_COMMIT, modules }, null, 2)}\n`;
  writeFile(root, 'index.json', index);
  return { root, indexSha256: sha(index), manifestSha256 };
}

/** A project shaped like the starter for kata's purposes: package.json declaring the kata CLI. */
export function makeProject(root: string): string {
  writeFile(
    root,
    'package.json',
    `${JSON.stringify({ name: 'my-app', private: true, type: 'module', devDependencies: { '@katastudio/cli': '0.0.0' } }, null, 2)}\n`,
  );
  writeFile(root, 'apps/api/src/composition.ts', '// composition root\n');
  return root;
}

/** Installs fixture "auth" into a project as kata add would have: files and a lock recording their hashes. */
export function installAuth(project: string, manifestSha256: string): ModuleLock {
  const files = {
    'packages/modules/auth/domain/user.ts': '// auth domain user\n',
    'packages/modules/auth/index.ts': '// auth public index\n',
    'apps/api/src/composition.ts': '// composition root\n// auth adapters\n',
  };
  for (const [p, c] of Object.entries(files)) writeFile(project, p, c);
  const lock: ModuleLock = {
    schemaVersion: 1,
    coreVersion: '0.1.0',
    modules: [
      {
        name: 'auth',
        version: '1.0.0',
        manifestSha256,
        registry: { kind: 'bundled', cliVersion: '0.0.0', registryCommit: FIXTURE_REGISTRY_COMMIT },
        generator: { engine: 'kata-engine@0.0.0' },
        installSeq: 0,
        installedAt: '2026-12-10T03:04:05.678Z',
        installRevision: null,
        installedOnDirtyTree: false,
        planDigest: sha('plan'),
        inputs: { provider: 'google' },
        files: Object.entries(files).map(([path, c]) => ({ path, ownership: path.startsWith('apps/') ? 'shared' : 'module', sha256: sha(c) })),
        integrationEdits: [],
        dependencies: { npm: { 'better-auth': '1.7.29' }, pypi: {} },
        resolvedRequires: [
          { capability: 'core', providedBy: 'core' },
          { capability: 'database', providedBy: 'core' },
        ],
        migrations: [],
      },
    ],
  };
  writeFile(project, '.studio/modules.lock.json', `${JSON.stringify(lock, null, 2)}\n`);
  return lock;
}

/**
 * SHA-256 over every entry of a tree: relative path, type, mode, mtime, size and content (or link target). The
 * operation log (`.studio/logs/`, E37-06) is the one place every command writes to, so it is left out by default.
 */
export function treeDigest(root: string, options: { includeOperationLog?: boolean } = {}): string {
  const h = createHash('sha256');
  const walk = (rel: string) => {
    const abs = rel ? join(root, rel) : root;
    for (const name of readdirSync(abs).sort()) {
      const r = rel ? `${rel}/${name}` : name;
      const st = lstatSync(join(root, r));
      if (options.includeOperationLog !== true && r === '.studio/logs') continue;
      // Creating `.studio/logs/` changes `.studio/` (and creates it when missing): compare its contents only.
      if (options.includeOperationLog !== true && r === '.studio' && st.isDirectory()) {
        if (readdirSync(join(root, r)).some((n) => n !== 'logs')) walk(r);
        continue;
      }
      h.update(`${r}\0${st.mode}\0${st.mtimeMs}\0${st.size}\0`);
      if (st.isSymbolicLink()) h.update(readlinkSync(join(root, r)));
      else if (st.isDirectory()) walk(r);
      else h.update(readFileSync(join(root, r)));
    }
  };
  walk('');
  return h.digest('hex');
}
