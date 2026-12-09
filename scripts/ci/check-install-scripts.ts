// Install-script policy (ADR-048, docs/operations/dependency-policy.md).
//
// The repository .npmrc sets ignore-scripts=true, so `npm ci` / `npm install` never run preinstall/install/
// postinstall scripts of dependencies. This check (offline, in `npm run check` and after `npm ci` in CI)
// lists every package in the root package-lock.json that has an install script and fails for any package
// that is not in the allowlist (scripts/ci/dependency-policy.json "installScripts").
//
// An allowlist entry says whether the skipped script is needed:
//   run: false  the package works without it (the script was reviewed and is not needed);
//   run: true   the script must run; `node scripts/ci/check-install-scripts.ts --run-allowed` runs exactly
//               those packages' scripts with `npm rebuild <name> --ignore-scripts=false`.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { entryNames, loadPolicy, POLICY_FILE, readLockfile, type InstallScriptRule, type Lockfile } from './lockfile.ts';
import { listWorkspaces, readManifest, type PackageManifest } from './workspaces.ts';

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
  const report = checkInstallScripts(readLockfile(join(root, 'package-lock.json')), policy.installScripts);
  let failed = false;
  if (!npmrcIgnoresScripts(readFileSync(join(root, '.npmrc'), 'utf8'))) {
    failed = true;
    console.error('install-script check: .npmrc must contain ignore-scripts=true');
  }
  for (const s of skippedOwnScripts([{ dir: '.', manifest: readManifest(join(root, 'package.json')) }, ...listWorkspaces(root)])) {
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
    const toRun = [...new Set(report.allowed.filter((a) => a.rule.run).map((a) => a.name))];
    if (toRun.length === 0) console.log('install-script check: no allowlisted script needs to run');
    else {
      console.log(`install-script check: running allowlisted install scripts: ${toRun.join(', ')}`);
      const r = spawnSync('npm', ['rebuild', ...toRun, '--ignore-scripts=false'], { cwd: root, stdio: 'inherit' });
      if (r.status !== 0) process.exit(r.status ?? 1);
    }
  }
  console.log('install-script check passed');
}
