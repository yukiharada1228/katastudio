// The ADR-019 D-5 exception registry (db-policy-exceptions.json, version 1): validation and matching. Productised
// from the E29-07 prototype (spikes/e29-07/src/exceptions.ts).
//
// What this plugin does with it: a finding is waived only when a VALID entry has the same file, the same full rule id
// and the same api; an invalid or expired entry waives nothing, so its findings still fail the lint. What it does
// not do: fail the run for an invalid, expired or unused entry. That needs the whole run (an unused entry is only
// known after every file), and is the registry check of E29-04 / `db:policy` (E29-05), which use validateRegistry and
// unusedEntries from here.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { NAMESPACE, NON_EXCEPTABLE_APIS, NON_EXCEPTABLE_RULES, type RuleName } from './catalog.ts';

export const PURPOSES = ['ddl-unsupported', 'data-migration', 'introspection-readonly', 'backup-restore', 'sql-expression-unsupported'] as const;
export type Purpose = (typeof PURPOSES)[number];
export const MAX_VALIDITY_DAYS = 180;

export interface ExceptionEntry {
  id: string;
  /** one exact project-relative file path (no glob, no directory) */
  file: string;
  /** full rule ids, e.g. "db-policy/driver-import" */
  rules: string[];
  /** exact apis, e.g. "node:sqlite" (no wildcard) */
  apis: string[];
  purpose: Purpose;
  reason: string;
  parameterization: string;
  leastPrivilege: string;
  /** YYYY-MM-DD, at most MAX_VALIDITY_DAYS after approval.date */
  expires: string;
  /** existing test files (project-relative) */
  tests: string[];
  /** by: a role or an account handle, never an email address */
  approval: { by: string; date: string; evidence: string };
}

export interface Registry {
  version: 1;
  exceptions: ExceptionEntry[];
}

