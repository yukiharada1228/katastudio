// Enumerates npm workspaces declared in the root package.json (apps/*, packages/*).
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Workspace {
  dir: string; // repository-relative, POSIX separators
  manifest: PackageManifest;
}

export interface PackageManifest {
  name?: string;
  license?: string;
  scripts?: Record<string, string>;
  bin?: string | Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  bundleDependencies?: string[] | boolean;
  workspaces?: string[];
  kata?: { skipScripts?: Record<string, string> };
}

export function readManifest(path: string): PackageManifest {
  return JSON.parse(readFileSync(path, 'utf8')) as PackageManifest;
}

/**
 * Only two forms are supported; anything else is rejected so that a new pattern is not silently ignored:
 * `<dir>/*` (every `<dir>/<name>` with a package.json) and `!<dir>/<name>` (npm's negation: that directory is not a
 * workspace, e.g. packages/starter, the generated-app template with its own lockfile). As in npm, a negation only
 * removes what an earlier pattern matched, so it must come after the `<dir>/*` it narrows.
 */
export function parseWorkspacePatterns(patterns: string[]): { bases: string[]; excluded: Set<string> } {
  const bases: string[] = [];
  const excluded = new Set<string>();
  for (const pattern of patterns) {
    const include = /^([A-Za-z0-9_.-]+)\/\*$/.exec(pattern);
    if (include?.[1]) {
      bases.push(include[1]);
      continue;
    }
    const exclude = /^!(([A-Za-z0-9_.-]+)\/[A-Za-z0-9_.-]+)$/.exec(pattern);
    if (exclude?.[1] && exclude[2] && bases.includes(exclude[2])) {
      excluded.add(exclude[1]);
      continue;
    }
    throw new Error(`unsupported workspace pattern: ${pattern}`);
  }
  return { bases, excluded };
}

export function listWorkspaces(root: string): Workspace[] {
  const { bases, excluded } = parseWorkspacePatterns(readManifest(join(root, 'package.json')).workspaces ?? []);
  const out: Workspace[] = [];
  for (const dir of bases) {
    const base = join(root, dir);
    if (!existsSync(base)) continue;
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      if (!entry.isDirectory() || excluded.has(`${dir}/${entry.name}`)) continue;
      const manifestPath = join(base, entry.name, 'package.json');
      if (existsSync(manifestPath)) out.push({ dir: `${dir}/${entry.name}`, manifest: readManifest(manifestPath) });
    }
  }
  return out.sort((a, b) => a.dir.localeCompare(b.dir));
}

export interface SeparateProject extends Workspace {
  /** Repository-relative path of the project's own package-lock.json, if it has one. */
  lockfile?: string;
}

/**
 * Directories negated out of the root workspaces (`!packages/starter`) that are npm projects of their own (own
 * package.json, own lockfile). The root does not build them, but the supply-chain and license checks (ADR-048,
 * LICENSING.md) must still cover their manifest and lockfile, so those checks list them here.
 * A separate project that declares workspaces of its own is rejected: its members would go unchecked.
 */
export function listSeparateProjects(root: string): SeparateProject[] {
  const { excluded } = parseWorkspacePatterns(readManifest(join(root, 'package.json')).workspaces ?? []);
  const out: SeparateProject[] = [];
  for (const dir of [...excluded].sort()) {
    const manifestPath = join(root, dir, 'package.json');
    if (!existsSync(manifestPath)) continue;
    const manifest = readManifest(manifestPath);
    if (manifest.workspaces?.length)
      throw new Error(`${dir}/package.json: a project excluded from the root workspaces must not declare workspaces of its own`);
    const lockfile = `${dir}/package-lock.json`;
    out.push({ dir, manifest, ...(existsSync(join(root, lockfile)) ? { lockfile } : {}) });
  }
  return out;
}

/** The root project and every separate project that has a lockfile (paths repository-relative). */
export function listLockfileProjects(root: string): { dir: string; lockfile: string }[] {
  const out = existsSync(join(root, 'package-lock.json')) ? [{ dir: '.', lockfile: 'package-lock.json' }] : [];
  for (const p of listSeparateProjects(root)) if (p.lockfile) out.push({ dir: p.dir, lockfile: p.lockfile });
  return out;
}
