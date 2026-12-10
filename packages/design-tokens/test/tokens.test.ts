// ADR-043 (2): design-tokens holds non-secret token values only (overrides on the Neutral theme), under the theme's
// own token names, never its internal "--_" variables, and no runtime code or UI component.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { describe, expect, it } from 'vitest';
import { themeName, tokens } from '../src/tokens.ts';

const PKG = join(import.meta.dirname, '..');
const NEUTRAL_NAMES = new Set(Object.keys(neutralTheme.tokens));

/** Problems of a token map (empty when valid). */
function tokenProblems(map: Readonly<Record<string, unknown>>): string[] {
  const out: string[] = [];
  for (const [name, value] of Object.entries(map)) {
    if (name.startsWith('--_')) out.push(`${name}: internal variables are not overridden`);
    else if (!NEUTRAL_NAMES.has(name)) out.push(`${name}: not a token of the theme`);
    const values = typeof value === 'string' ? [value] : Array.isArray(value) && value.length === 2 && value.every((v) => typeof v === 'string') ? value : null;
    if (!values) {
      out.push(`${name}: a string or a [light, dark] pair of strings`);
      continue;
    }
    for (const v of values) {
      // display values only: no URL (no request from the theme), no script, no secret-like long token
      if (/url\(|https?:|javascript:|expression\(|@import|[<>{};]/i.test(v)) out.push(`${name}: "${v}" is not a plain display value`);
      if (/[A-Za-z0-9_-]{32,}/.test(v)) out.push(`${name}: "${v}" looks like a key or token, not a display value`);
    }
  }
  return out;
}

describe('design tokens', () => {
  it('start from Neutral (no override) and every override is a valid display value of a theme token', () => {
    expect(themeName).toMatch(/^[a-z][a-z0-9-]*$/);
    expect(themeName).not.toBe('neutral');
    expect(NEUTRAL_NAMES.size).toBeGreaterThan(100);
    expect(tokenProblems(tokens)).toEqual([]);
  });

  it('negative: internal variables, unknown names, URLs, scripts and secret-like values are rejected', () => {
    expect(
      tokenProblems({
        '--_ax-gap': '1px',
        '--colour-accent': '#000',
        '--color-accent': 'url(https://example.com/a.png)',
        '--color-text-primary': ['#000', 'x'.repeat(40)],
        '--radius-container': 4,
      }),
    ).toEqual([
      '--_ax-gap: internal variables are not overridden',
      '--colour-accent: not a token of the theme',
      '--color-accent: "url(https://example.com/a.png)" is not a plain display value',
      `--color-text-primary: "${'x'.repeat(40)}" looks like a key or token, not a display value`,
      '--radius-container: a string or a [light, dark] pair of strings',
    ]);
    expect(tokenProblems({ '--color-accent': ['#0b57d0', '#a8c7fa'], '--radius-container': '4px' })).toEqual([]);
  });

  it('holds data only: one source file, type-only imports, no component or function', () => {
    expect(readdirSync(join(PKG, 'src'))).toEqual(['tokens.ts']);
    const src = readFileSync(join(PKG, 'src/tokens.ts'), 'utf8').replace(/\/\/.*$/gm, '');
    for (const m of src.matchAll(/^import\b.*$/gm)) expect(m[0]).toMatch(/^import type /);
    expect(src).not.toMatch(/\bfunction\b|=>|\bclass\b|\breturn\b|<\/|\/>/);
  });
});
