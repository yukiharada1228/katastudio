import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

/** Creates a throwaway directory tree from { 'relative/path': contents } and returns its root. */
export function tmpRepo(files: Record<string, string | object>): string {
  const root = mkdtempSync(join(tmpdir(), 'kata-test-'));
  for (const [rel, body] of Object.entries(files)) {
    const p = join(root, rel);
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, typeof body === 'string' ? body : JSON.stringify(body, null, 2));
  }
  return root;
}
