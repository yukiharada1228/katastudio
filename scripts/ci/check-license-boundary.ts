// Enforces the license boundary in LICENSING.md ("パス別の区分"):
//  (a) every workspace package, and every project excluded from the root workspaces (`!packages/starter`, own
//      lockfile), is listed in the table,
//  (b) package.json "license" and the package LICENSE file match its class,
//  (c) an MIT package does not depend on a PolyForm Noncommercial package (any dependency kind).
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { listSeparateProjects, listWorkspaces } from './workspaces.ts';

export type LicenseClass = 'MIT' | 'PolyForm-Noncommercial-1.0.0' | 'UPSTREAM';

const ROOT_LICENSE_FILE: Record<Exclude<LicenseClass, 'UPSTREAM'>, string> = {
  MIT: 'LICENSE-MIT',
  'PolyForm-Noncommercial-1.0.0': 'LICENSE',
};

/** Parses the path table of LICENSING.md into { 'packages/cli': 'MIT', ... } (apps/ and packages/ paths only). */
export function parseBoundary(licensingMd: string): Map<string, LicenseClass> {
  const start = licensingMd.indexOf('## パス別の区分');
  if (start < 0) throw new Error('LICENSING.md: section "## パス別の区分" not found');
  const next = licensingMd.indexOf('\n## ', start + 1);
  const section = licensingMd.slice(start, next < 0 ? undefined : next);
  const map = new Map<string, LicenseClass>();
  for (const line of section.split('\n')) {
    const cells = line.split('|').map((c) => c.trim());
    if (cells.length < 5 || cells[1] === '区分' || /^-+$/.test(cells[1] ?? '')) continue;
    const lic = cells[2] ?? '';
    const cls: LicenseClass | null = lic.startsWith('PolyForm') ? 'PolyForm-Noncommercial-1.0.0' : lic.startsWith('MIT') ? 'MIT' : lic.startsWith('上流') ? 'UPSTREAM' : null;
    if (!cls) throw new Error(`LICENSING.md: unknown license class in row: ${line}`);
    for (const m of (cells[3] ?? '').matchAll(/`([^`]+)`/g)) {
      const p = (m[1] ?? '').replace(/\/$/, '');
      if (!/^(apps|packages)\//.test(p)) continue;
      if (map.has(p) && map.get(p) !== cls) throw new Error(`LICENSING.md: ${p} is listed with two classes`);
      map.set(p, cls);
    }
  }
  if (map.size === 0) throw new Error('LICENSING.md: no apps/ or packages/ paths found in the table');
  return map;
}

const norm = (s: string) => s.replace(/\r\n/g, '\n').trim();

export function checkLicenseBoundary(root: string): string[] {
  const errors: string[] = [];
  const boundary = parseBoundary(readFileSync(join(root, 'LICENSING.md'), 'utf8'));
  // separate projects are not built by the root, but their license class still has to hold (LICENSING.md)
  const workspaces = [...listWorkspaces(root), ...listSeparateProjects(root)];
  const classOfName = new Map<string, { dir: string; cls: LicenseClass }>();
  for (const w of workspaces) {
    const cls = boundary.get(w.dir);
    if (!cls) {
      errors.push(`${w.dir}: not listed in LICENSING.md (add it to the table before creating the package)`);
      continue;
    }
    if (cls === 'UPSTREAM') {
      errors.push(`${w.dir}: upstream third-party content must not be a workspace package`);
      continue;
    }
    if (w.manifest.name) classOfName.set(w.manifest.name, { dir: w.dir, cls });
    if (w.manifest.license !== cls) errors.push(`${w.dir}: package.json "license" is ${JSON.stringify(w.manifest.license)}, expected "${cls}"`);
    const licPath = join(root, w.dir, 'LICENSE');
    if (!existsSync(licPath)) errors.push(`${w.dir}: LICENSE file is missing (copy of ${ROOT_LICENSE_FILE[cls]})`);
    else if (norm(readFileSync(licPath, 'utf8')) !== norm(readFileSync(join(root, ROOT_LICENSE_FILE[cls]), 'utf8')))
      errors.push(`${w.dir}: LICENSE differs from the root ${ROOT_LICENSE_FILE[cls]}`);
  }
  // Resolve what a dependency entry really points to: the key, an `npm:<name>@<range>` alias target, or a
  // `file:`/`link:` folder. Only package.json is inspected; undeclared imports of hoisted workspaces are a known
  // limit to be closed by import rules (eslint-plugin-kata, E36).
  const classOfDir = new Map(workspaces.map((w) => [w.dir, boundary.get(w.dir)]));
  const targetOf = (fromDir: string, key: string, spec: string): { label: string; cls: LicenseClass | undefined } => {
    const alias = /^npm:((?:@[^/@]+\/)?[^@]+)(?:@.*)?$/.exec(spec);
    if (alias?.[1]) return { label: alias[1], cls: classOfName.get(alias[1])?.cls };
    const local = /^(?:file|link):(.+)$/.exec(spec);
    if (local?.[1]) {
      const dir = posix.normalize(posix.join(fromDir, local[1])).replace(/\/$/, '');
      return { label: dir, cls: classOfDir.get(dir) };
    }
    return { label: key, cls: classOfName.get(key)?.cls };
  };
  for (const w of workspaces) {
    if (boundary.get(w.dir) !== 'MIT') continue;
    const m = w.manifest;
    for (const [kind, deps] of Object.entries({ dependencies: m.dependencies, devDependencies: m.devDependencies, peerDependencies: m.peerDependencies, optionalDependencies: m.optionalDependencies })) {
      for (const [dep, spec] of Object.entries(deps ?? {})) {
        const t = targetOf(w.dir, dep, spec);
        if (t.cls === 'PolyForm-Noncommercial-1.0.0')
          errors.push(`${w.dir}: MIT package depends on PolyForm Noncommercial package ${t.label} via ${kind} (${dep}: ${spec})`);
      }
    }
  }
  return errors;
}

if (import.meta.main) {
  const errors = checkLicenseBoundary(process.cwd());
  if (errors.length) {
    console.error(`license boundary check failed (${errors.length}):`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }
  console.log('license boundary check passed');
}
