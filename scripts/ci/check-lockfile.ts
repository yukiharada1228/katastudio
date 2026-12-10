// Lockfile integrity check (ADR-048, docs/operations/dependency-policy.md).
//
// Offline (runs in `npm run check`), for every tracked package-lock.json / npm-shrinkwrap.json:
//   - every installed package resolves to https://registry.npmjs.org/ and carries a sha512 integrity;
//     git/http/file/tarball URLs or other registries are reported with the package path;
//   - a workspace link points inside the repository (apps/ or packages/);
//   - .npmrc does not switch the registry.
// Other package managers' lockfiles (yarn.lock, pnpm-lock.yaml) are rejected: npm is the only one in use.
//
// With `--base <git ref>` (CI on pull requests) it also fails when a lockfile changed but none of its own
// manifests (the package.json next to it and its declared workspaces' package.json) changed a dependency
// field (a lockfile-only change is how a dependency can be swapped without anyone noticing). Unrelated
// package.json files (spikes/*, tests/fixtures/**) and non-dependency edits (scripts, description) do not
// count. A lockfile whose installed entries (every `node_modules/` path, workspace links included) are identical
// on both sides does not count either: only the workspace/root entries changed, and those mirror manifests that
// are in the repository and reviewed in the same diff (e.g. a new `bin` of a workspace). This is a tripwire: the lockfile diff itself is still reviewed (docs/operations/dependency-policy.md). KATA_ALLOW_LOCKFILE_ONLY=1 (set by CI from the `deps:lockfile-only` label)
// turns that one rule into a notice; the registry rules still apply.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { OFFICIAL_REGISTRY, readLockfile, type Lockfile } from './lockfile.ts';
import { trackedFiles } from './tracked-files.ts';
import { parseWorkspacePatterns } from './workspaces.ts';

export interface LockfileFinding { file: string; package: string; problem: string }

const LOCKFILE_NAMES = new Set(['package-lock.json', 'npm-shrinkwrap.json']);
const FOREIGN_LOCKFILES = new Set(['yarn.lock', 'pnpm-lock.yaml', 'bun.lockb', 'bun.lock']);
const EXCLUDED_PREFIXES = ['node_modules/', 'tests/fixtures/'];

export function isLockfile(file: string): boolean {
  return LOCKFILE_NAMES.has(posix.basename(file));
}

export function checkLockfile(file: string, lock: Lockfile): LockfileFinding[] {
  const out: LockfileFinding[] = [];
  const report = (pkg: string, problem: string) => out.push({ file, package: pkg, problem });
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (path === '') continue; // the root project itself
    const pkg = path;
    if (entry.link) {
      const target = entry.resolved ?? '';
      if (!/^(apps|packages)\/[A-Za-z0-9_.-]+$/.test(target))
        report(pkg, `workspace link points outside apps/ or packages/: ${target || '(none)'}`);
      continue;
    }
    if (!path.includes('node_modules/')) continue; // a workspace directory (its files are in the repository)
    if (entry.inBundle) continue; // shipped inside its parent's tarball, covered by the parent's integrity
    if (!entry.resolved) { report(pkg, 'no resolved URL (source unknown)'); continue; }
    if (!entry.resolved.startsWith(OFFICIAL_REGISTRY)) { report(pkg, `resolved outside ${OFFICIAL_REGISTRY}: ${entry.resolved}`); continue; }
    if (!entry.integrity?.startsWith('sha512-')) report(pkg, 'missing sha512 integrity');
  }
  return out;
}

/** Registry overrides in an .npmrc (`registry=` or `@scope:registry=`) other than the official registry. */
export function checkNpmrc(file: string, text: string): LockfileFinding[] {
  const out: LockfileFinding[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    const m = /^((?:@[^:]+:)?registry)\s*=\s*(.*)$/.exec(line);
    if (m && m[2]?.trim().replace(/\/?$/, '/') !== OFFICIAL_REGISTRY)
      out.push({ file, package: m[1] ?? 'registry', problem: `registry overridden: ${m[2]?.trim() ?? ''}` });
  }
  return out;
}

