// Golden comparison helpers (design §10.4: "golden JSONとグラフの差分試験で、同じ入力→同じ出力を保証する").
//
// - formatGolden / formatEnvelopeGolden turn a value into canonical text: object keys sorted by UTF-16 code units,
//   machine-specific absolute paths replaced by `<root>`, CRLF folded to LF, 2-space JSON with a final newline.
//   Graph envelopes go through graph-contract's validator and `serializeEnvelope`, so a golden graph is always a
//   valid envelope in the contract's canonical form.
// - checkGolden compares with the file and throws GoldenMismatchError carrying a unified diff.
// - Golden files are only written when the caller passes `update: true`, which tests derive from the explicit
//   UPDATE_GOLDEN=1 environment variable (`goldenUpdateRequested`). Updating is refused when CI is set.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { compareStrings, serializeEnvelope, validateEnvelope } from '@katastudio/graph-contract';

export interface GoldenFormatOptions {
  /** Absolute paths to replace with `<root>` (for example the fixture directory). Both `\` and `/` forms match. */
  roots?: readonly string[];
}

const toLf = (s: string): string => s.replace(/\r\n?/g, '\n');

function replaceRoots(s: string, roots: readonly string[]): string {
  let out = s;
  // longest first, so that a nested root is not cut by its parent
  for (const r of [...roots].sort((a, b) => b.length - a.length)) {
    if (!r) continue;
    for (const form of new Set([r, r.replace(/\\/g, '/')])) out = out.split(form).join('<root>');
  }
  return out;
}

/** Deep copy with sorted keys, `undefined` removed, roots replaced and line endings folded in every string. */
export function normalizeForGolden(value: unknown, options: GoldenFormatOptions = {}): unknown {
  const roots = options.roots ?? [];
  const walk = (v: unknown): unknown => {
    if (typeof v === 'string') return replaceRoots(toLf(v), roots);
    if (Array.isArray(v)) return v.map(walk);
    if (v !== null && typeof v === 'object') {
      const out: Record<string, unknown> = {};
      for (const k of Object.keys(v).sort(compareStrings)) {
        const x = (v as Record<string, unknown>)[k];
        if (x !== undefined) out[k] = walk(x);
      }
      return out;
    }
    if (typeof v === 'number' && !Number.isFinite(v)) throw new Error(`golden values must be finite numbers, got ${v}`);
    if (typeof v === 'bigint' || typeof v === 'function' || typeof v === 'symbol') throw new Error(`golden values must be JSON, got ${typeof v}`);
    return v;
  };
  return walk(value);
}

/** Canonical golden text of any JSON value. Arrays keep their order: sort them in the analyzer, not here. */
export function formatGolden(value: unknown, options: GoldenFormatOptions = {}): string {
  return `${JSON.stringify(normalizeForGolden(value, options), null, 2)}\n`;
}

/** Golden text of a graph envelope (any value; it is validated first), serialized in the contract's canonical form. */
export function formatEnvelopeGolden(envelope: unknown): string {
  const r = validateEnvelope(envelope);
  if (!r.ok) throw new Error(`not a valid graph envelope:\n${r.issues.map((i) => `  ${i.code} ${i.path.join('.')}: ${i.message}`).join('\n')}`);
  return serializeEnvelope(r.envelope);
}

export interface DiffOptions {
  /** Unchanged lines shown around each change (default 3). */
  context?: number;
  expectedLabel?: string;
  actualLabel?: string;
}

/** Above this many (lines x lines) the diff falls back to one block per differing region instead of an LCS. */
const LCS_CELL_LIMIT = 4_000_000;

type Op = { t: ' ' | '-' | '+'; line: string };

function lcsOps(a: readonly string[], b: readonly string[]): Op[] {
  const n = a.length, m = b.length;
  if (n * m > LCS_CELL_LIMIT) return [...a.map((line): Op => ({ t: '-', line })), ...b.map((line): Op => ({ t: '+', line }))];
  // dp[i][j] = LCS length of a[i..] and b[j..], stored row-major in one typed array
  const w = m + 1;
  const dp = new Uint32Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      dp[i * w + j] = a[i] === b[j] ? (dp[(i + 1) * w + j + 1] ?? 0) + 1 : Math.max(dp[(i + 1) * w + j] ?? 0, dp[i * w + j + 1] ?? 0);
  const ops: Op[] = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ t: ' ', line: a[i] as string });
      i++;
      j++;
    } else if ((dp[(i + 1) * w + j] ?? 0) >= (dp[i * w + j + 1] ?? 0)) ops.push({ t: '-', line: a[i++] as string });
    else ops.push({ t: '+', line: b[j++] as string });
  }
  while (i < n) ops.push({ t: '-', line: a[i++] as string });
  while (j < m) ops.push({ t: '+', line: b[j++] as string });
  return ops;
}

/**
 * Unified diff (`--- expected` / `+++ actual`, `@@ -l,n +l,n @@` hunks) of two texts, line endings folded.
 * Returns '' when they are equal.
 */
