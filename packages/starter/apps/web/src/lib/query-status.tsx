// Loading, offline and error states of a query, and the message shown for a failed query or mutation. Visual
// form is minimal on purpose (the design system is applied by E39-02); the roles carry the meaning.
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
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

export interface QueryStatusProps<TData, TError> {
  readonly query: Pick<UseQueryResult<TData, TError>, "data" | "error" | "status" | "fetchStatus" | "refetch">;
  readonly children: (data: TData) => ReactNode;
}

/** Renders the data of a query, or its loading, offline or error state. */
export function QueryStatus<TData, TError>({ query, children }: QueryStatusProps<TData, TError>): ReactNode {
  const { t, i18n } = useTranslation();
  if (query.status === "success") return children(query.data as TData);
  if (query.status === "error") {
    return (
      <div role="alert">
        <p>{errorMessage(query.error, t, i18n)}</p>
        <button type="button" onClick={() => void query.refetch()}>
          {t("common.retry")}
        </button>
      </div>
    );
  }
  // TanStack Query pauses a fetch while the browser is offline and resumes it when the connection is back.
  if (query.fetchStatus === "paused") return <p role="status">{t("common.messages.offline")}</p>;
  return <p role="status">{t("common.loading")}</p>;
}
