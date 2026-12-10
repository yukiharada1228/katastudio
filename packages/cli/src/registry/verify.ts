// Self-verification of the bundled registry (ADR-023 (1), option A). Every kata command runs it before doing
// anything else: the index must have the SHA-256 pinned in the CLI's source, every manifest the SHA-256 the index
// lists, every template and integration payload the SHA-256 its manifest lists, and the registry directory must
// contain nothing else. An entry the index does not list (an unrecognized module, a stray file, a symlink) fails
// the check, so a module cannot be slipped in next to the official ones. There is no URL, remote manifest or hook.
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Diagnostic } from '../contracts/output.ts';
import { ModuleManifestSchema, type ModuleManifest } from '../contracts/manifest.ts';
import { RegistryIndexSchema, type RegistryIndex } from '../contracts/registry.ts';
import { validate } from '../contracts/issues.ts';
import { locate, lstatOrNull, readLocated, sha256, sha256File } from '../cli/fs-safe.ts';

export const REGISTRY_INDEX_FILE = 'index.json';
const MAX_INDEX_BYTES = 1024 * 1024;
const MAX_MANIFEST_BYTES = 1024 * 1024;
/** More problems than this are summarized in one diagnostic; the first ones are enough to locate the tampering. */
const MAX_PROBLEMS = 50;

export interface BundledRegistryRef {
  /** Absolute path of the registry directory. */
  root: string;
  /** SHA-256 of `index.json` pinned in the CLI's source (src/registry/pinned.ts). */
  indexSha256: string;
}

export interface VerifiedModule {
  name: string;
  version: string;
  manifestSha256: string;
  manifest: ModuleManifest;
}

export interface VerifiedRegistry {
  registryCommit: string;
  modules: VerifiedModule[];
}

export type RegistryVerification = { ok: true; registry: VerifiedRegistry } | { ok: false; diagnostics: Diagnostic[] };

const RULE_ID = 'kata/registry-integrity';

export function verifyBundledRegistry(ref: BundledRegistryRef): RegistryVerification {
  const problems: string[] = [];
  const fail = (): RegistryVerification => {
    const shown = problems.slice(0, MAX_PROBLEMS);
    if (problems.length > MAX_PROBLEMS) shown.push(`${problems.length - MAX_PROBLEMS} more problems not shown`);
    return {
      ok: false,
      diagnostics: shown.map((p) => ({ ruleId: RULE_ID, severity: 'error', message: `bundled registry self-check failed: ${p}` })),
    };
  };

  const rootStat = lstatOrNull(ref.root);
  if (rootStat === null || rootStat.isSymbolicLink() || !rootStat.isDirectory()) {
    problems.push('the registry directory is missing or not a directory');
    return fail();
  }

  // 1. The index, by the digest pinned in the CLI.
  const indexEntry = locate(ref.root, REGISTRY_INDEX_FILE);
  if (indexEntry.kind !== 'file') {
    problems.push(`${REGISTRY_INDEX_FILE} is ${indexEntry.kind}`);
    return fail();
  }
  const indexBytes = readLocated(indexEntry, MAX_INDEX_BYTES);
  if (indexBytes === 'too-large') {
    problems.push(`${REGISTRY_INDEX_FILE} is larger than ${MAX_INDEX_BYTES} bytes`);
    return fail();
  }
  if (sha256(indexBytes) !== ref.indexSha256) {
    problems.push(`${REGISTRY_INDEX_FILE} does not have the SHA-256 pinned in this kata CLI`);
    return fail();
  }
  let index: RegistryIndex;
  try {
    const parsed = validate(RegistryIndexSchema, JSON.parse(indexBytes.toString('utf8')));
    if (!parsed.ok) {
      for (const i of parsed.issues) problems.push(`${REGISTRY_INDEX_FILE} ${i.path || '(root)'}: ${i.message}`);
      return fail();
    }
    index = parsed.value;
  } catch {
    problems.push(`${REGISTRY_INDEX_FILE} is not valid JSON`);
    return fail();
  }

  // 2. Manifests and their files; collect the exact set of paths the registry may contain.
  const expected = new Set<string>([REGISTRY_INDEX_FILE]);
  const modules: VerifiedModule[] = [];
  for (const entry of index.modules) {
    const dir = `${entry.name}/${entry.version}`;
    expected.add(entry.name).add(dir).add(entry.manifestPath);
    const located = locate(ref.root, entry.manifestPath);
    if (located.kind !== 'file') {
      problems.push(`${entry.manifestPath} is ${located.kind}`);
      continue;
    }
    const bytes = readLocated(located, MAX_MANIFEST_BYTES);
    if (bytes === 'too-large') {
      problems.push(`${entry.manifestPath} is larger than ${MAX_MANIFEST_BYTES} bytes`);
      continue;
    }
    if (sha256(bytes) !== entry.manifestSha256) {
      problems.push(`${entry.manifestPath} does not match the SHA-256 in ${REGISTRY_INDEX_FILE}`);
      continue;
    }
    let manifest: ModuleManifest;
    try {
      const parsed = validate(ModuleManifestSchema, JSON.parse(bytes.toString('utf8')));
      if (!parsed.ok) {
        for (const i of parsed.issues) problems.push(`${entry.manifestPath} ${i.path || '(root)'}: ${i.message}`);
        continue;
      }
      manifest = parsed.value;
    } catch {
      problems.push(`${entry.manifestPath} is not valid JSON`);
      continue;
    }
    if (manifest.name !== entry.name || manifest.version !== entry.version) {
      problems.push(`${entry.manifestPath} declares a different name or version than ${REGISTRY_INDEX_FILE}`);
      continue;
    }
    const sources = [...manifest.files.map((f) => ({ source: f.source, sha: f.sha256 })), ...manifest.integrationPoints.map((p) => ({ source: p.source, sha: p.sha256 }))];
    for (const { source, sha } of sources) {
      const rel = `${dir}/${source}`;
      const segments = rel.split('/');
      for (let i = 1; i <= segments.length; i++) expected.add(segments.slice(0, i).join('/'));
      const file = locate(ref.root, rel);
      if (file.kind !== 'file') problems.push(`${rel} is ${file.kind}`);
      else if (sha256File(file.absolute) !== sha) problems.push(`${rel} does not match the SHA-256 in its manifest`);
    }
    modules.push({ name: entry.name, version: entry.version, manifestSha256: entry.manifestSha256, manifest });
  }

  // 3. Nothing else: an unlisted module, version, file or any symlink is refused.
  const walk = (rel: string): void => {
    const abs = rel === '' ? ref.root : join(ref.root, rel);
    for (const d of readdirSync(abs, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const child = rel === '' ? d.name : `${rel}/${d.name}`;
      if (!expected.has(child)) {
        problems.push(`${child} is not listed in ${REGISTRY_INDEX_FILE} or a manifest (unrecognized module or file)`);
        continue;
      }
      if (d.isSymbolicLink()) problems.push(`${child} is a symlink`);
      else if (d.isDirectory()) walk(child);
    }
  };
  walk('');

  if (problems.length > 0) return fail();
  return { ok: true, registry: { registryCommit: index.registryCommit, modules } };
}
