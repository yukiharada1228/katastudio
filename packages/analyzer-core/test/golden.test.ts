// Golden comparison helpers (E13-02-AT03; Test Plan Regression).
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCHEMA_VERSION } from '@katastudio/graph-contract';
import { describe, expect, it } from 'vitest';
import { GoldenMismatchError, checkGolden, diffLines, formatEnvelopeGolden, formatGolden, goldenUpdateRequested, normalizeForGolden } from '../src/index.ts';
import { tmpProject } from './helpers.ts';

const EMPTY_ENVELOPE = {
  schemaVersion: SCHEMA_VERSION,
  analyzerVersion: '@katastudio/analyzer-ts@0.0.0',
  revision: `sha256:${'0'.repeat(64)}`,
  verifiedRevision: null,
  status: 'complete',
  stale: false,
  coverage: { filesTotal: 0, filesAnalyzed: 0, filesFailed: 0, filesSkipped: 0 },
  files: [],
  nodes: [],
  edges: [],
  diagnostics: [],
};

describe('checkGolden', () => {
  it('AT03: output different from the golden fails and shows the difference', () => {
    const root = tmpProject({});
    const golden = join(root, 'out.golden.json');
    writeFileSync(golden, formatGolden({ edges: ['a -> b', 'b -> c'], status: 'complete' }));
    let error: unknown;
    try {
      checkGolden(formatGolden({ edges: ['a -> b', 'b -> d'], status: 'complete' }), golden);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(GoldenMismatchError);
    const message = (error as Error).message;
    expect(message).toContain(`golden mismatch: ${golden}`);
    expect(message).toContain('-    "b -> c"');
    expect(message).toContain('+    "b -> d"');
    expect(message).toMatch(/@@ -\d+,\d+ \+\d+,\d+ @@/);
    expect(message).toContain('UPDATE_GOLDEN=1');
    // the golden file is untouched by a failed comparison
    expect(readFileSync(golden, 'utf8')).toContain('b -> c');
  });

  it('passes on equal content, folding CRLF on either side', () => {
    const root = tmpProject({ 'g.json': '{\r\n  "a": 1\r\n}\r\n' });
    expect(checkGolden('{\n  "a": 1\n}\n', join(root, 'g.json'))).toBe('match');
  });

  it('fails on a missing golden file unless updating explicitly', () => {
    const root = tmpProject({});
    const golden = join(root, 'nested', 'new.golden.json');
    expect(() => checkGolden('x\n', golden)).toThrow(/golden file missing/);
    expect(existsSync(golden)).toBe(false);
    expect(checkGolden('x\n', golden, { update: true })).toBe('written');
    expect(readFileSync(golden, 'utf8')).toBe('x\n');
    expect(checkGolden('x\n', golden, { update: true })).toBe('match');
  });

  it('updates only on the explicit UPDATE_GOLDEN=1 and never in CI', () => {
    expect(goldenUpdateRequested({})).toBe(false);
    expect(goldenUpdateRequested({ UPDATE_GOLDEN: 'true' })).toBe(false);
    expect(goldenUpdateRequested({ UPDATE_GOLDEN: '1' })).toBe(true);
    expect(goldenUpdateRequested({ UPDATE_GOLDEN: '1', CI: 'false' })).toBe(true);
    expect(() => goldenUpdateRequested({ UPDATE_GOLDEN: '1', CI: 'true' })).toThrow(/not allowed in CI/);
  });
});

describe('diffLines', () => {
  it('returns an empty string for equal texts', () => {
    expect(diffLines('a\nb\n', 'a\r\nb\r\n')).toBe('');
  });

  it('prints unified hunks with context and line numbers', () => {
    const a = Array.from({ length: 20 }, (_, i) => `line ${i + 1}`).join('\n');
    const b = a.replace('line 5', 'line five').replace('line 18', 'line eighteen');
    expect(diffLines(a, b, { context: 1 })).toBe(
      [
        '--- expected',
        '+++ actual',
        '@@ -4,3 +4,3 @@',
        ' line 4',
        '-line 5',
        '+line five',
        ' line 6',
        '@@ -17,3 +17,3 @@',
        ' line 17',
        '-line 18',
        '+line eighteen',
        ' line 19',
        '',
      ].join('\n'),
    );
  });

  it('merges nearby changes into one hunk and shows insertions and deletions', () => {
    expect(diffLines('a\nb\nc\nd\n', 'a\nc\nd\ne\n')).toBe(['--- expected', '+++ actual', '@@ -1,5 +1,5 @@', ' a', '-b', ' c', ' d', '+e', ' ', ''].join('\n'));
  });

  it('still reports a difference for very large inputs', () => {
    const a = Array.from({ length: 3000 }, (_, i) => `x${i}`).join('\n');
    const b = Array.from({ length: 3000 }, (_, i) => `y${i}`).join('\n');
    const d = diffLines(a, b);
    expect(d).toContain('-x0');
    expect(d).toContain('+y2999');
  });
});

describe('formatGolden', () => {
  it('sorts keys, drops undefined, folds CRLF and replaces machine paths with <root>', () => {
    const root = '/home/runner/work/x';
    const text = formatGolden({ z: 1, a: { y: undefined, b: `${root}/src/a.ts`, c: 'C:\\work\\x\\a.ts' }, m: 'l1\r\nl2' }, { roots: [root, 'C:/work/x'] });
    expect(text).toBe('{\n  "a": {\n    "b": "<root>/src/a.ts",\n    "c": "C:\\\\work\\\\x\\\\a.ts"\n  },\n  "m": "l1\\nl2",\n  "z": 1\n}\n');
    expect(formatGolden({ c: 'C:\\work\\x\\a.ts' }, { roots: ['C:\\work\\x'] })).toContain('<root>');
    expect(normalizeForGolden([{ b: 1, a: 2 }])).toEqual([{ a: 2, b: 1 }]);
    expect(() => formatGolden({ n: Number.NaN })).toThrow(/finite/);
  });

  it('formats graph envelopes with the contract canonical form and rejects invalid ones', () => {
    const text = formatEnvelopeGolden(EMPTY_ENVELOPE);
    expect(text.startsWith(`{\n  "schemaVersion": ${SCHEMA_VERSION},\n`)).toBe(true);
    expect(() => formatEnvelopeGolden({ ...EMPTY_ENVELOPE, revision: 'abc' })).toThrow(/not a valid graph envelope/);
    expect(() => formatEnvelopeGolden({ ...EMPTY_ENVELOPE, x: 1 })).toThrow(/unknown-field/);
  });
});