export function diffLines(expected: string, actual: string, options: DiffOptions = {}): string {
  const context = options.context ?? 3;
  const a = toLf(expected).split('\n');
  const b = toLf(actual).split('\n');
  // trim the common prefix and suffix so that the LCS only runs on the changed middle
  let pre = 0;
  while (pre < a.length && pre < b.length && a[pre] === b[pre]) pre++;
  let suf = 0;
  while (suf < a.length - pre && suf < b.length - pre && a[a.length - 1 - suf] === b[b.length - 1 - suf]) suf++;
  if (pre === a.length && pre === b.length) return '';
  const ops: Op[] = [
    ...a.slice(0, pre).map((line): Op => ({ t: ' ', line })),
    ...lcsOps(a.slice(pre, a.length - suf), b.slice(pre, b.length - suf)),
    ...a.slice(a.length - suf).map((line): Op => ({ t: ' ', line })),
  ];
  const out = [`--- ${options.expectedLabel ?? 'expected'}`, `+++ ${options.actualLabel ?? 'actual'}`];
  // line numbers (1-based) of each op in a and b
  const pos: { ai: number; bi: number }[] = [];
  let ai = 1, bi = 1;
  for (const op of ops) {
    pos.push({ ai, bi });
    if (op.t !== '+') ai++;
    if (op.t !== '-') bi++;
  }
  let k = 0;
  while (k < ops.length) {
    if (ops[k]?.t === ' ') {
      k++;
      continue;
    }
    const start = Math.max(0, k - context);
    let end = k;
    // extend the hunk while the next change is within 2*context unchanged lines
    for (;;) {
      while (end < ops.length && ops[end]?.t !== ' ') end++;
      let gap = end;
      while (gap < ops.length && ops[gap]?.t === ' ') gap++;
      if (gap < ops.length && gap - end <= 2 * context) end = gap;
      else break;
    }
    const stop = Math.min(ops.length, end + context);
    const hunk = ops.slice(start, stop);
    const p = pos[start] ?? { ai: 1, bi: 1 };
    const aCount = hunk.filter((o) => o.t !== '+').length;
    const bCount = hunk.filter((o) => o.t !== '-').length;
    out.push(`@@ -${aCount ? p.ai : p.ai - 1},${aCount} +${bCount ? p.bi : p.bi - 1},${bCount} @@`);
    for (const o of hunk) out.push(`${o.t}${o.line}`);
    k = stop;
  }
  return `${out.join('\n')}\n`;
}

export const UPDATE_GOLDEN_ENV = 'UPDATE_GOLDEN';

/** True only for the explicit UPDATE_GOLDEN=1. Refuses (throws) when it is combined with CI=true/1. */
export function goldenUpdateRequested(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  if (env[UPDATE_GOLDEN_ENV] !== '1') return false;
  const ci = env['CI'];
  if (ci && ci !== '0' && ci.toLowerCase() !== 'false') throw new Error(`${UPDATE_GOLDEN_ENV}=1 is not allowed in CI: golden files are updated locally and the diff is reviewed`);
  return true;
}

export class GoldenMismatchError extends Error {
  readonly goldenPath: string;
  readonly diff: string;
  constructor(goldenPath: string, diff: string) {
    super(
      `golden mismatch: ${goldenPath}\n${diff}\nIf the change is intended, run the test with ${UPDATE_GOLDEN_ENV}=1 (locally, never in CI), review the diff of the golden file and commit it.`,
    );
    this.name = 'GoldenMismatchError';
    this.goldenPath = goldenPath;
    this.diff = diff;
  }
}

export interface CheckGoldenOptions extends DiffOptions {
  /** Write the golden file instead of comparing. Pass `goldenUpdateRequested()`; never a constant `true`. */
  update?: boolean;
}

/**
 * Compares `actual` with the golden file. Missing or different files throw unless `update` is true, in which case
 * the file is (re)written. Line endings are folded on both sides (a Windows checkout with CRLF still matches).
 */
export function checkGolden(actual: string, goldenPath: string, options: CheckGoldenOptions = {}): 'match' | 'written' {
  const value = toLf(actual);
  if (options.update) {
    if (existsSync(goldenPath) && toLf(readFileSync(goldenPath, 'utf8')) === value) return 'match';
    mkdirSync(dirname(goldenPath), { recursive: true });
    writeFileSync(goldenPath, value);
    return 'written';
  }
  if (!existsSync(goldenPath))
    throw new Error(`golden file missing: ${goldenPath} (run the test with ${UPDATE_GOLDEN_ENV}=1 locally to create it, then review and commit it)`);
  const expected = toLf(readFileSync(goldenPath, 'utf8'));
  if (expected === value) return 'match';
  throw new GoldenMismatchError(goldenPath, diffLines(expected, value, { expectedLabel: options.expectedLabel ?? `golden ${goldenPath}`, actualLabel: options.actualLabel ?? 'actual', ...(options.context !== undefined ? { context: options.context } : {}) }));
}
