// The message shown for a failed query or mutation (used by ./query-status and by screens for mutations).
import { getApiError } from "./api-error";
import { ApiResponseError } from "./json-fetch";

interface Translator {
  (key: string): string;
}
interface MessageCatalog {
  exists(key: string): boolean;
}

/**
 * The text to show for a failed request. Known error codes are translated; an application error the server chose
 * to expose (4xx) keeps its message; anything else gets a fixed text, so no internal detail reaches the screen.
 */
export function errorMessage(error: unknown, t: Translator, catalog: MessageCatalog): string {
  if (isConnectionFailure(error)) return t("common.messages.connectionFailed");
  const apiError = getApiError(error);
  if (apiError === undefined) return t("common.messages.unknownError");
  const key = `errors.${apiError.code}`;
  if (catalog.exists(key)) return t(key);
  const status = (error as { data?: { httpStatus?: unknown } }).data?.httpStatus;
  if (typeof status === "number" && status >= 400 && status < 500 && apiError.message) return apiError.message;
  return t("common.messages.unknownError");
}

/**
 * The request did not get an API answer: fetch rejected (it rejects with a TypeError when the network is down) or
 * the answer was not JSON (a proxy or edge page, json-fetch.ts). The tRPC client wraps either as the error's cause.
 */
function isConnectionFailure(error: unknown): boolean {
  for (let current: unknown = error, depth = 0; current instanceof Error && depth < 3; current = current.cause, depth++) {
    if (current instanceof ApiResponseError || current instanceof TypeError) return true;
  }
  return false;
}
