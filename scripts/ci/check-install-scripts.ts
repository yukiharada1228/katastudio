// Install-script policy (ADR-048, docs/operations/dependency-policy.md).
//
// The repository .npmrc sets ignore-scripts=true, so `npm ci` / `npm install` never run preinstall/install/
// postinstall scripts of dependencies. This check (offline, in `npm run check` and after `npm ci` in CI)
// lists every package that has an install script in the root package-lock.json and in the lockfile of every
// project excluded from the root workspaces (`!packages/starter`, own lockfile and own .npmrc), and fails for any
// package that is not in the allowlist (scripts/ci/dependency-policy.json "installScripts", shared by all of them).
//
// An allowlist entry says whether the skipped script is needed:
//   run: false  the package works without it (the script was reviewed and is not needed);
//   run: true   the script must run; `node scripts/ci/check-install-scripts.ts --run-allowed` runs exactly
//               those packages' scripts with `npm rebuild <name> --ignore-scripts=false` (in each project whose
//               node_modules is installed).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { entryNames, loadPolicy, POLICY_FILE, readLockfile, type InstallScriptRule, type Lockfile } from './lockfile.ts';
import { listLockfileProjects, listSeparateProjects, listWorkspaces, readManifest, type PackageManifest } from './workspaces.ts';

export interface InstallScriptReport {
  allowed: { name: string; path: string; rule: InstallScriptRule }[];
  notAllowed: { name: string; path: string }[];
  unusedAllowlist: string[];
}

export function checkInstallScripts(lock: Lockfile, allowlist: Record<string, InstallScriptRule>): InstallScriptReport {
  const report: InstallScriptReport = { allowed: [], notAllowed: [], unusedAllowlist: [] };
  const used = new Set<string>();
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!entry.hasInstallScript) continue;
    const names = path === '' ? [lock.name ?? '(root)'] : entryNames(path, entry);
    const hit = names.find((n) => Object.hasOwn(allowlist, n));
    if (hit) {
      used.add(hit);
      report.allowed.push({ name: hit, path: path || '(root)', rule: allowlist[hit] as InstallScriptRule });
    } else {
      report.notAllowed.push({ name: names[names.length - 1] ?? path, path: path || '(root)' });
    }
  }
  report.unusedAllowlist = Object.keys(allowlist).filter((n) => !used.has(n));
  return report;
}

/**
 * The same check over several lockfiles (the root and the separate projects) with one allowlist: paths are
 * prefixed with the project directory, and an allowlist entry is stale only when no lockfile uses it.
 */
export function checkInstallScriptsAcross(projects: { dir: string; lock: Lockfile }[], allowlist: Record<string, InstallScriptRule>): InstallScriptReport & { allowedIn: { dir: string; name: string; rule: InstallScriptRule }[] } {
  const out = { allowed: [] as InstallScriptReport['allowed'], notAllowed: [] as InstallScriptReport['notAllowed'], unusedAllowlist: [] as string[], allowedIn: [] as { dir: string; name: string; rule: InstallScriptRule }[] };
  const prefix = (dir: string, path: string) => (dir === '.' ? path : `${dir}/${path}`);
  const unused = projects.map(({ dir, lock }) => {
    const r = checkInstallScripts(lock, allowlist);
    out.allowed.push(...r.allowed.map((a) => ({ ...a, path: prefix(dir, a.path) })));
    out.allowedIn.push(...r.allowed.map((a) => ({ dir, name: a.name, rule: a.rule })));
    out.notAllowed.push(...r.notAllowed.map((n) => ({ ...n, path: prefix(dir, n.path) })));
    return new Set(r.unusedAllowlist);
  });
  out.unusedAllowlist = Object.keys(allowlist).filter((n) => unused.every((u) => u.has(n)));
  return out;
}

const LIFECYCLE = new Set(['preinstall', 'install', 'postinstall', 'prepare', 'preprepare', 'postprepare', 'prepublish']);

/**
 * Scripts in our own package.json files that ignore-scripts=true would silently skip: install lifecycle
 * scripts, and pre<name>/post<name> hooks (npm does not run them for `npm run <name>` when scripts are ignored).
 */
