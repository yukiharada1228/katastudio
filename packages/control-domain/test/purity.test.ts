// The domain is pure (§6 / ADR-006 direction: Domain has no I/O). Statically checks src/: only relative imports,
// and no ambient sources of time, randomness, process state or I/O.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = join(import.meta.dirname, '..', 'src');
const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));

const FORBIDDEN = [/\bDate\b/, /Math\.random/, /\bprocess\./, /\bsetTimeout\b/, /\bsetInterval\b/, /\bfetch\(/, /\bconsole\./, /\brequire\(/, /\bimport\(/];

describe('control-domain purity', () => {
  it('src imports only relative modules and uses no ambient I/O, time or randomness', () => {
    const all = files(SRC);
    expect(all.length).toBeGreaterThan(3);
    for (const f of all) {
      const text = readFileSync(f, 'utf8');
      for (const m of text.matchAll(/\bfrom\s+'([^']+)'/g)) expect(m[1], f).toMatch(/^\.\.?\//);
      for (const re of FORBIDDEN) expect(re.test(text), `${f}: ${String(re)}`).toBe(false);
    }
  });
});
