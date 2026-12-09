import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { evaluateAudit, EXIT_FAIL, EXIT_UNVERIFIED } from '../../scripts/ci/audit-deps.ts';
import { isolatedNpmEnv } from '../helpers/npm-env.ts';
import { tmpRepo } from '../helpers/tmp-repo.ts';

// Real `npm audit --json` outputs (npm 11.20.0, 2026-12-10): minimist 1.2.5 pinned (GHSA-xvch-5gv4-984h, critical),
// and the registry unreachable (connection refused).
const critical = readFileSync('tests/fixtures/supply-chain/npm-audit/critical.json', 'utf8');
const unreachable = readFileSync('tests/fixtures/supply-chain/npm-audit/unreachable.json', 'utf8');
const policy = { failOn: ['critical', 'high'], warnOn: ['moderate'], exceptions: [] };
const today = '2026-12-10';

function withSeverity(severity: string): string {
  const r = JSON.parse(critical) as { vulnerabilities: { minimist: { severity: string; via: { severity: string }[] } }; metadata: { vulnerabilities: Record<string, number> } };
  r.vulnerabilities.minimist.severity = severity;
  for (const v of r.vulnerabilities.minimist.via) v.severity = severity;
  r.metadata.vulnerabilities = { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 1, [severity]: 1 };
  return JSON.stringify(r);
}

describe('vulnerability scan policy', () => {
  it('fails on a dependency pinned to a version with a known critical vulnerability (E03-04-AT03)', () => {
    const outcome = evaluateAudit(critical, policy, today);
    expect(outcome.kind).toBe('scanned');
    if (outcome.kind !== 'scanned') return;
    expect(outcome.failing.map((a) => `${a.severity} ${a.id} ${a.package}`)).toEqual(['critical GHSA-xvch-5gv4-984h minimist']);
  });

  it('fails on high, warns on moderate, ignores low', () => {
    const at = (s: string) => evaluateAudit(withSeverity(s), policy, today);
    expect(at('high')).toMatchObject({ failing: [{ severity: 'high' }], warning: [] });
    expect(at('moderate')).toMatchObject({ failing: [], warning: [{ severity: 'moderate' }] });
    expect(at('low')).toMatchObject({ failing: [], warning: [] });
  });

  it('applies an exception only until it expires', () => {
    const ex = (expires: string) => ({ ...policy, exceptions: [{ id: 'GHSA-xvch-5gv4-984h', reason: 'not reachable', expires }] });
    expect(evaluateAudit(critical, ex('2026-12-31'), today)).toMatchObject({ failing: [], excepted: [{ id: 'GHSA-xvch-5gv4-984h' }] });
    expect(evaluateAudit(critical, ex('2026-12-09'), today)).toMatchObject({ failing: [{ id: 'GHSA-xvch-5gv4-984h' }], expiredExceptions: ['GHSA-xvch-5gv4-984h (expired 2026-12-09)'] });
  });

  it('never reports an incomplete scan as passed', () => {
    expect(evaluateAudit(unreachable, policy, today)).toMatchObject({ kind: 'unverified' });
    expect(evaluateAudit('', policy, today)).toMatchObject({ kind: 'unverified' });
    expect(evaluateAudit('npm error something', policy, today)).toMatchObject({ kind: 'unverified' });
    expect(evaluateAudit('{"auditReportVersion":1}', policy, today)).toMatchObject({ kind: 'unverified' });
    // counts without advisory details still fail
    expect(evaluateAudit('{"auditReportVersion":2,"vulnerabilities":{},"metadata":{"vulnerabilities":{"high":2}}}', policy, today))
      .toMatchObject({ failing: [{ id: '(unlisted)', severity: 'high' }] });
  });

  // Edge (test plan): the vulnerability DB cannot be reached -> exit 2 (not verified), never success.
  // Offline-safe: the "registry" is a closed local port.
  it('exits as NOT VERIFIED when the registry cannot be reached', () => {
    const project = tmpRepo({
      'package.json': { name: 'p', version: '0.0.0', private: true, dependencies: { a: '1.0.0' } },
      'package-lock.json': { name: 'p', version: '0.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'p', version: '0.0.0', dependencies: { a: '1.0.0' } }, 'node_modules/a': { version: '1.0.0', resolved: 'https://registry.npmjs.org/a/-/a-1.0.0.tgz', integrity: 'sha512-' + 'A'.repeat(86) + '==' } } },
    });
    const r = spawnSync(process.execPath, [join('scripts', 'ci', 'audit-deps.ts'), '--prefix', project], {
      encoding: 'utf8',
      env: isolatedNpmEnv({ npm_config_registry: 'http://127.0.0.1:9/', npm_config_offline: 'false' }),
    });
    expect(r.status).toBe(EXIT_UNVERIFIED);
    expect(r.stderr).toContain('NOT VERIFIED');
  }, 60_000);

  it('the CLI fails with exit 1 on the saved critical report', () => {
    const r = spawnSync(process.execPath, [join('scripts', 'ci', 'audit-deps.ts'), '--report', 'tests/fixtures/supply-chain/npm-audit/critical.json'], { encoding: 'utf8' });
    expect(r.status).toBe(EXIT_FAIL);
    expect(r.stderr).toContain('CRITICAL GHSA-xvch-5gv4-984h minimist');
  });
});
