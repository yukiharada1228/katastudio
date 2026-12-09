// Golden fixtures: each file under fixtures/valid is a valid envelope in canonical form (E13-01-AT01, Test Plan
// Normal/Edge/Regression). A change to the schemas or the canonical form that alters these bytes fails here.
import { describe, expect, it } from 'vitest';
import { SCHEMA_VERSION, serializeEnvelope, validateEnvelope } from '../src/index.ts';
import { loadValidFixtures } from './helpers.ts';

const fixtures = loadValidFixtures();

describe('golden fixtures', () => {
  it('has the expected fixture set', () => {
    expect(fixtures.map((f) => f.name)).toEqual(['complete-app.json', 'empty.json', 'failed.json', 'partial-stale.json']);
  });

  for (const f of fixtures) {
    it(`${f.name}: validates (AT01)`, () => {
      const r = validateEnvelope(f.json);
      expect(r.ok ? [] : r.issues).toEqual([]);
    });

    it(`${f.name}: serializes back to the same bytes`, () => {
      const r = validateEnvelope(f.json);
      if (!r.ok) throw new Error('invalid fixture');
      expect(serializeEnvelope(r.envelope)).toBe(f.text);
    });

    it(`${f.name}: carries schemaVersion as the first key`, () => {
      expect(f.text.startsWith(`{\n  "schemaVersion": ${SCHEMA_VERSION},\n`)).toBe(true);
    });
  }

  it('accepts an envelope with zero nodes (Test Plan Edge)', () => {
    const r = validateEnvelope(fixtures.find((f) => f.name === 'empty.json')?.json);
    expect(r.ok).toBe(true);
    if (r.ok) expect([r.envelope.nodes.length, r.envelope.edges.length, r.envelope.coverage.filesTotal]).toEqual([0, 0, 0]);
  });

  it('complete-app covers every resolution status, an external package and a non-TS file target', () => {
    const r = validateEnvelope(fixtures.find((f) => f.name === 'complete-app.json')?.json);
    if (!r.ok) throw new Error('invalid fixture');
    const statuses = new Set(r.envelope.edges.map((e) => e.resolutionStatus));
    expect([...statuses].sort()).toEqual(['ambiguous', 'resolved', 'unknown', 'unresolved']);
    const ids = new Set(r.envelope.nodes.map((n) => n.id));
    expect(ids.has('external:npm/react')).toBe(true);
    expect(ids.has('external:npm/@trpc/client')).toBe(true);
    expect(r.envelope.edges.some((e) => e.resolutionStatus === 'resolved' && e.to === 'file:apps/web/src/a.css')).toBe(true);
  });
});
