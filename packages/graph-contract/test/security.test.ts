// Test Plan Security: the package's sources and fixtures contain no canary secret values and no e-mail addresses
// (personal data). The repository-wide `npm run check:secrets` covers commits as well.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '..');

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (name === 'node_modules' || name === 'dist') return [];
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe('no secrets or personal data in the package', () => {
  const files = walk(ROOT).filter((p) => /\.(ts|json|md)$/.test(p) || p.endsWith('LICENSE'));

  it('scans the package files', () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it('has no canary values and no e-mail addresses', () => {
    const canary = ['KATA', 'CANARY_'].join('_');
    const found: string[] = [];
    for (const p of files) {
      const text = readFileSync(p, 'utf8');
      if (text.includes(canary)) found.push(`${relative(ROOT, p)}: canary`);
      for (const m of text.matchAll(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g)) found.push(`${relative(ROOT, p)}: ${m[0]}`);
    }
    expect(found).toEqual([]);
  });
});
