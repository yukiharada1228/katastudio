import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { koyukiFacts } from '../src/koyuki-facts.ts';
import { measureAll, measureTransitionEdges } from '../src/measure.ts';

const ROOT = resolve(import.meta.dirname, '..');
const scores = measureAll();
const by = (a: string) => scores.find((s) => s.approach === a)!;

test('every fixture type-checks with TS 6 (0 errors)', () => {
  for (const s of scores) assert.equal(s.typeErrors, 0, s.approach);
});

test('output is deterministic and matches the committed results/measure.json', () => {
  const again = measureAll();
  assert.deepEqual(JSON.parse(JSON.stringify(again)), JSON.parse(JSON.stringify(scores)));
  const committed = JSON.parse(readFileSync(join(ROOT, 'results', 'measure.json'), 'utf8'));
  assert.deepEqual(committed.scores, JSON.parse(JSON.stringify(scores)));
  assert.deepEqual(committed.transitionEdges, JSON.parse(JSON.stringify(measureTransitionEdges())));
});

test('no approach loses an element silently', () => {
  for (const s of scores) assert.deepEqual(s.missedSilent, [], s.approach);
});

test('type markers resolved by declaration identity: 0 over-detections, 0 wrong kinds, all 4 transitions', () => {
  const s = by('c-marker');
  assert.deepEqual(s.falsePositive, []);
  assert.deepEqual(s.wrongKind, []);
  assert.equal(s.transitionsCorrect, 4);
  assert.deepEqual(s.missedDiagnosed, ['rescheduleBooking']);
});

test('matching markers by name instead accepts the forged local marker and misses the renamed import', () => {
  const s = by('c-marker-by-name');
  assert.deepEqual(s.falsePositive, ['BookingRow:entity']);
  assert.ok(s.missedDiagnosed.includes('Customer'));
});

test('directory-only and shape+naming conventions over-detect general exports', () => {
  assert.equal(by('a-dir').falsePositive.length, 5);
  assert.ok(by('b-union').falsePositive.includes('parseBookingId:operation'));
  assert.ok(by('b-union').wrongKind.includes('NotificationChannel:state≠value'));
});

test('an operation with an inferred return type yields no transition in any approach', () => {
  for (const s of scores) assert.ok(!s.extraction.transitions.some((t) => t.operation === 'rescheduleBooking'), s.approach);
});

test('Koyuki alone declares operations and literal step names only', () => {
  const s = by('e-koyuki');
  assert.equal(s.correct.length, 4);
  assert.equal(s.transitionsCorrect, 0);
  assert.deepEqual(s.koyukiSteps.createBooking, ['validate-amount', 'check-slot', 'open-booking']);
  assert.deepEqual(s.koyukiSteps.rescheduleBooking, ['<unknown>']);
});

test('koyuki/core loads effect at runtime and is not in the starter allowlist', () => {
  const f = koyukiFacts();
  assert.equal(f.version, '1.1.0');
  assert.deepEqual(f.runtimeImports['koyuki/core'].external, ['effect/Cause', 'effect/Effect', 'effect/Exit']);
  assert.equal(f.starterAllowlist.koyuki, false);
  assert.equal(f.coexistence['node_modules/koyuki/node_modules/effect'], '4.1.7');
  const committed = JSON.parse(readFileSync(join(ROOT, 'results', 'koyuki-facts.json'), 'utf8'));
  assert.deepEqual(committed, JSON.parse(JSON.stringify(f)));
});

test('transition edges: output unions and local aliases expand per member; entities and unresolvable shapes are reported, never dropped', () => {
  const e = measureTransitionEdges();
  assert.equal(e.typeErrors, 0);
  assert.deepEqual(e.transitionsMissing, []);
  assert.deepEqual(e.transitionsExtra, []);
  assert.deepEqual(e.diagnosticsMissing, []);
  assert.deepEqual(e.diagnosticsExtra, []);
  // an entity or unresolvable input is not a creation (∅)
  assert.ok(!e.transitions.some((t) => t.includes('|∅|')));
  // a non-state element output is an I/O pair only
  assert.deepEqual(e.io.find((x) => x.operation === 'quoteBooking')?.output, ['Money']);
});

test('b-union: misclassifying the creation input as an entity turns the creation edge into a diagnostic', () => {
  const s = by('b-union');
  assert.deepEqual(s.transitionsMissing, ['createBooking|∅|PendingBooking']);
  assert.ok(s.extraction.diagnostics.some((d) => d.code === 'domain/transition/entity-input' && d.name === 'createBooking: CreateBookingInput'));
});