export interface RegistryProblem {
  ruleId: 'db-policy/exception-invalid' | 'db-policy/exception-expired' | 'db-policy/exception-unused';
  exceptionId: string;
  message: string;
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/;
const NON_EXCEPTABLE_IDS: ReadonlySet<string> = new Set([...NON_EXCEPTABLE_RULES].map((r) => `${NAMESPACE}/${r}`));

const str = (v: unknown): v is string => typeof v === 'string' && v.trim() !== '';
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

/**
 * Validates the registry. `root` is the project root that `file` and `tests` are relative to; `today` (YYYY-MM-DD)
 * is passed in, the plugin never reads the clock. Each problem names the entry; an entry with a problem waives nothing.
 */
export function validateRegistry(value: unknown, root: string, today: string): RegistryProblem[] {
  const out: RegistryProblem[] = [];
  const reg = (value ?? {}) as { version?: unknown; exceptions?: unknown };
  if (reg.version !== 1) out.push({ ruleId: 'db-policy/exception-invalid', exceptionId: '(registry)', message: 'version must be 1' });
  if (!Array.isArray(reg.exceptions)) {
    out.push({ ruleId: 'db-policy/exception-invalid', exceptionId: '(registry)', message: 'exceptions must be an array' });
    return out;
  }
  const ids = new Set<string>();
  for (const raw of reg.exceptions as unknown[]) {
    const e = (raw ?? {}) as Partial<Record<keyof ExceptionEntry, unknown>>;
    const id = str(e.id) ? e.id : '(no id)';
    const bad = (message: string, ruleId: RegistryProblem['ruleId'] = 'db-policy/exception-invalid'): void => {
      out.push({ ruleId, exceptionId: id, message });
    };
    for (const k of ['id', 'file', 'purpose', 'reason', 'parameterization', 'leastPrivilege', 'expires'] as const) {
      if (!str(e[k])) bad(`${k} is required`);
    }
    if (ids.has(id)) bad('duplicate id');
    ids.add(id);
    const file = typeof e.file === 'string' ? e.file : '';
    if (/[*?{}[\]]/.test(file) || file.endsWith('/') || file.startsWith('/') || file.split('/').includes('..')) bad('file must be one exact project-relative file path (no globs, directories or ..)');
    const rules = strings(e.rules);
    const apis = strings(e.apis);
    if (rules.length === 0) bad('rules must list the rule ids this entry waives');
    if (apis.length === 0) bad('apis must list the exact apis (no wildcard)');
    for (const r of rules) {
      if (!r.startsWith(`${NAMESPACE}/`)) bad(`${r} is not a ${NAMESPACE} rule id`);
      if (NON_EXCEPTABLE_IDS.has(r)) bad(`${r} cannot be waived`);
    }
    for (const a of apis) {
      if (NON_EXCEPTABLE_APIS.has(a)) bad(`${a} cannot be waived`);
      if (a.includes('*')) bad('apis must not contain wildcards');
    }
    if (!(PURPOSES as readonly unknown[]).includes(e.purpose)) bad(`purpose must be one of ${PURPOSES.join(', ')} (normal CRUD is never an exception)`);
    const tests = strings(e.tests);
    if (tests.length === 0) bad('tests must name at least one test file');
    for (const t of tests) if (t.split('/').includes('..') || !existsSync(join(root, t))) bad(`test file ${t} does not exist in the project`);
    const approval = (e.approval ?? {}) as { by?: unknown; date?: unknown; evidence?: unknown };
    if (!str(approval.by) || typeof approval.date !== 'string' || !ISO_DATE.test(approval.date) || !str(approval.evidence)) bad('approval {by, date (YYYY-MM-DD), evidence} is required');
    if (EMAIL.test(`${String(approval.by)} ${String(approval.evidence)}`)) bad('approval must not contain an email address (use a role or an account handle)');
    const expires = typeof e.expires === 'string' ? e.expires : '';
    if (!ISO_DATE.test(expires)) bad('expires must be YYYY-MM-DD');
    else {
      if (expires < today) bad(`expired on ${expires}`, 'db-policy/exception-expired');
      if (typeof approval.date === 'string' && ISO_DATE.test(approval.date)) {
        const days = (Date.parse(expires) - Date.parse(approval.date)) / 86_400_000;
        if (days > MAX_VALIDITY_DAYS) bad(`validity ${days} days exceeds ${MAX_VALIDITY_DAYS}`);
        if (days < 0) bad('expires is before the approval date');
      }
    }
  }
  return out;
}

/** The entries that waive findings: those without any problem. */
export function validEntries(value: unknown, problems: readonly RegistryProblem[]): ExceptionEntry[] {
  const reg = value as Partial<Registry> | null | undefined;
  if (!reg || reg.version !== 1 || !Array.isArray(reg.exceptions)) return [];
  const invalid = new Set(problems.map((p) => p.exceptionId));
  if (invalid.has('(registry)')) return [];
  return reg.exceptions.filter((e) => !invalid.has(e.id));
}

/** The valid entry that waives a finding (file + full rule id + api), or undefined. Non-exceptable ones never match. */
export function findException(entries: readonly ExceptionEntry[], file: string, rule: RuleName, api: string): ExceptionEntry | undefined {
  if (NON_EXCEPTABLE_RULES.has(rule) || NON_EXCEPTABLE_APIS.has(api)) return undefined;
  const ruleId = `${NAMESPACE}/${rule}`;
  return entries.find((x) => x.file === file && x.rules.includes(ruleId) && x.apis.includes(api));
}

/** Entries that matched no finding of a whole run (`used` = ids that waived something): each fails the run (D-5). */
export function unusedEntries(entries: readonly ExceptionEntry[], used: ReadonlySet<string>): RegistryProblem[] {
  return entries
    .filter((e) => !used.has(e.id))
    .map((e) => ({ ruleId: 'db-policy/exception-unused' as const, exceptionId: e.id, message: 'entry matches no finding; remove it' }));
}
