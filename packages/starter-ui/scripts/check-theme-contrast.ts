// Contrast check of the app's theme in light and dark (E39-02-AT04).
//
//   node scripts/check-theme-contrast.ts <tokens module>     e.g. apps/web/src/ui/design-tokens.ts
//
// The theme is the Neutral theme's token values with the app's overrides (the module's `tokens`) on top. Each
// token value is resolved for light and for dark (`light-dark(a, b)`, a [light, dark] pair or one value, through
// `var(--x)` references) and every text / background pair below must reach its WCAG 2.2 contrast ratio
// (4.5:1 for text, 1.4.3; 3:1 for the focus ring and control borders against the surface, 1.4.11). A color with an
// alpha channel is composited on the pair's background first. Exit 1 lists the failing pairs.
// This checks the token values only; the rendered screens are checked by the accessibility test of the stories
// (axe color-contrast in light and dark).
//
// Source: packages/starter-ui of KataStudio (MIT). The generated app has a copy at scripts/check-theme-contrast.ts.
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

export type Mode = "light" | "dark";
export type TokenInput = string | readonly [string, string];

export interface ContrastPair {
  readonly fg: string;
  readonly bg: string;
  readonly min: number;
}

const BACKGROUNDS = ["--color-background-surface", "--color-background-body", "--color-background-card", "--color-background-popover"];
const on = (fgs: string[], bgs: string[], min: number): ContrastPair[] => fgs.flatMap((fg) => bgs.map((bg) => ({ fg, bg, min })));

/** The pairs the app's screens use for text and essential UI, with the minimum ratio of each. */
export const CONTRAST_PAIRS: readonly ContrastPair[] = [
  ...on(["--color-text-primary", "--color-text-secondary", "--color-text-accent"], BACKGROUNDS, 4.5),
  ...on(["--color-text-primary", "--color-text-secondary"], ["--color-background-muted"], 4.5),
  ...on(["--color-text-error", "--color-text-success", "--color-text-warning", "--color-text-info"], ["--color-background-surface", "--color-background-card"], 4.5),
  { fg: "--color-on-accent", bg: "--color-accent", min: 4.5 },
  { fg: "--color-on-error", bg: "--color-error", min: 4.5 },
  ...on(["--color-border-control"], ["--color-background-surface"], 3),
];

type Rgba = readonly [number, number, number, number];

function parseColor(value: string): Rgba | null {
  const v = value.trim().toLowerCase();
  if (v === "white") return [255, 255, 255, 1];
  if (v === "black") return [0, 0, 0, 1];
  const hex = /^#([0-9a-f]{3,8})$/.exec(v)?.[1];
  if (hex && [3, 4, 6, 8].includes(hex.length)) {
    const full = hex.length <= 4 ? [...hex].map((c) => c + c).join("") : hex;
    const n = (i: number) => parseInt(full.slice(i, i + 2), 16);
    return [n(0), n(2), n(4), full.length === 8 ? n(6) / 255 : 1];
  }
  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/.exec(v);
  if (rgb) {
    const a = rgb[4] === undefined ? 1 : rgb[4].endsWith("%") ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4]);
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3]), a];
  }
  return null;
}

/** Splits `light-dark(a, b)` at its top-level comma. */
function splitLightDark(value: string): [string, string] | null {
  const m = /^\s*light-dark\(([\s\S]*)\)\s*$/.exec(value);
  if (!m?.[1]) return null;
  let depth = 0;
  for (let i = 0; i < m[1].length; i++) {
    const c = m[1][i];
    if (c === "(") depth++;
    else if (c === ")") depth--;
    else if (c === "," && depth === 0) return [m[1].slice(0, i).trim(), m[1].slice(i + 1).trim()];
  }
  return null;
}

/** Merges the app's overrides onto the base theme's tokens. */
export function mergeTokens(base: Readonly<Record<string, unknown>>, overrides: Readonly<Record<string, TokenInput>>): Map<string, TokenInput> {
  const out = new Map<string, TokenInput>();
  for (const [k, v] of Object.entries(base)) if (typeof v === "string") out.set(k, v);
  for (const [k, v] of Object.entries(overrides)) out.set(k, v);
  return out;
}

/** The token's color in one mode, or an error message. */
export function resolveColor(tokens: ReadonlyMap<string, TokenInput>, name: string, mode: Mode, seen: string[] = []): Rgba | string {
  if (seen.includes(name)) return `${name}: circular reference`;
  const raw = tokens.get(name);
  if (raw === undefined) return `${name}: not defined`;
  let value = typeof raw === "string" ? raw : mode === "light" ? raw[0] : raw[1];
  const ld = splitLightDark(value);
  if (ld) value = mode === "light" ? ld[0] : ld[1];
  const ref = /^var\(\s*(--[\w-]+)\s*(?:,[\s\S]*)?\)$/.exec(value.trim())?.[1];
  if (ref) return resolveColor(tokens, ref, mode, [...seen, name]);
  return parseColor(value) ?? `${name}: unsupported color value "${value}" in ${mode}`;
}

const channel = (c: number) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const luminance = ([r, g, b]: Rgba) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
const over = (fg: Rgba, bg: Rgba): Rgba => {
  const a = fg[3];
  return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1];
};

/** WCAG contrast ratio of two opaque colors (a translucent foreground is composited on the background). */
export function contrastRatio(fg: Rgba, bg: Rgba): number {
  const solidBg = bg[3] < 1 ? over(bg, [255, 255, 255, 1]) : bg;
  const solidFg = fg[3] < 1 ? over(fg, solidBg) : fg;
  const [hi, lo] = [luminance(solidFg), luminance(solidBg)].sort((a, b) => b - a) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

export interface ContrastResult extends ContrastPair {
  readonly mode: Mode;
  readonly ratio: number | null;
  readonly ok: boolean;
  readonly error?: string;
}

/** Every pair in both modes. */
export function checkContrast(tokens: ReadonlyMap<string, TokenInput>, pairs: readonly ContrastPair[] = CONTRAST_PAIRS): ContrastResult[] {
  const out: ContrastResult[] = [];
  for (const mode of ["light", "dark"] as const) {
    for (const p of pairs) {
      const fg = resolveColor(tokens, p.fg, mode);
      const bg = resolveColor(tokens, p.bg, mode);
      if (typeof fg === "string" || typeof bg === "string") {
        out.push({ ...p, mode, ratio: null, ok: false, error: [fg, bg].filter((x) => typeof x === "string").join("; ") });
        continue;
      }
      const ratio = Math.round(contrastRatio(fg, bg) * 100) / 100;
      out.push({ ...p, mode, ratio, ok: ratio >= p.min });
    }
  }
  return out;
}

if (import.meta.main) {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: node scripts/check-theme-contrast.ts <tokens module>");
    process.exit(2);
  }
  const mod = (await import(pathToFileURL(resolve(file)).href)) as { tokens?: Record<string, TokenInput> };
  const { neutralTheme } = (await import("@astryxdesign/theme-neutral/built")) as { neutralTheme: { tokens: Record<string, unknown> } };
  const results = checkContrast(mergeTokens(neutralTheme.tokens, mod.tokens ?? {}));
  const failed = results.filter((r) => !r.ok);
  for (const r of failed) console.error(`FAIL ${r.mode} ${r.fg} on ${r.bg}: ${r.error ?? `${r.ratio}:1 < ${r.min}:1`}`);
  console.log(`theme contrast: ${results.length - failed.length}/${results.length} pairs pass (light and dark)`);
  process.exit(failed.length ? 1 : 0);
}
