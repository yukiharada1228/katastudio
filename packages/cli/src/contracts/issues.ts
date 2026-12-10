// Rejection reasons in a stable, value-free form. Zod's messages describe the expected shape and never echo the
// rejected value, and this formatter keeps only path, code and message, so a secret put in a wrong place does not
// reappear in the CLI's output or logs (ADR-025).
import type { z } from 'zod';

export interface ContractIssue {
  /** JSON path of the offending value, e.g. "requiredSecrets.0.value". Empty string for the root. */
  path: string;
  code: string;
  message: string;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; issues: ContractIssue[] };

export function validate<S extends z.ZodType>(schema: S, input: unknown): ValidationResult<z.output<S>> {
  const r = schema.safeParse(input);
  if (r.success) return { ok: true, value: r.data };
  return {
    ok: false,
    issues: r.error.issues.map((i) => ({ path: i.path.map(String).join('.'), code: i.code, message: i.message })),
  };
}
