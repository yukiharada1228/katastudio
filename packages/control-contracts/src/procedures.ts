// The procedure table: the single source from which the tRPC router (E04-03), the MSW mocks and the contract tests
// are derived. Every procedure with a side effect is a mutation (POST); queries (GET) have none (design §9).
import type { z } from 'zod';
import {
  DbApprovalConsumeInputSchema,
  DbApprovalConsumeOutputSchema,
  DbApprovalIssueInputSchema,
  DbApprovalIssueOutputSchema,
} from './approval.ts';
import { ChecksListInputSchema, ChecksListOutputSchema, ChecksRunInputSchema, ChecksRunOutputSchema } from './checks.ts';
import type { ErrorCode, ErrorReason } from './errors.ts';
import { GraphGetInputSchema, GraphGetOutputSchema } from './graph.ts';
import {
  ProjectCreateInputSchema,
  ProjectCreateOutputSchema,
  ProjectDeleteInputSchema,
  ProjectDeleteOutputSchema,
  ProjectGetInputSchema,
  ProjectGetOutputSchema,
  ProjectListInputSchema,
  ProjectListOutputSchema,
  ProjectRenameInputSchema,
  ProjectRenameOutputSchema,
} from './project.ts';
import {
  WorkspaceStartInputSchema,
  WorkspaceStartOutputSchema,
  WorkspaceStatusInputSchema,
  WorkspaceStatusOutputSchema,
  WorkspaceStopInputSchema,
  WorkspaceStopOutputSchema,
} from './workspace.ts';

export type ProcedureType = 'query' | 'mutation';

/** Errors every procedure may return (transport, session, origin, server state). */
export const COMMON_ERRORS = [
  'BAD_REQUEST',
  'UNAUTHORIZED',
  'FORBIDDEN',
  'METHOD_NOT_SUPPORTED',
  'PAYLOAD_TOO_LARGE',
  'TOO_MANY_REQUESTS',
  'INTERNAL_SERVER_ERROR',
  'SERVICE_UNAVAILABLE',
] as const satisfies readonly ErrorCode[];

export interface ProcedureDef<I extends z.ZodType = z.ZodType, O extends z.ZodType = z.ZodType> {
  readonly type: ProcedureType;
  readonly input: I;
  readonly output: O;
  /** Procedure-specific error reasons, in addition to COMMON_ERRORS. */
  readonly errors: readonly ErrorReason<'NOT_FOUND' | 'CONFLICT'>[];
}

const def = <I extends z.ZodType, O extends z.ZodType>(
  type: ProcedureType,
  input: I,
  output: O,
  errors: readonly ErrorReason<'NOT_FOUND' | 'CONFLICT'>[] = [],
): ProcedureDef<I, O> => ({ type, input, output, errors });

export const PROCEDURES = {
  'project.list': def('query', ProjectListInputSchema, ProjectListOutputSchema),
  'project.get': def('query', ProjectGetInputSchema, ProjectGetOutputSchema, ['not_found']),
  'project.create': def('mutation', ProjectCreateInputSchema, ProjectCreateOutputSchema, ['idempotency_key_reused']),
  'project.rename': def('mutation', ProjectRenameInputSchema, ProjectRenameOutputSchema, ['not_found', 'idempotency_key_reused']),
  'project.delete': def('mutation', ProjectDeleteInputSchema, ProjectDeleteOutputSchema, ['not_found', 'idempotency_key_reused']),
  'workspace.start': def('mutation', WorkspaceStartInputSchema, WorkspaceStartOutputSchema, [
    'not_found',
    'stop_in_progress',
    'delete_in_progress',
    'idempotency_key_reused',
  ]),
  'workspace.stop': def('mutation', WorkspaceStopInputSchema, WorkspaceStopOutputSchema, [
    'not_found',
    'stale_generation',
    'delete_in_progress',
    'idempotency_key_reused',
  ]),
  'workspace.status': def('query', WorkspaceStatusInputSchema, WorkspaceStatusOutputSchema, ['not_found']),
  'graph.get': def('query', GraphGetInputSchema, GraphGetOutputSchema, ['not_found']),
  'checks.list': def('query', ChecksListInputSchema, ChecksListOutputSchema, ['not_found']),
  'checks.run': def('mutation', ChecksRunInputSchema, ChecksRunOutputSchema, ['not_found', 'idempotency_key_reused']),
  'dbApproval.issue': def('mutation', DbApprovalIssueInputSchema, DbApprovalIssueOutputSchema, [
    'not_found',
    'stale_generation',
    'idempotency_key_reused',
  ]),
  'dbApproval.consume': def('mutation', DbApprovalConsumeInputSchema, DbApprovalConsumeOutputSchema, [
    'not_found',
    'approval_used',
    'approval_expired',
    'approval_mismatch',
  ]),
} as const;

export type ProcedureName = keyof typeof PROCEDURES;
export const PROCEDURE_NAMES = Object.keys(PROCEDURES) as ProcedureName[];
export type ProcedureInput<N extends ProcedureName> = z.input<(typeof PROCEDURES)[N]['input']>;
export type ProcedureOutput<N extends ProcedureName> = z.output<(typeof PROCEDURES)[N]['output']>;

export function isProcedureName(s: string): s is ProcedureName {
  return Object.hasOwn(PROCEDURES, s);
}

/** The reasons a procedure may return: COMMON_ERRORS' reasons plus its own. */
export function allowedReasons(name: ProcedureName, code: ErrorCode): readonly string[] | 'any' {
  if ((COMMON_ERRORS as readonly string[]).includes(code)) return 'any';
  return PROCEDURES[name].errors.filter((r) => reasonCode(r) === code);
}

function reasonCode(r: ErrorReason<'NOT_FOUND' | 'CONFLICT'>): ErrorCode {
  return r === 'not_found' ? 'NOT_FOUND' : 'CONFLICT';
}
