// Shared helpers for the E13-03 extractors. Output is normalized so that the three engines can be diffed.
import { existsSync, lstatSync, mkdirSync, readdirSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SPIKE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Emulates the npm workspace link for @app/domain (node_modules is not committed). */
export function ensureWorkspaceLink(root) {
  const linkDir = join(root, 'node_modules', '@app');
  const link = join(linkDir, 'domain');
  const pkg = join(root, 'packages', 'domain');
  if (!existsSync(pkg)) return;
  mkdirSync(linkDir, { recursive: true });
  try {
    lstatSync(link);
  } catch {
    symlinkSync(relative(linkDir, pkg), link, 'dir');
  }
}

/**
 * Puts a `typescript` package into the target project's node_modules that throws when loaded.
 * Limited check: the engines import `typescript` from spikes/e13-03/lib, and Node resolves that upward from lib/, so
 * fixture/node_modules is never on the lookup path and this check cannot fail by construction. It only guards against
 * a resolver that starts from the analyzed project (e.g. `createRequire(root)`). The real C6 test, with the analyzer
 * installed as a dependency of the app next to the app's own TypeScript and `overrides`, is check-isolation.mjs.
 */
export function ensurePoisonTypescript(root) {
  const dir = join(root, 'node_modules', 'typescript');
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'typescript', version: '0.0.0-poison', main: 'index.js', type: 'commonjs' }) + '\n');
  writeFileSync(join(dir, 'index.js'), "throw new Error('analyzer loaded the target project typescript');\n");
}

/** Lists .ts/.tsx files under root (excluding node_modules), sorted by code unit order for determinism. */
export function listSourceFiles(root) {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.name === 'node_modules') continue;
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name) && !e.name.endsWith('.d.ts')) out.push(p);
    }
  };
  walk(root);
  return out.map((p) => realpathSync(p)).sort(cmp);
}

export const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** Root-relative POSIX path, or an external marker for files outside the project (never an absolute path). */
export function rel(root, file) {
  if (!file) return null;
  const real = (() => {
    try {
      return realpathSync(file);
    } catch {
      return file;
    }
  })();
  const r = relative(realpathSync(root), real).split(sep).join('/');
  if (r.includes('node_modules/')) {
    const m = /node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(r.slice(r.lastIndexOf('node_modules/')));
    return `external:${m ? m[1] : r}`;
  }
  if (r.startsWith('..')) return 'external:?';
  return r;
}

/** Package name of a bare specifier: `drizzle-orm/sqlite-core` -> `drizzle-orm`, `@trpc/client` -> `@trpc/client`. */
export function packageOf(spec) {
  const parts = spec.split('/');
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
}

const keyOf = (o) => JSON.stringify(o);

/** Sorts every array in the result by a stable key so that output order never depends on traversal order. */
export function normalize(result) {
  const sortArr = (arr) => [...new Map(arr.map((x) => [keyOf(x), x])).values()].sort((a, b) => cmp(keyOf(a), keyOf(b)));
  const out = {};
  for (const k of Object.keys(result).sort()) {
    const v = result[k];
    out[k] = Array.isArray(v) ? sortArr(v) : v;
  }
  return out;
}
