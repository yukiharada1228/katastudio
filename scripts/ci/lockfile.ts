// Shared helpers for the supply-chain checks (ADR-048, docs/operations/dependency-policy.md):
// reading package-lock.json (lockfileVersion 3), naming its entries, resolving dependencies the way npm does,
// and loading scripts/ci/dependency-policy.json.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const OFFICIAL_REGISTRY = 'https://registry.npmjs.org/';
export const POLICY_FILE = 'scripts/ci/dependency-policy.json';

export interface LockEntry {
  name?: string; // present for workspace packages and npm aliases (the real package name)
  version?: string;
  resolved?: string;
  integrity?: string;
  link?: boolean;
  dev?: boolean;
  optional?: boolean;
  devOptional?: boolean;
  peer?: boolean;
  inBundle?: boolean;
  hasInstallScript?: boolean;
  license?: string;
  bin?: string | Record<string, string>; // workspace entries copy it from their package.json
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
}

export interface Lockfile {
  name?: string;
  version?: string;
  lockfileVersion: number;
  packages: Record<string, LockEntry>;
}

export function readLockfile(path: string): Lockfile {
  const lock = JSON.parse(readFileSync(path, 'utf8')) as Partial<Lockfile>;
  if (lock.lockfileVersion !== 3 || typeof lock.packages !== 'object' || lock.packages === null)
    throw new Error(`${path}: expected lockfileVersion 3 with a "packages" map (got ${String(lock.lockfileVersion)})`);
  return lock as Lockfile;
}

/** The folder name an entry is installed under: "node_modules/a/node_modules/@s/b" -> "@s/b". Workspace dirs -> "". */
export function installedName(path: string): string {
  const i = path.lastIndexOf('node_modules/');
  return i < 0 ? '' : path.slice(i + 'node_modules/'.length);
}

/** The real package name of an entry (the aliased package for `npm:` aliases). */
export function packageName(path: string, entry: LockEntry): string {
  return entry.name ?? installedName(path);
}

/** Both names an entry is known by (folder name and real name), without duplicates. */
export function entryNames(path: string, entry: LockEntry): string[] {
  return [...new Set([installedName(path), packageName(path, entry)].filter(Boolean))];
}

/** Resolves `dep` required from the entry at `from` with npm's node_modules lookup (nearest ancestor first). */
export function resolveDependency(lock: Lockfile, from: string, dep: string): string | undefined {
  let base = from;
  for (;;) {
    const candidate = `${base ? `${base}/` : ''}node_modules/${dep}`;
    if (lock.packages[candidate]) return candidate;
    if (!base) return undefined;
    const i = base.lastIndexOf('/node_modules/');
    // "node_modules/a" and workspace directories (e.g. packages/skills) fall back to the root node_modules
    base = i >= 0 ? base.slice(0, i) : '';
  }
}

export interface InstallScriptRule { run: boolean; reason: string }
export interface AuditException { id: string; reason: string; expires: string }
export interface ForbiddenPackageException { package: string; paths: string[]; approval: string; reason: string }
export interface ForbiddenSourceException { file: string; rule: string; approval: string; reason: string }

export interface DependencyPolicy {
  installScripts: Record<string, InstallScriptRule>;
  audit: { failOn: string[]; warnOn: string[]; exceptions: AuditException[] };
  forbiddenPackageExceptions: ForbiddenPackageException[];
  forbiddenSourceExceptions: ForbiddenSourceException[];
}

export function loadPolicy(root: string): DependencyPolicy {
  const path = join(root, POLICY_FILE);
  if (!existsSync(path)) throw new Error(`${POLICY_FILE} is missing`);
  const raw = JSON.parse(readFileSync(path, 'utf8')) as DependencyPolicy & { $comment?: string };
  const errors: string[] = [];
  for (const [name, rule] of Object.entries(raw.installScripts ?? {}))
    if (typeof rule.run !== 'boolean' || !rule.reason?.trim()) errors.push(`installScripts.${name}: needs "run" (boolean) and a "reason"`);
  for (const e of raw.audit?.exceptions ?? [])
    if (!/^GHSA-[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/.test(e.id) || !e.reason?.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(e.expires))
      errors.push(`audit.exceptions: ${JSON.stringify(e)} needs a GHSA id, a reason and an expires date (YYYY-MM-DD)`);
  for (const e of raw.forbiddenPackageExceptions ?? [])
    if (!e.package || !Array.isArray(e.paths) || e.paths.length === 0 || !e.approval?.trim() || !e.reason?.trim())
      errors.push(`forbiddenPackageExceptions: ${JSON.stringify(e)} needs package, paths, approval and reason`);
  for (const e of raw.forbiddenSourceExceptions ?? [])
    if (!e.file || !e.rule || !e.approval?.trim() || !e.reason?.trim())
      errors.push(`forbiddenSourceExceptions: ${JSON.stringify(e)} needs file, rule, approval and reason`);
  if (!Array.isArray(raw.audit?.failOn) || !Array.isArray(raw.audit?.warnOn)) errors.push('audit.failOn / audit.warnOn must be arrays');
  if (errors.length) throw new Error(`${POLICY_FILE}: ${errors.join('; ')}`);
  return {
    installScripts: raw.installScripts ?? {},
    audit: raw.audit,
    forbiddenPackageExceptions: raw.forbiddenPackageExceptions ?? [],
    forbiddenSourceExceptions: raw.forbiddenSourceExceptions ?? [],
  };
}
