// Convenience entry: read and validate architecture/rules.json, extract the imports, evaluate. The two stages stay
// separately callable (extractImports, evaluateArchitecture) so that a caller holding an extraction (the Studio, a
// verification run) applies rules without parsing the project again.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { validateRules, type ArchitectureRules, type RulesIssue } from '@katastudio/graph-contract';
import { evaluateArchitecture } from './evaluate.ts';
import { extractImports, type ExtractOptions } from './extract.ts';
import type { ArchitectureReport, Extraction } from './types.ts';

export const DEFAULT_RULES_PATH = 'architecture/rules.json';

export interface CheckOptions extends ExtractOptions {
  /** the validation date (YYYY-MM-DD, UTC) for exception expiry. Required: the analyzer never reads the clock */
  today: string;
  /** rules to use instead of reading a file (already parsed JSON, validated here) */
  rules?: unknown;
  /** project-relative rules path when `rules` is not given (default architecture/rules.json) */
  rulesPath?: string;
}

export type CheckResult =
  | { ok: true; rules: ArchitectureRules; extraction: Extraction; report: ArchitectureReport }
  /** the rules file is invalid (or unreadable): nothing is checked, which is a failure, not a pass */
  | { ok: false; issues: RulesIssue[] };

export function readRules(root: string, rulesPath = DEFAULT_RULES_PATH): unknown {
  return JSON.parse(readFileSync(resolve(root, rulesPath), 'utf8')) as unknown;
}

export function checkArchitecture(root: string, options: CheckOptions): CheckResult {
  let value: unknown;
  try {
    value = options.rules !== undefined ? options.rules : readRules(root, options.rulesPath);
  } catch (e) {
    // only the error code: the message of a file system error carries the absolute path
    const reason = (e as NodeJS.ErrnoException).code ?? (e instanceof SyntaxError ? 'invalid JSON' : 'error');
    return { ok: false, issues: [{ code: 'schema', path: [], message: `cannot read the rules (${reason})` }] };
  }
  const validated = validateRules(value, { today: options.today });
  if (!validated.ok) return validated;
  const extraction = extractImports(root, {
    ...(options.tsconfig !== undefined ? { tsconfig: options.tsconfig } : {}),
    ...(options.maxFileBytes !== undefined ? { maxFileBytes: options.maxFileBytes } : {}),
    ...(options.order !== undefined ? { order: options.order } : {}),
  });
  return { ok: true, rules: validated.rules, extraction, report: evaluateArchitecture(validated.rules, extraction) };
}
