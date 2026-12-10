// CSS layer order check (ADR-032 (3) and (13), docs/design-system/astryx-contract.md section 3).
//
//   node scripts/check-css-layers.ts --entry <css entry>   the source entry has the contract form
//   node scripts/check-css-layers.ts <build dir>...        built CSS keeps the contract order, as the pages load it
//
// Exit 1 on a failure, with the reason. Both checks are static (no browser): the built check reads every HTML page
// of the folder, joins the stylesheets it links in document order and takes the top-level cascade layers in order
// of first appearance (a leading `properties` layer that Tailwind adds is ignored). The stylesheets a page links
// must declare all seven contract layers in order; a stylesheet loaded later (code splitting) cannot move a layer
// that is already declared, but it fails the check when it declares a contract layer the linked ones lack. Layered
// CSS that no page links fails too (its load order is unknown), and so does a build with no layered CSS at all
// (the app did not load its CSS entry). Styles a script inserts at run time are not covered.
//
// Source: packages/starter-ui of KataStudio (MIT), after the reference implementation of spike E39-06
// (spikes/e39-06/lib.mjs). The generated app has a copy at scripts/check-css-layers.ts.
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

/** The contract order of the top-level cascade layers. */
export const CONTRACT_ORDER = ["reset", "theme", "base", "astryx-base", "astryx-theme", "components", "utilities"] as const;

/** The CSS entry's first statement and its imports, in this order (fonts.css is optional, right after the layer line). */
export const ENTRY_LAYER_LINE = `@layer ${CONTRACT_ORDER.join(", ")};`;
export const ENTRY_IMPORTS = [
  '"tailwindcss/theme.css" layer(theme)',
  '"tailwindcss/preflight.css" layer(base)',
  '"@astryxdesign/core/reset.css"',
  '"@astryxdesign/core/astryx.css"',
  '"@astryxdesign/theme-neutral/theme.css"',
  '"@astryxdesign/core/tailwind-theme.css"',
  '"tailwindcss/utilities.css" layer(utilities)',
] as const;
const FONTS_IMPORT = '"@astryxdesign/theme-neutral/fonts.css"';

// Conditional group rules: a `@layer` inside them still names a top-level layer and fixes its place (CSS Cascade 5).
const CONDITIONAL = /^@(media|supports|container)\b/i;

export interface LayerScan {
  /** Top-level layer names in order of first appearance. */
  readonly order: string[];
  /** Names whose first appearance was inside @media, @supports or @container. */
  readonly conditional: string[];
}

/**
 * Top-level cascade layer names in order of first appearance. A layer is top-level when every block around it is a
 * conditional group rule; a `@layer` inside another `@layer` block (a nested layer) or inside a style rule is left
 * out. Layer statements, layer blocks and `@import ... layer(name)` all count.
 */
export function layerScan(css: string): LayerScan {
  const order: string[] = [];
  const conditional: string[] = [];
  const stack: ("cond" | "layer" | "other")[] = [];
  let start = 0;
  const topLevel = () => stack.every((k) => k === "cond");
  const preludeAt = (i: number) => css.slice(start, i).replace(/\/\*[\s\S]*?\*\//g, "").trim();
  const add = (names: string[]) => {
    for (const raw of names) {
      const n = raw.trim();
      if (n && !order.includes(n)) {
        order.push(n);
        if (stack.length) conditional.push(n);
      }
    }
  };
  for (let i = 0; i < css.length; i++) {
    const c = css[i];
    if (c === '"' || c === "'") {
      const j = css.indexOf(c, i + 1);
      i = j < 0 ? css.length : j;
      continue;
    }
    if (c === "/" && css[i + 1] === "*") {
      const j = css.indexOf("*/", i + 2);
      i = j < 0 ? css.length : j + 1;
      continue;
    }
    if (c === "{") {
      const prelude = preludeAt(i);
      if (/^@layer\b/i.test(prelude)) {
        if (topLevel()) add(prelude.replace(/^@layer/i, "").split(","));
        stack.push("layer");
      } else stack.push(CONDITIONAL.test(prelude) ? "cond" : "other");
      start = i + 1;
    } else if (c === "}") {
      stack.pop();
      start = i + 1;
    } else if (c === ";") {
      const prelude = preludeAt(i);
      if (topLevel()) {
        if (/^@layer\b/i.test(prelude)) add(prelude.replace(/^@layer/i, "").split(","));
        else if (/^@import\b/i.test(prelude)) {
          const m = /\blayer\(\s*([^)]+?)\s*\)/i.exec(prelude);
          if (m?.[1]) add([m[1]]);
        }
      }
      start = i + 1;
    }
  }
  return { order, conditional };
}

/** Whether the CSS declares the seven contract layers in the contract order (other layers and `properties` aside). */
export function checkLayerOrder(css: string): LayerScan & { ok: boolean } {
  const scan = layerScan(css);
  const contract: readonly string[] = CONTRACT_ORDER;
  const relevant = scan.order.filter((n) => contract.includes(n));
  const ok = relevant.length === CONTRACT_ORDER.length && relevant.every((n, i) => n === CONTRACT_ORDER[i]);
  return { ...scan, ok };
}

const listFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });

