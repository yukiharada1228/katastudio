// Vulnerability scan with a severity policy (ADR-048, docs/operations/dependency-policy.md).
//
// Runs `npm audit --json` (needs the registry; it is not part of the offline `npm run check`) and applies
// scripts/ci/dependency-policy.json "audit":
//   failOn (critical, high)  exit 1: the change is not merged and no new release is cut until it is fixed
//                             or an exception with a GHSA id, a reason and an expiry date is recorded;
//   warnOn (moderate)         reported, does not fail;
//   others (low, info)        counted only.
// A scan that could not be completed (registry unreachable, an error object, output that is not an audit
// report) is never treated as success: exit 2, "NOT VERIFIED".
//
//   node scripts/ci/audit-deps.ts [--prefix <dir>] [--report <saved npm audit --json output>]
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { loadPolicy, type AuditException } from './lockfile.ts';

export const EXIT_FAIL = 1;
export const EXIT_UNVERIFIED = 2;
const SEVERITIES = ['critical', 'high', 'moderate', 'low', 'info'] as const;

export interface Advisory { id: string; package: string; severity: string; title: string; range: string }

export type AuditOutcome =
  | { kind: 'unverified'; reason: string }
  | { kind: 'scanned'; counts: Record<string, number>; failing: Advisory[]; warning: Advisory[]; excepted: Advisory[]; expiredExceptions: string[] };

interface AuditReportV2 {
  auditReportVersion?: number;
  error?: unknown;
  message?: string;
  vulnerabilities?: Record<string, { name?: string; severity?: string; via?: (string | { source?: number; name?: string; title?: string; url?: string; severity?: string; range?: string })[] }>;
  metadata?: { vulnerabilities?: Record<string, number> };
}

export function evaluateAudit(stdout: string, policy: { failOn: string[]; warnOn: string[]; exceptions: AuditException[] }, today: string): AuditOutcome {
  let report: AuditReportV2;
  try {
    report = JSON.parse(stdout) as AuditReportV2;
  } catch {
    return { kind: 'unverified', reason: 'npm audit did not return JSON' };
  }
  if (report.error !== undefined)
    return { kind: 'unverified', reason: `npm audit returned an error: ${typeof report.message === 'string' ? report.message : JSON.stringify(report.error)}` };
  const counts = report.metadata?.vulnerabilities;
  if (report.auditReportVersion !== 2 || !counts || typeof report.vulnerabilities !== 'object' || report.vulnerabilities === null)
    return { kind: 'unverified', reason: 'output is not an npm audit v2 report' };

  const advisories = new Map<string, Advisory>();
  for (const v of Object.values(report.vulnerabilities)) {
    for (const via of v.via ?? []) {
      if (typeof via === 'string') continue; // transitive: the advisory itself is listed under the vulnerable package
      const id = /GHSA-[a-z0-9-]+/i.exec(via.url ?? '')?.[0] ?? `npm-${String(via.source)}`;
      advisories.set(`${id} ${via.name ?? v.name ?? ''}`, { id, package: via.name ?? v.name ?? '?', severity: via.severity ?? v.severity ?? 'unknown', title: via.title ?? '', range: via.range ?? '' });
    }
  }
  const active = new Set(policy.exceptions.filter((e) => e.expires >= today).map((e) => e.id));
  const expiredExceptions = policy.exceptions.filter((e) => e.expires < today).map((e) => `${e.id} (expired ${e.expires})`);
  const out = { kind: 'scanned' as const, counts, failing: [] as Advisory[], warning: [] as Advisory[], excepted: [] as Advisory[], expiredExceptions };
  for (const a of advisories.values()) {
    if (active.has(a.id)) out.excepted.push(a);
    else if (policy.failOn.includes(a.severity) || a.severity === 'unknown') out.failing.push(a);
    else if (policy.warnOn.includes(a.severity)) out.warning.push(a);
  }
  // A count without a matching advisory (should not happen) must not pass silently.
  for (const s of policy.failOn)
    if ((counts[s] ?? 0) > 0 && !out.failing.some((a) => a.severity === s) && !out.excepted.some((a) => a.severity === s))
      out.failing.push({ id: '(unlisted)', package: '?', severity: s, title: `${counts[s]} ${s} vulnerabilities counted without advisory details`, range: '' });
  return out;
}

export function runAudit(prefix: string): string {
  // --fetch-retries=0: an unreachable registry should be reported at once, not after minutes of retries.
  const r = spawnSync('npm', ['audit', '--json', '--fetch-retries=0'], { cwd: prefix, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return r.stdout ?? '';
}

function line(a: Advisory): string {
  return `${a.severity.toUpperCase()} ${a.id} ${a.package}${a.range ? ` ${a.range}` : ''}: ${a.title}`;
}

if (import.meta.main) {
  const arg = (flag: string) => { const i = process.argv.indexOf(flag); return i >= 0 ? process.argv[i + 1] : undefined; };
  const policy = loadPolicy(process.cwd()).audit;
  const reportFile = arg('--report');
  const stdout = reportFile ? readFileSync(reportFile, 'utf8') : runAudit(arg('--prefix') ?? process.cwd());
  const outcome = evaluateAudit(stdout, policy, new Date().toISOString().slice(0, 10));
  if (outcome.kind === 'unverified') {
    console.error(`vulnerability scan NOT VERIFIED: ${outcome.reason}. This is not a pass; rerun when the registry is reachable.`);
    process.exit(EXIT_UNVERIFIED);
  }
  console.log(`vulnerability scan: ${SEVERITIES.map((s) => `${s} ${outcome.counts[s] ?? 0}`).join(', ')}`);
  for (const e of outcome.expiredExceptions) console.log(`vulnerability scan: exception ${e} no longer applies`);
  for (const a of outcome.excepted) console.log(`vulnerability scan: excepted (dependency-policy.json): ${line(a)}`);
  for (const a of outcome.warning) console.log(`vulnerability scan: warning: ${line(a)}`);
  if (outcome.failing.length) {
    console.error(`vulnerability scan failed (${outcome.failing.length}; policy fails on ${policy.failOn.join('/')}):`);
    for (const a of outcome.failing) console.error(`  - ${line(a)}`);
    process.exit(EXIT_FAIL);
  }
  console.log('vulnerability scan passed');
}
