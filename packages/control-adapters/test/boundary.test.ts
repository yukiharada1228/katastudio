// Security (test plan): the management DB is Studio's alone. Its file name, history table and this package must
// not appear in what goes into or is used by generated apps (the MIT packages: templates, kata CLI, modules,
// Skills, analyzers; LICENSING.md). There is no sandbox image in the local edition (ADR-050); the generated app's
// template is one of the MIT packages, so it is covered as soon as it exists.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HISTORY_TABLE } from '../src/db/migrator.ts';
import { MANAGEMENT_DB_FILENAME } from '../src/db/open.ts';

const PACKAGES = join(import.meta.dirname, '..', '..');
const NEEDLES = [MANAGEMENT_DB_FILENAME, HISTORY_TABLE, 'control-adapters'];
const SKIP = new Set(['node_modules', 'dist', 'coverage', '.git']);
const MAX_BYTES = 2 * 1024 * 1024;

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (SKIP.has(e.name)) return [];
    const p = join(dir, e.name);
    if (e.isDirectory()) return files(p);
    return e.isFile() && statSync(p).size <= MAX_BYTES ? [p] : [];
  });
}

function mitPackages(): string[] {
  return readdirSync(PACKAGES, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => join(PACKAGES, e.name))
    .filter((dir) => {
      try {
        return (JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { license?: string }).license === 'MIT';
      } catch {
        return /[/\\]starter/.test(dir); // a template folder without package.json yet still counts
      }
    });
}

describe('management DB identifiers stay out of generated-app packages', () => {
  it('no MIT package mentions the management DB file, its history table or this package', () => {
    const pkgs = mitPackages();
    expect(pkgs.length).toBeGreaterThan(0);
    const hits: string[] = [];
    for (const dir of pkgs) {
      for (const f of files(dir)) {
        const text = readFileSync(f, 'utf8');
        for (const n of NEEDLES) if (text.includes(n)) hits.push(`${f}: ${n}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it('this package is not a dependency of any MIT package (also enforced by check:license)', () => {
    for (const dir of mitPackages()) {
      let manifest: Record<string, Record<string, string> | undefined>;
      try {
        manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as typeof manifest;
      } catch {
        continue;
      }
      const deps = ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'].flatMap((k) => Object.keys(manifest[k] ?? {}));
      expect(deps, dir).not.toContain('@katastudio/control-adapters');
    }
  });
});