/** The local stylesheets an HTML page links, in document order. */
function linkedSheets(dir: string, html: string): string[] {
  const text = readFileSync(html, "utf8");
  const out: string[] = [];
  for (const m of text.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\brel\s*=\s*["']?stylesheet/i.test(tag)) continue;
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href || /^[a-z]+:|^\/\//i.test(href)) continue;
    const p = href.startsWith("/") ? join(dir, href) : join(html, "..", href);
    if (existsSync(p)) out.push(p);
  }
  return out;
}

export interface PageResult extends LayerScan {
  readonly page: string;
  readonly sheets: string[];
  readonly ok: boolean;
}

export interface BuiltDirResult {
  readonly ok: boolean;
  readonly pages: PageResult[];
  readonly problems: string[];
}

/** Checks a build output folder the way its pages load the CSS. */
export function checkBuiltDir(dir: string): BuiltDirResult {
  const problems: string[] = [];
  if (!existsSync(dir) || !statSync(dir).isDirectory()) return { ok: false, pages: [], problems: [`${dir}: not a folder (build first)`] };
  const all = listFiles(dir);
  const pages = readdirSync(dir).filter((f) => f.endsWith(".html")).map((f) => join(dir, f));
  const layered = all.filter((f) => f.endsWith(".css")).filter((f) => readFileSync(f, "utf8").includes("@layer"));
  const results: PageResult[] = [];
  const linkedAny = new Set<string>();
  for (const page of pages) {
    const sheets = linkedSheets(dir, page);
    const css = sheets.map((f) => readFileSync(f, "utf8"));
    if (!css.some((c) => c.includes("@layer"))) continue;
    for (const s of sheets) linkedAny.add(s);
    const r = checkLayerOrder(css.join("\n"));
    results.push({ page: relative(dir, page), sheets: sheets.map((s) => relative(dir, s)), ...r });
    if (!r.ok) problems.push(`${relative(dir, page)}: layer order ${r.order.join(" > ") || "(none)"}, expected ${CONTRACT_ORDER.join(" > ")}`);
  }
  const contract: readonly string[] = CONTRACT_ORDER;
  const declaredUpFront = new Set(results.flatMap((r) => r.order));
  for (const f of layered.filter((x) => !linkedAny.has(x))) {
    const late = layerScan(readFileSync(f, "utf8")).order.filter((n) => contract.includes(n) && !declaredUpFront.has(n));
    if (late.length) problems.push(`${relative(dir, f)}: loaded after the page's stylesheets but declares ${late.join(", ")} first`);
  }
  if (results.length === 0)
    problems.push(layered.length > 0 ? `${dir}: layered CSS that no page links (load order unknown)` : `${dir}: no page loads layered CSS (is the CSS entry imported?)`);
  return { ok: problems.length === 0, pages: results, problems };
}

const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");
// Token names of the design system that the app must not redefine (contract section 3, rule 4), and its internals.
const RESERVED_PROPERTY = /(?:^|[{;])\s*(--_[\w-]*|--(?:color|spacing|radius|font|text|shadow|size|border|focus|duration|ease)-[\w-]*)\s*:/m;

/** Checks the source CSS entry: the layer line first, the split imports in order, no bulk import, no token redefinition. */
export function checkCssEntry(css: string): string[] {
  const problems: string[] = [];
  const source = stripComments(css);
  const statements = source
    .split(/;|\{|\}/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (statements[0] !== ENTRY_LAYER_LINE.slice(0, -1)) problems.push(`the first statement must be \`${ENTRY_LAYER_LINE}\``);
  const imports = statements.filter((s) => s.startsWith("@import")).map((s) => s.replace(/^@import\s+/, "").replace(/'/g, '"').replace(/\s+/g, " "));
  const expected = imports[0] === FONTS_IMPORT ? [FONTS_IMPORT, ...ENTRY_IMPORTS] : [...ENTRY_IMPORTS];
  if (imports.length !== expected.length || imports.some((s, i) => s !== expected[i]))
    problems.push(`imports must be, in order: ${expected.join(", ")} (found: ${imports.join(", ") || "none"})`);
  if (/@import\s+["']tailwindcss["']/.test(source)) problems.push('the bulk `@import "tailwindcss"` cannot declare the layer order; use the split imports');
  const firstLayer = statements.findIndex((s) => s.startsWith("@layer"));
  const firstImport = statements.findIndex((s) => s.startsWith("@import"));
  if (firstImport >= 0 && (firstLayer < 0 || firstLayer > firstImport)) problems.push("the @layer line must come before every @import");
  const reserved = RESERVED_PROPERTY.exec(source);
  if (reserved) problems.push(`${reserved[1] ?? ""}: the entry must not redefine the design system's tokens or internal variables (change design-tokens.ts)`);
  return problems;
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  let failed = false;
  if (args[0] === "--entry") {
    for (const file of args.slice(1)) {
      const problems = existsSync(file) ? checkCssEntry(readFileSync(file, "utf8")) : [`${file}: not found`];
      for (const p of problems) console.error(`FAIL ${file}: ${p}`);
      if (problems.length) failed = true;
      else console.log(`ok   ${file}: contract CSS entry`);
    }
  } else if (args.length > 0) {
    for (const dir of args) {
      const r = checkBuiltDir(dir);
      for (const p of r.pages.filter((x) => x.ok)) console.log(`ok   ${dir}/${p.page} [${p.sheets.join(", ")}]: ${p.order.join(" > ")}`);
      for (const p of r.problems) console.error(`FAIL ${p}`);
      if (!r.ok) failed = true;
    }
  } else {
    console.error("usage: node scripts/check-css-layers.ts --entry <css>... | <build dir>...");
    process.exit(2);
  }
  process.exit(failed ? 1 : 0);
}
