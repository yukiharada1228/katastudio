// Error contract (design §9: 400/401/403/404/409/413/429/503 with retryable and requestId; no stack traces, no
// secrets). Codes use tRPC's error code names (https://trpc.io/docs/rpc, retrieved 2026-12-10) so that E04-03 can
// map them one-to-one.
//
// Everything that varies per code is fixed by this table: the HTTP status, the JSON-RPC number, `retryable` and the
// message. The message is a constant chosen here, never text from an exception, so an error response cannot carry a
// stack trace, a path or a secret by construction. Details go in `reason` (a closed enum) and, for invalid input,
// in `issues` (field path and issue code only, never the received value).
import { z } from 'zod';

export const ERROR_TABLE = {
  BAD_REQUEST: {
    httpStatus: 400,
    rpcCode: -32600,
    retryable: false,
    message: 'The request is invalid.',
    reasons: ['invalid_input'],
  },
  UNAUTHORIZED: {
    httpStatus: 401,
    rpcCode: -32001,
    retryable: false,
    message: 'Studio session is missing or no longer valid. Reopen Studio from the launcher.',
    reasons: ['session_missing', 'session_invalid'],
  },
  FORBIDDEN: {
    httpStatus: 403,
    rpcCode: -32003,
    retryable: false,
    message: 'The request was refused.',
    // Host/Origin checks of the local server (E40-03, ADR-036/ADR-003).
    reasons: ['origin_rejected', 'host_rejected'],
  },
  NOT_FOUND: {
    httpStatus: 404,
    rpcCode: -32004,
    retryable: false,
    message: 'Not found.',
    reasons: ['not_found'],
  },
  METHOD_NOT_SUPPORTED: {
    httpStatus: 405,
    rpcCode: -32005,
    retryable: false,
    message: 'Method not supported for this procedure.',
    reasons: ['method_not_supported'],
  },
  CONFLICT: {
    httpStatus: 409,
    rpcCode: -32009,
    retryable: false,
    message: 'The request conflicts with the current state. Reload the state before trying again.',
    reasons: [
      // workspace (E04-01 WorkspaceError)
      'stale_generation',
      'stop_in_progress',
      'delete_in_progress',
      // idempotency key reused with a different request (E04-01 idempotency rule)
      'idempotency_key_reused',
      // DB-change approval tokens (approval.ts)
      'approval_used',
      'approval_expired',
      'approval_mismatch',
    ],
  },
  PAYLOAD_TOO_LARGE: {
    httpStatus: 413,
    rpcCode: -32013,
    retryable: false,
    message: 'The request is too large.',
    reasons: ['payload_too_large'],
  },
  TOO_MANY_REQUESTS: {
    httpStatus: 429,
    rpcCode: -32029,
    retryable: true,
    message: 'Too many requests. Try again shortly.',
    reasons: ['rate_limited'],
  },
  INTERNAL_SERVER_ERROR: {
    httpStatus: 500,
    rpcCode: -32603,
    retryable: false,
    message: 'Studio hit an internal error. See the Studio server log.',
    reasons: ['internal'],
  },
  SERVICE_UNAVAILABLE: {
    httpStatus: 503,
    rpcCode: -32603,
    retryable: true,
    message: 'Studio is temporarily unavailable. Try again shortly.',
    reasons: ['unavailable', 'shutting_down'],
  },
} as const;

export type ErrorCode = keyof typeof ERROR_TABLE;
export const ERROR_CODES = Object.keys(ERROR_TABLE) as ErrorCode[];
export type ErrorReason<C extends ErrorCode = ErrorCode> = (typeof ERROR_TABLE)[C]['reasons'][number];
export const ERROR_REASONS = [...new Set(ERROR_CODES.flatMap((c) => ERROR_TABLE[c].reasons as readonly string[]))] as ErrorReason[];

export const RequestIdSchema = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);

