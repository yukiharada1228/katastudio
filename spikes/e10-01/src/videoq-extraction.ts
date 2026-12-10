// Re-places the VideoQ-derived files of the E09-03 extraction (spikes/e09-03/app) under each option and counts
// what would have to change: moved files and import specifiers that would need rewriting. A copied file whose
// import specifiers change is no longer byte-identical to the VideoQ source, so its `verbatim` provenance
// (sha256 match recorded by spikes/e09-03/tools/provenance.py, ADR-005 condition (1)) becomes `split`.
//   node src/videoq-extraction.ts
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { SPIKE } from './measure.ts';

const APP = join(SPIKE, '..', 'e09-03', 'app');
const PROV = join(SPIKE, '..', 'e09-03', 'PROVENANCE.json');
const PKG_ALIAS: Record<string, string> = { '@videoq/trpc': 'packages/trpc/src/index.ts' };

interface Mapping {
  readonly files: Record<string, Record<string, string>>;
  readonly newFiles: Record<string, Record<string, string>>;
}

const resolveRel = (from: string, spec: string): string | null => {
  const base = posix.normalize(posix.join(posix.dirname(from), spec));
  for (const c of [`${base}.ts`, `${base}/index.ts`, base]) if (existsSync(join(APP, c))) return c;
  return null;
};

const specifiers = (text: string) => [...text.matchAll(/(?:from|import)\s*\(?\s*["']([^"']+)["']/g)].map((m) => m[1]!);

export function extractionCost() {
  const prov = JSON.parse(readFileSync(PROV, 'utf8')) as { files: { path: string; mode: string }[] };
  const mapping = JSON.parse(readFileSync(join(SPIKE, 'mapping', 'e09-03-paths.json'), 'utf8')) as Mapping;
  const mode = new Map(prov.files.map((f) => [f.path.replace(/^app\//, ''), f.mode]));
  const derived = [...mode].filter(([, m]) => m === 'verbatim' || m === 'split').map(([p]) => p).sort();
  const out: Record<string, unknown> = {};
  for (const option of ['a-layer', 'b-module', 'c-videoq']) {
    const where = (p: string) => (option === 'c-videoq' ? p : (mapping.files[p]?.[option] ?? mapping.newFiles[p]?.[option] ?? p));
    let moved = 0;
    let rewrites = 0;
    const verbatimKept: string[] = [];
    const verbatimLost: string[] = [];
    const perFile: Record<string, { to: string; rewrittenSpecifiers: string[] }> = {};
    for (const p of derived) {
      const to = where(p);
      if (to !== p) moved++;
      const text = readFileSync(join(APP, p), 'utf8');
      const changed: string[] = [];
      for (const spec of specifiers(text)) {
        const target = spec.startsWith('.') ? resolveRel(p, spec) : (PKG_ALIAS[spec] ?? null);
        if (!target) continue; // external package
        const newTarget = where(target);
        if (spec.startsWith('.')) {
          let s = posix.relative(posix.dirname(to), newTarget.replace(/(\/index)?\.ts$/, ''));
          if (!s.startsWith('.')) s = `./${s}`;
          if (s !== spec) changed.push(`${spec} -> ${s}`);
        } else if (newTarget !== target) changed.push(`${spec} -> (${newTarget})`);
      }
      rewrites += changed.length;
      if (mode.get(p) === 'verbatim') (changed.length === 0 ? verbatimKept : verbatimLost).push(p);
      perFile[p] = { to, rewrittenSpecifiers: changed };
    }
    out[option] = {
      derivedFiles: derived.length,
      moved,
      filesWithRewrittenImports: Object.values(perFile).filter((f) => f.rewrittenSpecifiers.length > 0).length,
      rewrittenSpecifiers: rewrites,
      verbatimKept: verbatimKept.length,
      verbatimLost: verbatimLost.length,
      verbatimLostFiles: verbatimLost,
      perFile,
    };
  }
  return { source: 'spikes/e09-03/app (videoq@65e242ef, E09-03)', mapping: 'spikes/e10-01/mapping/e09-03-paths.json', ...out };
}

if (import.meta.main) process.stdout.write(`${JSON.stringify(extractionCost(), null, 2)}\n`);
