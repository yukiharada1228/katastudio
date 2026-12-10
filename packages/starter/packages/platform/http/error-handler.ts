// Hono handlers that turn every failure of a non-tRPC route into the error contract (errors.ts).
import type { Context } from "hono";
import { HTTPException } from "hono/http-exception";
import { toHttpError, errorBody, INTERNAL_ERROR_MESSAGE } from "./errors";

/** Logs only what identifies the failure. Messages and stacks can contain SQL parameters, e-mails or tokens. */
export function logInternalError(fields: Record<string, unknown>, error: unknown): void {
  console.error(JSON.stringify({ level: "error", ...fields, errorName: error instanceof Error ? error.name : typeof error }));
}

export function handleError(error: Error, c: Context): Response {
  const failure = toHttpError(error);
  if (failure) {
    if (failure.status >= 500) logInternalError({ path: c.req.path, code: failure.code }, error);
    const message = failure.expose && failure.status < 500 ? failure.message : INTERNAL_ERROR_MESSAGE;
    const details = failure.expose && failure.status < 500 ? failure.details : undefined;
    return c.json(errorBody(failure.code, message, details), failure.status);
  }
  if (error instanceof HTTPException && error.status < 500) {
    // Raised by Hono middleware (e.g. a malformed request). Its message is written by the framework, not by us.
    return c.json(errorBody(`HTTP_${error.status}`, error.message || "Request failed"), error.status);
  }
  logInternalError({ path: c.req.path, code: "INTERNAL_SERVER_ERROR" }, error);
  return c.json(errorBody("INTERNAL_SERVER_ERROR", INTERNAL_ERROR_MESSAGE), 500);
}

export function handleNotFound(c: Context): Response {
  return c.json(errorBody("NOT_FOUND", "Not found"), 404);
}
