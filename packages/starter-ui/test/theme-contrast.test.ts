// E39-02-AT04 (token level): the app theme (Neutral with design-tokens' overrides) reaches the WCAG contrast of each
// text / background pair in light and in dark; the checker resolves light-dark(), [light, dark], var() and alpha.
import { neutralTheme } from "@astryxdesign/theme-neutral/built";
import { describe, expect, it } from "vitest";
import { CONTRAST_PAIRS, checkContrast, contrastRatio, mergeTokens, resolveColor } from "../scripts/check-theme-contrast.ts";
import { tokens } from "../src/design-tokens";

const base = neutralTheme.tokens as Record<string, unknown>;

describe("theme contrast", () => {
  it("passes every pair in light and dark with the project's tokens", () => {
    const results = checkContrast(mergeTokens(base, tokens));
    expect(results.length).toBe(CONTRAST_PAIRS.length * 2);
    expect(results.filter((r) => r.mode === "light").length).toBe(results.filter((r) => r.mode === "dark").length);
    expect(results.filter((r) => !r.ok)).toEqual([]);
  });

  it("failure: a low-contrast override fails only in its mode", () => {
    const failed = checkContrast(mergeTokens(base, { "--color-text-primary": ["#000000", "#303030"] })).filter((r) => !r.ok);
    expect(failed.length).toBeGreaterThan(0);
    expect(failed.every((r) => r.mode === "dark" && r.fg === "--color-text-primary")).toBe(true);
  });

  it("failure: an undefined or unreadable token is reported, not skipped", () => {
    const r = checkContrast(mergeTokens({}, { "--color-text-primary": "#000", "--color-background-surface": "oklch(0.9 0 0)" }), [{ fg: "--color-text-primary", bg: "--color-background-surface", min: 4.5 }]);
    expect(r.every((x) => !x.ok && /unsupported color value/.test(x.error ?? ""))).toBe(true);
    expect(checkContrast(mergeTokens({}, {}), [{ fg: "--x", bg: "--y", min: 1 }])[0]?.error).toContain("--x: not defined");
  });

  it("resolves light-dark(), pairs and var() references", () => {
    const t = mergeTokens({ "--a": "light-dark(#ffffff, #000000)", "--b": "var(--a)" }, { "--c": ["#111111", "#eeeeee"] });
    expect(resolveColor(t, "--b", "light")).toEqual([255, 255, 255, 1]);
    expect(resolveColor(t, "--b", "dark")).toEqual([0, 0, 0, 1]);
    expect(resolveColor(t, "--c", "dark")).toEqual([238, 238, 238, 1]);
    expect(resolveColor(mergeTokens({ "--x": "var(--y)", "--y": "var(--x)" }, {}), "--x", "light")).toContain("circular");
  });

  it("computes WCAG ratios (black on white 21:1, same color 1:1, alpha composited)", () => {
    expect(contrastRatio([0, 0, 0, 1], [255, 255, 255, 1])).toBeCloseTo(21, 5);
    expect(contrastRatio([119, 119, 119, 1], [119, 119, 119, 1])).toBeCloseTo(1, 5);
    expect(contrastRatio([0, 0, 0, 0], [255, 255, 255, 1])).toBeCloseTo(1, 5);
  });
});