/** One invalid field: its path (dot-separated) and the Zod issue code. Never the value. */
export const InputIssueSchema = z.strictObject({
  path: z.string().max(200).regex(/^[A-Za-z0-9_.]*$/),
  code: z.string().regex(/^[a-z_]{1,40}$/),
});
export type InputIssue = z.infer<typeof InputIssueSchema>;

/** Procedure names are fixed by procedures.ts; the error body names the called one (or null when unknown). */
const ProcedurePathSchema = z.string().regex(/^[a-z][A-Za-z]*\.[a-z][A-Za-z]*$/).nullable();

function errorSchemaFor<C extends ErrorCode>(code: C) {
  const e = ERROR_TABLE[code];
  const reasons = e.reasons as unknown as [ErrorReason<C>, ...ErrorReason<C>[]];
  const extra =
    code === 'BAD_REQUEST'
      ? { issues: z.array(InputIssueSchema).max(50) }
      : e.retryable
        ? { retryAfterMs: z.int().min(0).max(3_600_000).optional() }
        : {};
  return z.strictObject({
    message: z.literal(e.message),
    code: z.literal(e.rpcCode),
    data: z.strictObject({
      code: z.literal(code),
      httpStatus: z.literal(e.httpStatus),
      retryable: z.literal(e.retryable),
      reason: z.enum(reasons),
      requestId: RequestIdSchema,
      path: ProcedurePathSchema,
      ...extra,
    }),
  });
}

export const ERROR_SCHEMAS = Object.fromEntries(ERROR_CODES.map((c) => [c, errorSchemaFor(c)])) as unknown as Record<ErrorCode, z.ZodType>;

type ErrorOf<C extends ErrorCode> = {
  message: (typeof ERROR_TABLE)[C]['message'];
  code: (typeof ERROR_TABLE)[C]['rpcCode'];
  data: {
    code: C;
    httpStatus: (typeof ERROR_TABLE)[C]['httpStatus'];
    retryable: (typeof ERROR_TABLE)[C]['retryable'];
    reason: ErrorReason<C>;
    requestId: string;
    path: string | null;
    issues?: InputIssue[];
    retryAfterMs?: number;
  };
};
/** An error body member, discriminated by `data.code`. */
export type ApiError = { [C in ErrorCode]: ErrorOf<C> }[ErrorCode];

/** The `error` member of an error response. */
export const ApiErrorSchema = z.union(ERROR_CODES.map((c) => ERROR_SCHEMAS[c]) as [z.ZodType, ...z.ZodType[]]) as unknown as z.ZodType<ApiError>;

export interface MakeErrorOptions {
  readonly requestId: string;
  readonly path: string | null;
  readonly issues?: readonly InputIssue[];
  readonly retryAfterMs?: number;
}

/** Builds a conforming error object. Throws if `reason` does not belong to `code`. */
export function makeApiError<C extends ErrorCode>(code: C, reason: ErrorReason<C>, opts: MakeErrorOptions): ApiError {
  const e = ERROR_TABLE[code];
  if (!(e.reasons as readonly string[]).includes(reason)) throw new Error(`reason ${reason} does not belong to ${code}`);
  const data: Record<string, unknown> = {
    code,
    httpStatus: e.httpStatus,
    retryable: e.retryable,
    reason,
    requestId: opts.requestId,
    path: opts.path,
  };
  if (code === 'BAD_REQUEST') data['issues'] = opts.issues ?? [];
  else if (e.retryable && opts.retryAfterMs !== undefined) data['retryAfterMs'] = opts.retryAfterMs;
  return ApiErrorSchema.parse({ message: e.message, code: e.rpcCode, data });
}

/** Maps Zod issues to the contract's issue list (path and code only; the received value is dropped). */
export function toInputIssues(error: z.ZodError): InputIssue[] {
  return error.issues.slice(0, 50).map((i) => ({
    path: i.path.map((p) => (typeof p === 'symbol' ? '' : String(p))).join('.').replace(/[^A-Za-z0-9_.]/g, '_').slice(0, 200),
    code: /^[a-z_]{1,40}$/.test(i.code) ? i.code : 'custom',
  }));
}
