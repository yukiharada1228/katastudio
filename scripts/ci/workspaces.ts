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

/** Only the `<dir>/*` form is supported; anything else is rejected so that a new pattern is not silently ignored. */
export function listWorkspaces(root: string): Workspace[] {
  const patterns = readManifest(join(root, 'package.json')).workspaces ?? [];
  const out: Workspace[] = [];
  for (const pattern of patterns) {
    const m = /^([A-Za-z0-9_.-]+)\/\*$/.exec(pattern);
    if (!m?.[1]) throw new Error(`unsupported workspace pattern: ${pattern}`);
    const base = join(root, m[1]);
    if (!existsSync(base)) continue;
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const manifestPath = join(base, entry.name, 'package.json');
      if (existsSync(manifestPath)) out.push({ dir: `${m[1]}/${entry.name}`, manifest: readManifest(manifestPath) });
    }
  }
  return out.sort((a, b) => a.dir.localeCompare(b.dir));
}

export const at02Probe: number = 'not a number';
