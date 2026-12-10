// Rejection reasons in a stable form. Zod's messages describe the expected shape and never echo a rejected *value*,
// and this formatter keeps only path, code and message. They do echo rejected *keys*: the path holds record keys
// (e.g. `inputs.<key>`) and `unrecognized_keys` says `Unrecognized key: "<key>"`. Output that may contain keys from
// a user's file (the module lock read by `kata list`) must not use these issues as they are; see readLock() in
// src/cli/project.ts, which keeps schema field names and indexes only (ADR-025, E32-05 review).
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
