// The HTTP error contract of the generated API (non-tRPC routes, and the source of tRPC error codes).
// Every error response body is `{ "error": { "code", "message", "details"? } }`. Internal failures never carry
// their message, stack or cause to the client.
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ApplicationError, type FailureKind } from "../../shared/application-errors";

export interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export function errorBody(code: string, message: string, details?: unknown): ErrorBody {
  return details === undefined ? { error: { code, message } } : { error: { code, message, details } };
}

/** HTTP status for each application failure kind (application/errors stays free of HTTP). */
export const statusOfFailure: Readonly<Record<FailureKind, ContentfulStatusCode>> = {
  validation: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  too_large: 413,
  unavailable: 503,
};

/** An error that is already expressed in HTTP terms. `expose: false` replaces the message for the client. */
export class HttpError extends Error {
  override readonly name = "HttpError";

  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
    readonly expose = true,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

/** Translates an application failure at the transport boundary; anything else is not a known failure (null). */
export function toHttpError(error: unknown): HttpError | null {
  if (error instanceof HttpError) return error;
  if (error instanceof ApplicationError) {
    return new HttpError(statusOfFailure[error.kind], error.code, error.message, error.expose, error.details);
  }
  return null;
}

export const INTERNAL_ERROR_MESSAGE = "An internal server error occurred.";
