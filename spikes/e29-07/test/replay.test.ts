import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { replay, splitTemplate } from '../tools/replay-e09-03.ts';

const OUT = path.join(path.dirname(new URL(import.meta.url).pathname), '../results/e09-03-replay.json');

test('splitTemplate handles nested templates', () => {
  assert.deepEqual(splitTemplate('sql`a${x}b${sql`c${y}`}d`'), { parts: ['a', 'b', 'd'], exprs: ['x', 'sql`c${y}`'] });
  assert.equal(splitTemplate('sql`a${x'), null);
});

test('committed replay result is reproducible', () => {
  assert.equal(`${JSON.stringify(replay(), null, 1)}\n`, fs.readFileSync(OUT, 'utf8'));
});

test('all 14 DB-clock expressions found by E09-03 are rejected as sql-db-clock', () => {
  const r = replay() as { rows: { note: string; rules: string[] }[] };
  const clock = r.rows.filter((x) => x.rules.includes('db-policy/sql-db-clock'));
  assert.equal(clock.length, 14);
});
