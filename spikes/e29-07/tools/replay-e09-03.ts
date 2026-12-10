// Replays the ADR-019 sql-form rules over the 90 sql occurrences that E09-03 classified by hand
// (spikes/e09-03/results/sql-classification.json). VideoQ is not type-checked here, so the kind of each
// interpolation is a TEXTUAL GUESS (see guessKind); the result is an estimate of the rewrite impact.
// usage: node tools/replay-e09-03.ts [--write]
import fs from 'node:fs';
import path from 'node:path';
import { classifySqlTemplate, type InterpolationKind } from '../src/sql-form.ts';

const here = path.dirname(new URL(import.meta.url).pathname);
const SRC = path.join(here, '../../e09-03/results/sql-classification.json');
const OUT = path.join(here, '../results/e09-03-replay.json');

interface Occ { file: string; line: number; kind: string; text: string; class: string; note: string }

/** split sql`...` text into literal parts and interpolation expressions (handles nested templates) */
export function splitTemplate(text: string): { parts: string[]; exprs: string[] } | null {
  const start = text.indexOf('`');
  if (start < 0) return null;
  const parts: string[] = [];
  const exprs: string[] = [];
  let cur = '';
  let i = start + 1;
  while (i < text.length) {
    const c = text[i]!;
    if (c === '`') { parts.push(cur); return { parts, exprs }; }
    if (c === '$' && text[i + 1] === '{') {
      parts.push(cur);
      cur = '';
      let depth = 1;
      let j = i + 2;
      let inTpl = 0;
      while (j < text.length && depth > 0) {
        const d = text[j]!;
        if (d === '`') inTpl = inTpl ? inTpl - 1 : inTpl + 1;
        else if (!inTpl && d === '{') depth++;
        else if (!inTpl && d === '}') depth--;
        j++;
      }
      if (depth !== 0) return null;
      exprs.push(text.slice(i + 2, j - 1).trim());
      i = j;
      continue;
    }
    cur += c;
    i++;
  }
  return null; // truncated
}

/** GUESS: member path without call = column (or a value object field); sql/SQL helpers = sql; else primitive */
export function guessKind(expr: string, note: string): InterpolationKind {
  if (/^sql[`.<]/.test(expr) || /\bis\(.*SQL\)/.test(expr)) return 'sql';
  if (/already SQL|SQLWrapper|alias an arbitrary projection|part of the IN list|wrapper only/.test(note)) return 'sql';
  if (/^db\b|\.select\(/.test(expr)) return 'other';
  if (/bound value/.test(note)) return 'primitive';
  if (/^[A-Za-z_]\w*\.[A-Za-z_]\w*$/.test(expr)) return 'column';
  return 'primitive';
}

export function replay(): unknown {
  const data = JSON.parse(fs.readFileSync(SRC, 'utf8')) as { manual: { occurrences: Occ[] } };
  const rows = data.manual.occurrences.map((o) => {
    if (o.kind !== 'tag') return { ...pick(o), verdict: 'helper', rules: [o.kind.replace('helper:', 'sql.')] };
    const split = splitTemplate(o.text);
    if (!split) return { ...pick(o), verdict: 'not-replayed (text truncated at 160 chars)', rules: [] };
    const kinds = split.exprs.map((e) => guessKind(e, o.note));
    const res = classifySqlTemplate(split.parts, kinds, { rawParts: split.parts });
    return { ...pick(o), kinds, verdict: res.form ? `allowed-${res.form}` : 'rejected', rules: [...new Set(res.issues.map((x) => x.ruleId))] };
  });
  const matrix: Record<string, Record<string, number>> = {};
  for (const r of rows) {
    const v = r.verdict.startsWith('rejected') ? `rejected:${r.rules.join('+')}` : r.verdict;
    (matrix[r.class] ??= {})[v] = (matrix[r.class]![v] ?? 0) + 1;
  }
  return {
    source: 'spikes/e09-03/results/sql-classification.json (videoq@65e242ef, 90 occurrences)',
    caveat: 'interpolation kinds are a textual guess (tools/replay-e09-03.ts guessKind), not type information',
    matrix,
    rows,
  };
}

function pick(o: Occ) { return { file: o.file, line: o.line, class: o.class, text: o.text, note: o.note }; }

if (import.meta.main) {
  const out = `${JSON.stringify(replay(), null, 1)}\n`;
  if (process.argv.includes('--write')) fs.writeFileSync(OUT, out);
  else process.stdout.write(out);
}
