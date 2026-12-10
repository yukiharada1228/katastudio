// ADR-032 (3) and (13): the CSS entry has the contract form, and the built CSS keeps the layer order as the pages load
// it. Failure cases include a real Vite build of a page that does not import the CSS entry.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { CONTRACT_ORDER, checkBuiltDir, checkCssEntry, checkLayerOrder, layerScan } from "../scripts/check-css-layers.ts";

const PKG = join(import.meta.dirname, "..");
const ENTRY = readFileSync(join(PKG, "src/app.css"), "utf8");
const LAYER_LINE = `@layer ${CONTRACT_ORDER.join(", ")};`;
const tmp: string[] = [];
afterAll(() => {
  for (const d of tmp) rmSync(d, { recursive: true, force: true });
});

/** A build output folder with the given files. */
function site(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), "kata-css-layers-"));
  tmp.push(dir);
  for (const [f, text] of Object.entries(files)) {
    mkdirSync(join(dir, f, ".."), { recursive: true });
    writeFileSync(join(dir, f), text);
  }
  return dir;
}
const page = (...sheets: string[]) => `<!doctype html><html><head>${sheets.map((s) => `<link rel="stylesheet" href="${s}">`).join("")}</head><body></body></html>`;
const built = `@layer properties;@layer reset{a{}}@layer theme{:root{}}@layer base{b{}}@layer astryx-base{c{}}@layer astryx-theme{d{}}@layer components;@layer utilities{.flex{display:flex}}`;

describe("the CSS entry (ADR-032 (3))", () => {
  it("starter-ui's entry has the contract form", () => {
    expect(checkCssEntry(ENTRY)).toEqual([]);
    expect(ENTRY).toContain(LAYER_LINE);
  });

  it.each([
    ["layer line after the imports", ENTRY.replace(`${LAYER_LINE}\n`, "") + LAYER_LINE, "must come before every @import"],
    ["layer line in another order", ENTRY.replace(LAYER_LINE, "@layer theme, base, components, utilities, reset, astryx-base, astryx-theme;"), "the first statement must be"],
    ["bulk Tailwind import", `${LAYER_LINE}\n@import "tailwindcss";\n`, 'the bulk `@import "tailwindcss"`'],
    ["a missing import", ENTRY.replace('@import "@astryxdesign/core/reset.css";\n', ""), "imports must be, in order"],
    ["imports out of order", ENTRY.replace('@import "@astryxdesign/core/reset.css";\n', "").replace('@import "tailwindcss/utilities.css"', '@import "@astryxdesign/core/reset.css";\n@import "tailwindcss/utilities.css"'), "imports must be, in order"],
    ["a token redefined", `${ENTRY}\n:root { --color-accent: red; }\n`, "--color-accent: the entry must not redefine"],
    ["an internal variable redefined", `${ENTRY}\n@theme { --_ax-gap: 1px; }\n`, "--_ax-gap: the entry must not redefine"],
  ])("failure: %s", (_name, css, message) => {
    expect(checkCssEntry(css).join("\n")).toContain(message);
  });
});

describe("layer scan", () => {
  it("counts statements, blocks, import layers and conditional groups, not nested layers", () => {
    const css = `@layer a;@import "x.css" layer(b);@media (min-width:1px){@layer c{}}@layer d{@layer inner{}}.x{@layer e{}}/* @layer f; */`;
    expect(layerScan(css)).toEqual({ order: ["a", "b", "c", "d"], conditional: ["c"] });
  });

  it("accepts the contract order with Tailwind's leading properties layer, and rejects a swap", () => {
    expect(checkLayerOrder(built).ok).toBe(true);
    expect(checkLayerOrder(built.replace("@layer reset{a{}}", "").concat("@layer reset{}")).ok).toBe(false);
  });
});

describe("built output (ADR-032 (13))", () => {
  it("passes when the linked stylesheet declares the seven layers in order", () => {
    expect(checkBuiltDir(site({ "index.html": page("/assets/a.css"), "assets/a.css": built }))).toMatchObject({ ok: true, problems: [] });
  });

  it("judges the stylesheets in the order the page links them", () => {
    const split = { "assets/1.css": "@layer reset, theme, base;", "assets/2.css": "@layer astryx-base, astryx-theme, components, utilities;" };
    expect(checkBuiltDir(site({ "index.html": page("/assets/1.css", "/assets/2.css"), ...split })).ok).toBe(true);
    expect(checkBuiltDir(site({ "index.html": page("/assets/2.css", "/assets/1.css"), ...split })).ok).toBe(false);
  });

  it("failure: no page loads layered CSS (the CSS entry is not imported)", () => {
    const r = checkBuiltDir(site({ "index.html": page(), "assets/index.js": "console.log(1)" }));
    expect(r.ok).toBe(false);
    expect(r.problems.join("\n")).toContain("no page loads layered CSS (is the CSS entry imported?)");
  });

  it("failure: layered CSS that no page links, and a later sheet that declares a contract layer first", () => {
    expect(checkBuiltDir(site({ "index.html": page(), "assets/a.css": built })).problems.join("\n")).toContain("no page links");
    const late = checkBuiltDir(site({ "index.html": page("/assets/a.css"), "assets/a.css": "@layer reset, theme, base, astryx-base;", "assets/chunk.css": "@layer astryx-theme, components, utilities;" }));
    expect(late.ok).toBe(false);
    expect(late.problems.join("\n")).toContain("assets/chunk.css: loaded after the page's stylesheets but declares astryx-theme, components, utilities first");
  });

  it("failure: a real Vite build of a page without the CSS entry fails the check; with it, it passes", () => {
    const dir = mkdtempSync(join(PKG, ".test-build-"));
    tmp.push(dir);
    const build = (withEntry: boolean) => {
      writeFileSync(join(dir, "index.html"), `<!doctype html><html><body><div id="root"></div><script type="module" src="./main.tsx"></script></body></html>`);
      writeFileSync(
        join(dir, "main.tsx"),
        `${withEntry ? 'import "../src/app.css";\n' : ""}import { createRoot } from "react-dom/client";\nimport { WelcomePanel } from "../src/welcome-panel";\ncreateRoot(document.getElementById("root")!).render(<WelcomePanel title="t" lead="l" />);\n`,
      );
      const out = join(dir, "dist");
      const r = spawnSync(process.execPath, [join(PKG, "../../node_modules/vite/bin/vite.js"), "build", dir, "--outDir", out, "--emptyOutDir", "--logLevel", "error"], { cwd: PKG, encoding: "utf8" });
      expect(r.status, `${r.stdout}${r.stderr}`).toBe(0);
      return checkBuiltDir(out);
    };
    const without = build(false);
    expect(without.ok).toBe(false);
    expect(without.problems.join("\n")).toContain("no page loads layered CSS");
    expect(build(true)).toMatchObject({ ok: true, problems: [] });
  });
});
