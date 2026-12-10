// ADR-019 exception registry (db-policy-exceptions.json), version 1.
import fs from 'node:fs';
import path from 'node:path';
import type { Finding } from './checker.ts';

export const PURPOSES = ['ddl-unsupported', 'data-migration', 'introspection-readonly', 'backup-restore', 'sql-expression-unsupported'] as const;
export type Purpose = (typeof PURPOSES)[number];

/** rules that no exception can waive (ADR-019 D-4) */
export const NON_EXCEPTABLE: ReadonlySet<string> = new Set([
  'db-policy/unresolved', 'db-policy/sql-escape', 'db-policy/sql-replaceable', 'db-policy/sql-layer', 'db-policy/d1-binding-escape',
]);
/** apis that no exception can waive */
export const NON_EXCEPTABLE_APIS: ReadonlySet<string> = new Set(['db.transaction', 'sql.raw', 'db.$client']);
export const MAX_VALIDITY_DAYS = 180;

export interface ExceptionEntry {
  id: string;
  file: string;
  rules: string[];
  apis: string[];
  purpose: Purpose;
  reason: string;
  parameterization: string;
  leastPrivilege: string;
  expires: string;
  tests: string[];
  approval: { by: string; date: string; evidence: string };
}

export interface Registry { version: 1; exceptions: ExceptionEntry[] }

export interface RegistryProblem { ruleId: string; exceptionId: string; message: string }

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;

export function validateRegistry(reg: Registry, rootDir: string, today: string): RegistryProblem[] {
  const out: RegistryProblem[] = [];
  const bad = (e: { id?: string }, message: string, ruleId = 'db-policy/exception-invalid'): void => { out.push({ ruleId, exceptionId: e.id ?? '(no id)', message }); };
  if (reg.version !== 1) out.push({ ruleId: 'db-policy/exception-invalid', exceptionId: '(registry)', message: 'version must be 1' });
  const ids = new Set<string>();
  for (const e of reg.exceptions ?? []) {
    for (const k of ['id', 'file', 'purpose', 'reason', 'parameterization', 'leastPrivilege', 'expires'] as const) {
      if (typeof e[k] !== 'string' || e[k].trim() === '') bad(e, `${k} is required`);
    }
    if (ids.has(e.id)) bad(e, 'duplicate id');
    ids.add(e.id);
    if (/[*?{}[\]]/.test(e.file ?? '') || (e.file ?? '').endsWith('/')) bad(e, 'file must be one exact file path (no globs or directories)');
    if (!Array.isArray(e.rules) || e.rules.length === 0) bad(e, 'rules must list the ruleIds this entry waives');
    if (!Array.isArray(e.apis) || e.apis.length === 0) bad(e, 'apis must list the exact apis (no wildcard)');
    for (const r of e.rules ?? []) if (NON_EXCEPTABLE.has(r)) bad(e, `${r} cannot be waived`);
    for (const a of e.apis ?? []) {
      if (NON_EXCEPTABLE_APIS.has(a)) bad(e, `${a} cannot be waived`);
      if (a.includes('*')) bad(e, 'apis must not contain wildcards');
    }
    if (!(PURPOSES as readonly string[]).includes(e.purpose)) bad(e, `purpose must be one of ${PURPOSES.join(', ')} (normal CRUD is never an exception)`);
    if (!Array.isArray(e.tests) || e.tests.length === 0) bad(e, 'tests must name at least one test file');
    for (const t of e.tests ?? []) if (!fs.existsSync(path.join(rootDir, t))) bad(e, `test file ${t} does not exist`);
    if (!e.approval || !e.approval.by || !ISO_DATE.test(e.approval.date ?? '') || !e.approval.evidence) bad(e, 'approval {by, date (YYYY-MM-DD), evidence} is required');
    if (e.approval && EMAIL.test(`${e.approval.by} ${e.approval.evidence}`)) bad(e, 'approval must not contain an email address (use a role or account handle)');
    if (!ISO_DATE.test(e.expires ?? '')) bad(e, 'expires must be YYYY-MM-DD');
    else {
      if (e.expires < today) bad(e, `expired on ${e.expires}`, 'db-policy/exception-expired');
      if (e.approval && ISO_DATE.test(e.approval.date)) {
        const days = (Date.parse(e.expires) - Date.parse(e.approval.date)) / 86_400_000;
        if (days > MAX_VALIDITY_DAYS) bad(e, `validity ${days} days exceeds ${MAX_VALIDITY_DAYS}`);
      }
    }
  }
  return out;
}

/** marks findings covered by a valid entry as excepted; returns unused-entry problems */
export function applyRegistry(findings: Finding[], reg: Registry, problems: RegistryProblem[]): RegistryProblem[] {
  const invalid = new Set(problems.map((p) => p.exceptionId));
  const used = new Set<string>();
  for (const f of findings) {
    if (NON_EXCEPTABLE.has(f.ruleId) || NON_EXCEPTABLE_APIS.has(f.api)) continue;
    const e = reg.exceptions.find((x) => !invalid.has(x.id) && x.file === f.sourcePath && x.rules.includes(f.ruleId) && x.apis.includes(f.api));
    if (e) {
      f.status = 'excepted';
      f.exceptionId = e.id;
      used.add(e.id);
    }
  }
  return reg.exceptions
    .filter((e) => !invalid.has(e.id) && !used.has(e.id))
    .map((e) => ({ ruleId: 'db-policy/exception-unused', exceptionId: e.id, message: 'entry matches no finding; remove it' }));
}
