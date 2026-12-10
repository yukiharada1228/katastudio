// Runs every approach on its fixture, scores it against src/truth.ts and (with --write) writes results/measure.json.
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { extract, type Approach, type Extraction } from './extract.ts';
import { ELEMENTS, NON_ELEMENTS, TRANSITIONS } from './truth.ts';

const ROOT = resolve(import.meta.dirname, '..');
export const RUNS: readonly { approach: Approach; fixture: string }[] = [
  { approach: 'a-dir', fixture: 'a-dir' },
  { approach: 'b-union', fixture: 'b-union' },
  { approach: 'c-marker', fixture: 'c-marker' },
  { approach: 'c-marker-by-name', fixture: 'c-marker' },
  { approach: 'd-registry', fixture: 'd-registry' },
  { approach: 'e-koyuki', fixture: 'e-koyuki' },
];

export interface Score {
  readonly approach: Approach;
  readonly fixture: string;
  readonly typeErrors: number;
  /** element classified with its intended kind */
  readonly correct: readonly string[];
  /** element classified with another kind (`name:got≠want`) */
  readonly wrongKind: readonly string[];
  /** non-element classified as a domain element (over-detection) */
  readonly falsePositive: readonly string[];
  /** element not classified, but reported as an unclassified diagnostic (visible to the user) */
  readonly missedDiagnosed: readonly string[];
  /** element neither classified nor diagnosed (silent loss) */
  readonly missedSilent: readonly string[];
  /** non-element correctly left unclassified and listed as a diagnostic */
  readonly nonElementDiagnosed: readonly string[];
  readonly transitionsCorrect: number;
  readonly transitionsMissing: readonly string[];
  readonly transitionsExtra: readonly string[];
  readonly koyukiSteps: Readonly<Record<string, readonly string[]>>;
  readonly ioPairs: number;
  readonly extraction: Extraction;
}

export function score(approach: Approach, fixture: string): Score {
  const x = extract(approach, join(ROOT, 'fixtures', fixture));
  const got = new Map(x.elements.map((e) => [e.name, e.kind]));
  const diagnosed = new Set(x.diagnostics.filter((d) => d.code.startsWith('domain/unclassified/') || d.code === 'domain/unclassified').map((d) => d.name));
  const correct: string[] = [];
  const wrongKind: string[] = [];
  const missedDiagnosed: string[] = [];
  const missedSilent: string[] = [];
  for (const [name, want] of Object.entries(ELEMENTS)) {
    const k = got.get(name);
    if (k === want) correct.push(name);
    else if (k) wrongKind.push(`${name}:${k}≠${want}`);
    else if (diagnosed.has(name)) missedDiagnosed.push(name);
    else missedSilent.push(name);
  }
  const falsePositive = NON_ELEMENTS.filter((n) => got.has(n)).map((n) => `${n}:${got.get(n)}`);
  const nonElementDiagnosed = NON_ELEMENTS.filter((n) => !got.has(n) && diagnosed.has(n));
  const gotT = new Set(x.transitions.map((t) => `${t.operation}|${t.from}|${t.to}`));
  const koyukiSteps: Record<string, readonly string[]> = {};
  for (const e of x.elements) if (e.steps) koyukiSteps[e.name] = e.steps;
  return {
    approach,
    fixture,
    typeErrors: x.typeErrors,
    correct,
    wrongKind,
    falsePositive,
    missedDiagnosed,
    missedSilent,
    nonElementDiagnosed,
    transitionsCorrect: TRANSITIONS.filter((t) => gotT.has(t)).length,
    transitionsMissing: TRANSITIONS.filter((t) => !gotT.has(t)),
    transitionsExtra: [...gotT].filter((t) => !TRANSITIONS.includes(t)).sort(),
    koyukiSteps,
    ioPairs: x.io.length,
    extraction: x,
  };
}

export function measureAll(): Score[] {
  return RUNS.map((r) => score(r.approach, r.fixture));
}

if (process.argv[1] === import.meta.filename) {
  const scores = measureAll();
  const summary = scores.map((s) => ({
    approach: s.approach,
    typeErrors: s.typeErrors,
    correct: s.correct.length,
    wrongKind: s.wrongKind.length,
    falsePositive: s.falsePositive.length,
    missedDiagnosed: s.missedDiagnosed.length,
    missedSilent: s.missedSilent.length,
    nonElementDiagnosed: s.nonElementDiagnosed.length,
    transitions: `${s.transitionsCorrect}/${4}`,
    transitionsExtra: s.transitionsExtra.length,
  }));
  console.table(summary);
  for (const s of scores) console.log(s.approach, { wrongKind: s.wrongKind, falsePositive: s.falsePositive, missedDiagnosed: s.missedDiagnosed, missedSilent: s.missedSilent, transitionsMissing: s.transitionsMissing, koyukiSteps: s.koyukiSteps });
  if (process.argv.includes('--write')) {
    const out = {
      generatedBy: 'node src/measure.ts --write',
      node: process.version,
      truth: { elements: ELEMENTS, nonElements: NON_ELEMENTS, transitions: TRANSITIONS },
      summary,
      scores,
    };
    writeFileSync(join(ROOT, 'results', 'measure.json'), `${JSON.stringify(out, null, 2)}\n`);
  }
}
