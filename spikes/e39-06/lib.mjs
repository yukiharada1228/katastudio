// Shared helpers for the E39-06 measurement scripts.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

// Conditional group rules: a `@layer` inside them still names a top-level cascade layer and fixes its place in
// the layer order (CSS Cascade 5), whether or not the condition holds now.
const CONDITIONAL = /^@(media|supports|container)\b/i;

// Top-level cascade layer names in order of first appearance. A layer is top-level when every block around it
// is a conditional group rule (@media, @supports, @container); a `@layer` inside another `@layer` block names a
// nested layer (`outer.inner`) and is left out, as is a `@layer` inside a style rule. Layer statements, layer
// blocks and `@import ... layer(name)` all count. Later layers win.
// Returns the names; `conditional` lists names whose first appearance was inside a conditional group rule.
export function layerScan(css) {
  const order = [];
  const conditional = [];
  const stack = []; // 'cond' | 'layer' | 'other'
  let start = 0; // start of the current prelude
  const topLevel = () => stack.every((k) => k === 'cond');
  const preludeAt = (i) => css.slice(start, i).replace(/\/\*[\s\S]*?\*\//g, '').trim();
  const add = (names) => {
    for (let n of names) {
      n = n.trim();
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
    if (c === '/' && css[i + 1] === '*') {
      const j = css.indexOf('*/', i + 2);
      i = j < 0 ? css.length : j + 1;
      continue;
    }
    if (c === '{') {
      const prelude = preludeAt(i);
      if (/^@layer\b/i.test(prelude)) {
        if (topLevel()) add(prelude.replace(/^@layer/i, '').split(','));
        stack.push('layer');
      } else stack.push(CONDITIONAL.test(prelude) ? 'cond' : 'other');
      start = i + 1;
    } else if (c === '}') {
      stack.pop();
      start = i + 1;
    } else if (c === ';') {
      const prelude = preludeAt(i);
      if (topLevel()) {
        if (/^@layer\b/i.test(prelude)) add(prelude.replace(/^@layer/i, '').split(','));
        else if (/^@import\b/i.test(prelude)) {
          const m = /\blayer\(\s*([^)]+?)\s*\)/i.exec(prelude);
          if (m) add([m[1]]);
        }
      }
      start = i + 1;
    }
  }
  return { order, conditional };
}

export const layerOrder = (css) => layerScan(css).order;

// The contract order (docs/design-system/astryx-contract.md section 3). Tailwind may add `properties`
// (its @property fallback layer) in front; it holds only custom-property defaults.
export const CONTRACT_ORDER = ['reset', 'theme', 'base', 'astryx-base', 'astryx-theme', 'components', 'utilities'];

// Static check usable in CI: the CSS keeps the contract order (ignoring a leading `properties`).
export function checkLayerOrder(css) {
  const { order, conditional } = layerScan(css);
  const relevant = order.filter((n) => n !== 'properties').filter((n) => CONTRACT_ORDER.includes(n));
  const ok = relevant.length === CONTRACT_ORDER.length && relevant.every((n, i) => n === CONTRACT_ORDER[i]);
  return { ok, order, conditional };
}

const listFiles = (dir) =>
  readdirSync(dir).flatMap((e) => {
    const p = join(dir, e);
    return statSync(p).isDirectory() ? listFiles(p) : [p];
  });

// The stylesheets an HTML page links, in document order (paths inside `dir`).
function linkedSheets(dir, html) {
  const text = readFileSync(html, 'utf8');
  const out = [];
  for (const m of text.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    if (!/\brel\s*=\s*["']?stylesheet/i.test(tag)) continue;
    const href = /\bhref\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href || /^[a-z]+:|^\/\//i.test(href)) continue; // external sheets are out of scope
    const p = href.startsWith('/') ? join(dir, href) : join(html, '..', href);
    if (existsSync(p)) out.push(p);
  }
  return out;
}

// Check a build output folder the way a page loads it. For each top-level HTML page, the stylesheets it links
// are joined in document order (that is the order the browser sees them). Those linked sheets alone must give
// the full contract order: CSS loaded later (code-split chunks, sheets a script injects) can add layers but
// can never move a layer that is already declared, so with the full order fixed up front no later sheet can
// break it. A later sheet that declares a contract layer the linked sheets lack fails the check. A folder
// with layered CSS that no page links fails too (its load order is unknown).
export function checkBuiltDir(dir) {
  const all = listFiles(dir);
  const pages = readdirSync(dir).filter((f) => f.endsWith('.html')).map((f) => join(dir, f));
  const layered = all.filter((f) => f.endsWith('.css')).filter((f) => readFileSync(f, 'utf8').includes('@layer'));
  const results = [];
  const linkedAny = new Set();
  for (const page of pages) {
    const sheets = linkedSheets(dir, page);
    const css = sheets.map((f) => readFileSync(f, 'utf8'));
    if (!css.some((c) => c.includes('@layer'))) continue;
    sheets.forEach((s) => linkedAny.add(s));
    const r = checkLayerOrder(css.join('\n'));
    results.push({ page: relative(dir, page), sheets: sheets.map((s) => relative(dir, s)), ...r });
  }
  const later = layered.filter((f) => !linkedAny.has(f)).map((f) => {
    const { order } = layerScan(readFileSync(f, 'utf8'));
    return { sheet: relative(dir, f), contractLayers: order.filter((n) => CONTRACT_ORDER.includes(n)) };
  });
  const declaredUpFront = new Set(results.flatMap((r) => r.order));
  const laterProblems = later.filter((l) => l.contractLayers.some((n) => !declaredUpFront.has(n)));
  const ok = results.length > 0 && results.every((r) => r.ok) && laterProblems.length === 0;
  return { ok, pages: results, laterSheets: later, laterProblems, unlinkedLayeredCss: results.length === 0 && layered.length > 0 };
}
