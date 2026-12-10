// Test plan (failure): a breaking change of the contract is detected. The JSON Schema of every procedure's input and
// output, the error table and the procedure types are compared with the committed golden file. Any change to the
// contract (a removed field, a renamed state, a changed retryable value) fails here until the golden is updated in
// the same PR, where the diff makes the change visible for review. To update intentionally:
//   UPDATE_CONTRACT_GOLDEN=1 npx vitest run test/breaking-change.test.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { GraphEnvelopeSchema, SCHEMA_VERSION } from '@katastudio/graph-contract';
import { ApiErrorSchema, ERROR_TABLE, PROCEDURES, PROCEDURE_NAMES, WorkspaceViewSchema } from '../src/index.ts';

const GOLDEN = new URL('./golden/contract.golden.json', import.meta.url);

type Schemas = { procedures: Record<string, { type: string; input: z.ZodType; output: z.ZodType; errors: readonly string[] }>; error: z.ZodType };

export function contractSnapshot(s: Schemas): unknown {
  // The graph envelope is versioned and tested by @katastudio/graph-contract (E13-01); here it is a reference to its
  // schema version, so a graph-contract change shows up as a version change rather than a 100 KB diff.
  const js = (t: z.ZodType): unknown =>
    z.toJSONSchema(t, {
      io: 'input',
      unrepresentable: 'any',
      override: (ctx) => {
        if (ctx.zodSchema !== GraphEnvelopeSchema) return;
        for (const k of Object.keys(ctx.jsonSchema)) delete (ctx.jsonSchema as Record<string, unknown>)[k];
        Object.assign(ctx.jsonSchema, { $ref: `@katastudio/graph-contract#/GraphEnvelope/schemaVersion/${SCHEMA_VERSION}` });
      },
    });
  return {
    procedures: Object.fromEntries(
      Object.entries(s.procedures)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([name, p]) => [name, { type: p.type, errors: [...p.errors], input: js(p.input), output: js(p.output) }]),
    ),
    errorTable: ERROR_TABLE,
    error: js(s.error),
  };
}

const current = contractSnapshot({ procedures: PROCEDURES, error: ApiErrorSchema });

describe('contract golden', () => {
  it('matches the committed golden (update it deliberately when the contract changes)', () => {
    // Non-ASCII (e.g. the bidi ranges in text patterns) is escaped so the golden holds no invisible characters.
    const text = `${JSON.stringify(current, null, 2).replace(/[\u007f-\uffff]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)}\n`;
    if (process.env['UPDATE_CONTRACT_GOLDEN'] === '1') writeFileSync(GOLDEN, text);
    expect(text).toBe(readFileSync(GOLDEN, 'utf8'));
  });

  it('lists every procedure', () => {
    expect(Object.keys((current as { procedures: object }).procedures).sort()).toEqual([...PROCEDURE_NAMES].sort());
  });

  it('detects breaking edits (negative controls)', () => {
    const withProcedure = (name: string, patch: Partial<Schemas['procedures'][string]>) => ({
      procedures: { ...PROCEDURES, [name]: { ...PROCEDURES[name as keyof typeof PROCEDURES], ...patch } },
      error: ApiErrorSchema,
    });
    const status = PROCEDURES['workspace.status'];
    const edits: Schemas[] = [
      // a removed field
      withProcedure('workspace.status', { output: z.strictObject({ workspace: WorkspaceViewSchema }) }),
      // a state value dropped from an enum
      withProcedure('workspace.status', { output: z.strictObject({ workspace: WorkspaceViewSchema, readiness: z.enum(['ready', 'not_ready']) }) }),
      // a query turned into a mutation
      withProcedure('workspace.status', { type: 'mutation' }),
      // an input field made required
      withProcedure('graph.get', { input: z.strictObject({ projectId: z.string(), revision: z.string(), view: z.string() }) }),
      // an error reason removed from a procedure
      withProcedure('workspace.stop', { errors: ['not_found'] }),
      // the error envelope changed
      { procedures: PROCEDURES, error: z.strictObject({ message: z.string() }) },
    ];
    for (const e of edits) expect(JSON.stringify(contractSnapshot(e))).not.toBe(JSON.stringify(current));
    expect(status.type).toBe('query');
  });
});
