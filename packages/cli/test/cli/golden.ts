// Golden files for the kata command frame (test/fixtures/golden-cli/). Set KATA_UPDATE_GOLDEN=1 to rewrite them
// after an intended change, then review the diff.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { expect } from 'vitest';

const DIR = new URL('../fixtures/golden-cli/', import.meta.url);

export function expectGolden(name: string, actual: string): void {
  const file = new URL(name, DIR);
  if (process.env.KATA_UPDATE_GOLDEN === '1' || !existsSync(file)) {
    if (process.env.CI) throw new Error(`golden ${name} is missing; run the tests locally with KATA_UPDATE_GOLDEN=1`);
    mkdirSync(DIR, { recursive: true });
    writeFileSync(file, actual);
  }
  expect(actual).toBe(readFileSync(file, 'utf8'));
}
