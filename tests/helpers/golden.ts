// Golden-file comparison. Set UPDATE_GOLDEN=1 to (re)write golden files; never set it in CI.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const normalize = (s: string) => s.replace(/\r\n/g, '\n');

export function matchGolden(actual: string, goldenPath: string, update = process.env['UPDATE_GOLDEN'] === '1'): void {
  const value = normalize(actual);
  if (update) {
    mkdirSync(dirname(goldenPath), { recursive: true });
    writeFileSync(goldenPath, value);
    return;
  }
  if (!existsSync(goldenPath)) throw new Error(`golden file missing: ${goldenPath} (run with UPDATE_GOLDEN=1 to create it, then review the diff)`);
  const expected = normalize(readFileSync(goldenPath, 'utf8'));
  if (expected !== value) {
    const a = expected.split('\n'), b = value.split('\n');
    const i = a.findIndex((l, k) => l !== b[k]);
    const at = i < 0 ? Math.min(a.length, b.length) : i;
    throw new Error(`golden mismatch: ${goldenPath} line ${at + 1}\n  expected: ${JSON.stringify(a[at])}\n  actual:   ${JSON.stringify(b[at])}`);
  }
}