/** package.json fields that decide what a lockfile contains. */
export const DEPENDENCY_FIELDS = [
  'dependencies', 'devDependencies', 'peerDependencies', 'peerDependenciesMeta', 'optionalDependencies',
  'bundleDependencies', 'bundledDependencies', 'overrides', 'workspaces',
] as const;

/** True when two package.json texts differ in a dependency field (a missing or unparsable side counts as a change). */
export function dependencyFieldsChanged(before: string | undefined, after: string | undefined): boolean {
  if (before === undefined || after === undefined) return true;
  let a: Record<string, unknown>, b: Record<string, unknown>;
  try {
    a = JSON.parse(before) as Record<string, unknown>;
    b = JSON.parse(after) as Record<string, unknown>;
  } catch {
    return true;
  }
  return DEPENDENCY_FIELDS.some((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
}

/**
 * The manifests whose dependencies a lockfile records: the package.json next to it and, when that manifest
 * declares workspaces (`<dir>/*` and `!<dir>/<name>`, as in scripts/ci/workspaces.ts), `<dir>/<name>/package.json`
 * of each workspace (not of a negated directory). A package.json anywhere else (spikes/*, tests/fixtures/**, nested non-workspace projects) is not
 * one of them, so touching it does not excuse a change to this lockfile.
 */
export function ownedManifest(lockfile: string, manifest: string, workspacePatterns: string[]): boolean {
  const dir = posix.dirname(lockfile);
  const rel = dir === '.' ? manifest : manifest.startsWith(`${dir}/`) ? manifest.slice(dir.length + 1) : undefined;
  if (rel === undefined) return false;
  if (rel === 'package.json') return true;
  let parsed: ReturnType<typeof parseWorkspacePatterns>;
  try {
    parsed = parseWorkspacePatterns(workspacePatterns);
  } catch (e) {
    throw new Error(`${(e as Error).message} (in ${dir}/package.json)`, { cause: e });
  }
  const [base = '', name = '', file] = rel.split('/');
  // a negated directory (e.g. !packages/starter) has its own lockfile and is not a workspace of this one
  return rel.split('/').length === 3 && file === 'package.json' && parsed.bases.includes(base) && !parsed.excluded.has(`${base}/${name}`);
}

/**
 * True when the installed entries (paths containing `node_modules/`, workspace links included) differ between two
 * lockfile texts. Workspace and root entries are ignored: npm copies them from the manifests (name, version,
 * license, bin, engines, dependency ranges), which are in the repository. A missing or unparsable side counts as a change.
 */
export function installedEntriesChanged(before: string | undefined, after: string | undefined): boolean {
  if (before === undefined || after === undefined) return true;
  let a: Record<string, unknown>, b: Record<string, unknown>;
  try {
    a = (JSON.parse(before) as { packages?: Record<string, unknown> }).packages ?? {};
    b = (JSON.parse(after) as { packages?: Record<string, unknown> }).packages ?? {};
  } catch {
    return true;
  }
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return true;
  const installed = (m: Record<string, unknown>) => Object.keys(m).filter((k) => k.includes('node_modules/')).sort();
  const ka = installed(a), kb = installed(b);
  if (ka.length !== kb.length || ka.some((k, i) => k !== kb[i])) return true;
  return ka.some((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
}

export interface LockfileOnlyOptions {
  /** Workspace patterns declared by the package.json in a lockfile's directory (default: none). */
  workspaces?: (lockfileDir: string) => string[];
  /** Whether a changed package.json changed a dependency field (default: any change counts). */
  dependencyChanged?: (manifest: string) => boolean;
  /** Whether a changed lockfile changed an installed entry (default: any change counts). */
  installedChanged?: (lockfile: string) => boolean;
}

/**
 * Lockfiles that changed while none of their own manifests (see ownedManifest) changed a dependency field.
 * This is a tripwire, not proof: a PR that edits one dependency of a manifest can still change unrelated
 * entries of the same lockfile, so the lockfile diff itself must still be reviewed.
 */
export function lockfileOnlyChanges(changed: string[], opts: LockfileOnlyOptions = {}): string[] {
  const manifests = changed.filter((f) => posix.basename(f) === 'package.json');
  return changed.filter(isLockfile).filter((lock) => {
    if (opts.installedChanged?.(lock) === false) return false;
    const patterns = opts.workspaces?.(posix.dirname(lock)) ?? [];
    return !manifests.some((m) => ownedManifest(lock, m, patterns) && (opts.dependencyChanged?.(m) ?? true));
  });
}

export function checkRepository(root: string, files: string[]): LockfileFinding[] {
  const out: LockfileFinding[] = [];
  for (const file of files) {
    if (EXCLUDED_PREFIXES.some((p) => file.startsWith(p))) continue;
    const base = posix.basename(file);
    const path = join(root, file);
    if (!existsSync(path)) continue;
    if (FOREIGN_LOCKFILES.has(base)) out.push({ file, package: '-', problem: 'only npm lockfiles are allowed (package-lock.json)' });
    else if (isLockfile(file)) out.push(...checkLockfile(file, readLockfile(path)));
    else if (base === '.npmrc') out.push(...checkNpmrc(file, readFileSync(path, 'utf8')));
  }
  return out;
}

function changedSince(root: string, base: string): string[] {
  const out = execFileSync('git', ['diff', '--name-only', '-z', `${base}...HEAD`], { cwd: root, encoding: 'utf8' });
  return out.split('\0').filter(Boolean);
}

function fileAt(root: string, rev: string, file: string): string | undefined {
  try {
    return execFileSync('git', ['show', `${rev}:${file}`], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return undefined;
  }
}

function workspacesAt(root: string, dir: string): string[] {
  const text = fileAt(root, 'HEAD', dir === '.' ? 'package.json' : `${dir}/package.json`);
  if (text === undefined) return [];
  try {
    const w = (JSON.parse(text) as { workspaces?: unknown }).workspaces;
    return Array.isArray(w) ? w.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

if (import.meta.main) {
  const root = process.cwd();
  const findings = checkRepository(root, trackedFiles(root));
  let failed = false;
  if (findings.length) {
    failed = true;
    console.error(`lockfile check failed (${findings.length}):`);
    for (const f of findings) console.error(`  - ${f.file}: ${f.package}: ${f.problem}`);
  }
  const baseIndex = process.argv.indexOf('--base');
  const base = baseIndex >= 0 ? process.argv[baseIndex + 1] : undefined;
  if (base) {
    const mergeBase = execFileSync('git', ['merge-base', base, 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    const only = lockfileOnlyChanges(changedSince(root, base), {
      workspaces: (dir) => workspacesAt(root, dir),
      dependencyChanged: (m) => dependencyFieldsChanged(fileAt(root, mergeBase, m), fileAt(root, 'HEAD', m)),
      installedChanged: (l) => installedEntriesChanged(fileAt(root, mergeBase, l), fileAt(root, 'HEAD', l)),
    });
    if (only.length && process.env.KATA_ALLOW_LOCKFILE_ONLY === '1') {
      for (const f of only) console.log(`lockfile check: ${f} changed without a dependency change in its own package.json or its workspaces' (allowed by the deps:lockfile-only label)`);
    } else if (only.length) {
      failed = true;
      for (const f of only)
        console.error(`lockfile check: ${f} changed without a dependency change in its own package.json or its workspaces' since ${base}; explain the change and add the deps:lockfile-only label (docs/operations/dependency-policy.md)`);
    }
  } else {
    console.log('lockfile check: no --base given, the lockfile-only diff rule was not evaluated (CI evaluates it on pull requests)');
  }
  if (failed) process.exit(1);
  console.log('lockfile check passed');
}
