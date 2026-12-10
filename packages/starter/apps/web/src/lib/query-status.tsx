// Loading, offline and error states of a query. Visual form is minimal on purpose (the design system is applied by
// E39-02); the roles carry the meaning. The message of a failure comes from ./error-message (a separate file, so
// that this one exports components only: Vite fast refresh, E38-03).
import type { UseQueryResult } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { errorMessage } from "./error-message";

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