export function skippedOwnScripts(manifests: { dir: string; manifest: PackageManifest }[]): string[] {
  const out: string[] = [];
  for (const { dir, manifest } of manifests) {
    const scripts = manifest.scripts ?? {};
    for (const name of Object.keys(scripts)) {
      const hook = /^(?:pre|post)(.+)$/.exec(name)?.[1];
      if (LIFECYCLE.has(name) || (hook && Object.hasOwn(scripts, hook))) out.push(`${dir}/package.json: "${name}"`);
    }
  }
  return out;
}

/**
 * The .npmrc must keep ignore-scripts=true (the default this policy relies on). npm reads the file as ini:
 * a later line overrides an earlier one (measured with npm 11.20.0: `ignore-scripts=true` followed by
 * `ignore-scripts=false` gives false), keys are case-sensitive, and keys under a `[section]` header do not set
 * the top-level config. So every top-level ignore-scripts line must say exactly `true` (not just one of them):
 * any other value anywhere, even before a `true`, fails, which also covers "the last one wins".
 */
export function npmrcIgnoresScripts(text: string): boolean {
  const values: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith(';')) continue;
    if (line.startsWith('[')) break; // section: no longer top-level config
    const eq = line.indexOf('=');
    const key = (eq < 0 ? line : line.slice(0, eq)).trim().replace(/^(["'])(.*)\1$/, '$2');
    if (key !== 'ignore-scripts') continue;
    values.push(eq < 0 ? '' : line.slice(eq + 1).trim());
  }
  return values.length > 0 && values.every((v) => v === 'true');
}

if (import.meta.main) {
  const root = process.cwd();
  const policy = loadPolicy(root);
  const projects = listLockfileProjects(root);
  const report = checkInstallScriptsAcross(projects.map((p) => ({ dir: p.dir, lock: readLockfile(join(root, p.lockfile)) })), policy.installScripts);
  let failed = false;
  // npm reads the .npmrc of the project it runs in, so every project with its own lockfile needs its own.
  for (const { dir } of projects) {
    const npmrc = join(root, dir, '.npmrc');
    if (!existsSync(npmrc) || !npmrcIgnoresScripts(readFileSync(npmrc, 'utf8'))) {
      failed = true;
      console.error(`install-script check: ${dir === '.' ? '' : `${dir}/`}.npmrc must contain ignore-scripts=true`);
    }
  }
  for (const s of skippedOwnScripts([{ dir: '.', manifest: readManifest(join(root, 'package.json')) }, ...listWorkspaces(root), ...listSeparateProjects(root)])) {
    failed = true;
    console.error(`install-script check: ${s} would be skipped under ignore-scripts=true; make it an explicit script instead`);
  }
  for (const a of report.allowed)
    console.log(`install-script check: ${a.path}: install script ${a.rule.run ? 'runs via --run-allowed' : 'not run (allowlisted as not needed)'}`);
  for (const n of report.notAllowed) {
    failed = true;
    console.error(`install-script check: ${n.path}: "${n.name}" has an install script and is not in the allowlist (${POLICY_FILE}); it was not run`);
  }
  for (const n of report.unusedAllowlist) {
    failed = true;
    console.error(`install-script check: allowlist entry "${n}" matches no package with an install script; remove it`);
  }
  if (failed) process.exit(1);
  if (process.argv.includes('--run-allowed')) {
    for (const { dir } of projects) {
      const toRun = [...new Set(report.allowedIn.filter((a) => a.dir === dir && a.rule.run).map((a) => a.name))];
      if (toRun.length === 0) {
        console.log(`install-script check: ${dir}: no allowlisted script needs to run`);
        continue;
      }
      if (!existsSync(join(root, dir, 'node_modules'))) {
        failed = true;
        console.error(`install-script check: ${dir}: ${toRun.join(', ')} must run but ${dir}/node_modules is not installed (run npm ci --ignore-scripts there first)`);
        continue;
      }
      console.log(`install-script check: ${dir}: running allowlisted install scripts: ${toRun.join(', ')}`);
      const r = spawnSync('npm', ['rebuild', ...toRun, '--ignore-scripts=false'], { cwd: join(root, dir), stdio: 'inherit' });
      if (r.status !== 0) process.exit(r.status ?? 1);
    }
    if (failed) process.exit(1);
  }
  console.log('install-script check passed');
}
