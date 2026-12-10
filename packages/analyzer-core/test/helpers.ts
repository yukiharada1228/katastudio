import { mkdirSync, mkdtempSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll } from 'vitest';

const created: string[] = [];
afterAll(() => {
  for (const d of created) rmSync(d, { recursive: true, force: true });
});

/** Creates a throwaway project from { 'relative/path': contents } and returns its absolute root. */
export function tmpProject(files: Record<string, string | Buffer>): string {
  const root = mkdtempSync(join(tmpdir(), 'kata-analyzer-core-'));
  created.push(root);
  for (const [rel, body] of Object.entries(files)) {
    const p = join(root, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, body);
  }
  return root;
}

/** True when the file system at `dir` distinguishes names by case (Linux ext4: yes; default macOS APFS: no). */
export function caseSensitive(dir: string): boolean {
  const probe = join(dir, 'Case-Probe');
  writeFileSync(probe, '');
  const sensitive = !existsSync(join(dir, 'case-probe'));
  rmSync(probe);
  return sensitive;
}

/** The test canary (built at run time so that this file does not trip `npm run check:secrets`). */
export const CANARY = ['KATA', 'CANARY', 'e1302analyzercore'].join('_');

export const FIXTURES_ROOT = join(import.meta.dirname, '..', '..', '..', 'tests', 'fixtures', 'analyzer');
