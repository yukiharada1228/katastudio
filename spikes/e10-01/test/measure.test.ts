// Fixes the measured facts the E10-01 report and ADR-041 rely on. Runs the same code as `npm run measure`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { measure, SPIKE } from '../src/measure.ts';
import { extractionCost } from '../src/videoq-extraction.ts';

const m = measure() as Record<string, any>;
const VARIANTS = ['a-layer', 'a-layer-ctx', 'b-module', 'b-module-split', 'c-videoq', 'c-videoq-pub'];

test('the recorded results/measure.json equals a fresh run (deterministic, not hand-edited)', () => {
  const recorded = JSON.parse(readFileSync(join(SPIKE, 'results', 'measure.json'), 'utf8'));
  delete recorded.generatedBy;
  assert.deepEqual(recorded, JSON.parse(JSON.stringify(m)));
});

test('every fixture type-checks and passes its own rule set', () => {
  for (const v of VARIANTS) {
    assert.deepEqual(m[v].base.typecheckDiagnostics, [], v);
    assert.deepEqual(m[v].base.violations, [], v);
    assert.deepEqual(m[v].base.fileCycles, [], v);
  }
});

test('negative injections: which rule sets detect which violation (N01-N15)', () => {
  const detected = (v: string) => m[v].negatives.filter((n: any) => n.detected).map((n: any) => n.id);
  const all = Array.from({ length: 15 }, (_, i) => `N${String(i + 1).padStart(2, '0')}`);
  const except = (...ids: string[]) => all.filter((x) => !ids.includes(x));
  // first rule sets (written before the negatives)
  assert.deepEqual(detected('a-layer'), except('N13')); // adapters/infrastructure carry no context in A
  assert.deepEqual(detected('b-module'), except('N09')); // router and repository share adapters/ in B
  assert.deepEqual(detected('c-videoq'), except('N07', 'N13')); // no public entry; schema aggregate has no context
  // one revision pass per option (written after the negatives had been run)
  assert.deepEqual(detected('a-layer-ctx'), all); // schema per context, adapter file names spell the context
  assert.deepEqual(detected('b-module-split'), all); // router as its own element type
  assert.deepEqual(detected('c-videoq-pub'), except('N13')); // public = feature/port/schema; aggregate still has no context
  for (const v of VARIANTS) for (const n of m[v].negatives) assert.equal(n.typecheckDiagnostics, 0, `${v} ${n.id} must be valid TypeScript`);
});

test('screen -> procedure -> use-case -> port -> adapter -> table chains', () => {
  for (const v of ['a-layer', 'a-layer-ctx', 'b-module', 'b-module-split']) {
    assert.equal(m[v].chains.length, 3);
    for (const c of m[v].chains) {
      assert.equal(c.via, 'type', `${v} ${c.call}`);
      assert.equal(c.hops, 5, `${v} ${c.call}`);
    }
  }
  // VideoQ shape: procedure -> use-case is a string key (`ctx.call('booking.create')`); only a naming convention resolves it
  for (const c of [...m['c-videoq'].chains, ...m['c-videoq-pub'].chains]) {
    assert.equal(c.via, 'registry-convention', c.call);
    assert.equal(c.hops, 5, c.call);
  }
  // the consumer-owned PaymentPort is wired inline in the composition root, so no adapter is found for it (all options)
  for (const v of VARIANTS) assert.deepEqual(m[v].chains.find((c: any) => c.call === 'booking.confirm.mutate').portsWithoutAdapter, ['PaymentPort']);
});

test('scenarios: every after-state type-checks, passes the rules and keeps the chain extractable', () => {
  for (const v of VARIANTS)
    for (const [sid, s] of Object.entries<any>(m[v].scenarios)) {
      assert.deepEqual(s.typecheckDiagnostics, [], `${v} ${sid}`);
      assert.deepEqual(s.violations, [], `${v} ${sid}`);
      for (const c of s.chains) assert.equal(c.hops, 5, `${v} ${sid} ${c.call}`);
    }
  // [files, directories, files without a context, contexts touched (excluding <none>)] for S1, S2, S3
  const touched = (v: string) =>
    Object.values<any>(m[v].scenarios).map((s) => [s.filesTouched, s.directoriesTouched, s.filesWithoutContextTouched, s.contextsTouched.filter((c: string) => c !== '<none>').length]);
  assert.deepEqual(touched('a-layer'), [[8, 6, 2, 1], [6, 6, 3, 1], [13, 8, 6, 1]]);
  assert.deepEqual(touched('a-layer-ctx'), [[8, 6, 1, 1], [6, 6, 2, 1], [13, 8, 3, 1]]);
  assert.deepEqual(touched('b-module'), [[6, 5, 1, 1], [6, 6, 2, 1], [13, 6, 4, 1]]);
  assert.deepEqual(touched('c-videoq'), [[8, 8, 2, 1], [7, 7, 3, 1], [18, 14, 9, 1]]);
  // "areas" (first path segments) is definition-dependent (all of packages/modules is one area); recorded, not used
  const areas = (v: string) => Object.values<any>(m[v].scenarios).map((s) => s.areasTouched.length);
  assert.deepEqual([areas('a-layer'), areas('b-module'), areas('c-videoq')], [[6, 6, 7], [2, 3, 3], [3, 4, 4]]);
});

test('VideoQ extraction (E09-03 files re-placed under each option)', () => {
  const x = extractionCost() as Record<string, any>;
  assert.deepEqual([x['a-layer'].moved, x['a-layer'].rewrittenSpecifiers, x['a-layer'].verbatimLost], [20, 19, 4]);
  assert.deepEqual([x['b-module'].moved, x['b-module'].rewrittenSpecifiers, x['b-module'].verbatimLost], [22, 25, 4]);
  assert.deepEqual([x['c-videoq'].moved, x['c-videoq'].rewrittenSpecifiers, x['c-videoq'].verbatimLost], [0, 0, 0]);
});
