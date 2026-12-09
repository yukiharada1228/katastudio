// E40-08-AT02: every internal issue ID in the threat model exists in the plan and is not deferred.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface Issue { id: string; status: string }
const issues = new Map((JSON.parse(readFileSync('planning/issues.json', 'utf8')) as Issue[]).map((x) => [x.id, x]));
const risks = new Set((JSON.parse(readFileSync('planning/risks.json', 'utf8')) as { id: string }[]).map((x) => x.id));
const doc = readFileSync('docs/security/threat-model.md', 'utf8');
const table = doc.slice(doc.indexOf('## 3. 境界ごとの脅威'), doc.indexOf('## 4.'));
const rows = table.split('\n').filter((l) => /^\| T-\d+ /.test(l));

describe('threat model (docs/security/threat-model.md)', () => {
  it('has threats with mitigation and verification columns', () => {
    expect(rows.length).toBeGreaterThanOrEqual(20);
  });

  it('references only existing, non-deferred issues (whole document)', () => {
    const ids = [...doc.matchAll(/\bE\d{2}-(?:[A-Z]\d{2}|\d{2})\b/g)].map((m) => m[0]);
    expect(ids.length).toBeGreaterThan(0);
    const bad = ids.filter((id) => !issues.has(id) || issues.get(id)?.status === 'deferred');
    expect(bad).toEqual([]);
  });

  it('references only existing risks', () => {
    const ids = [...table.matchAll(/RISK-\d{3}/g)].map((m) => m[0]);
    expect(ids.filter((id) => !risks.has(id))).toEqual([]);
  });

  it('marks threats without a mitigation issue as unmitigated', () => {
    for (const row of rows) {
      const cells = row.split('|').map((c) => c.trim());
      if (cells[5] === '—' || cells[6] === '—') expect(cells[8]).toMatch(/未対策|未決定|検証Issueなし/);
    }
  });
});
