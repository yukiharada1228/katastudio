import { TRPCError, type TRPC_ERROR_CODE_KEY } from "@trpc/server";
import { toHttpError } from "../http/errors";

export function rpcError(
  code: TRPC_ERROR_CODE_KEY,
  message: string,
  cause?: unknown,
): never {
  throw new TRPCError({ code, message, cause });
}

export function apiStatusToTrpcCode(status: number): TRPC_ERROR_CODE_KEY {
  switch (status) {
    case 400:
      return "BAD_REQUEST";
    case 401:
      return "UNAUTHORIZED";
    case 403:
      return "FORBIDDEN";
    case 404:
      return "NOT_FOUND";
    case 409:
      return "CONFLICT";
    case 410:
      return "CONFLICT";
    case 412:
      return "PRECONDITION_FAILED";
    case 413:
      return "PAYLOAD_TOO_LARGE";
    case 429:
      return "TOO_MANY_REQUESTS";
    case 503:
      return "INTERNAL_SERVER_ERROR";
    default:
      return "INTERNAL_SERVER_ERROR";
  }
}

function normalizeError(error: unknown): never {
  if (error instanceof TRPCError) throw error;
  const failure = toHttpError(error);
  if (failure) {
    throw new TRPCError({
      code: apiStatusToTrpcCode(failure.status),
      message: failure.expose ? failure.message : "Request failed",
      // Like the HTTP handler (../http/error-handler.ts): a failure that is not exposed keeps its details server-side.
      cause: { appCode: failure.code, details: failure.expose ? failure.details : undefined, cause: error },
    });
  }
  throw error;
}

/** A procedure failure as tRPC reports it: application errors are mapped, anything else stays internal. */
export function toTrpcFailure(error: TRPCError): TRPCError {
  if (error.code !== "INTERNAL_SERVER_ERROR" || toHttpError(error.cause) === null) return error;
  try {
    return normalizeError(error.cause);
  } catch (mapped) {
    return mapped as TRPCError;
  }
}

export function requireUserId(userId: string | null): string {
  if (userId === null) {
    return rpcError("UNAUTHORIZED", "Authentication credentials were not provided.");
  }
  return userId;
}
