// Cache writes after a mutation (apps/web/src/lib/cache.ts) and the error text shown for a failure
// (apps/web/src/lib/query-status.tsx), without React.
import { QueryClient } from "@tanstack/react-query";
import { TRPCClientError } from "@trpc/client";
import { describe, expect, it } from "vitest";
import i18n from "../../apps/web/src/i18n/config";
import { refreshQuery, upsertListItem } from "../../apps/web/src/lib/cache";
import { ApiResponseError } from "../../apps/web/src/lib/json-fetch";
import { createAppQueryClient } from "../../apps/web/src/lib/query-client";
import { errorMessage } from "../../apps/web/src/lib/error-message";

const key = ["booking", "list"] as const;
const item = (id: string, label: string) => ({ id, label });

describe("upsertListItem", () => {
  it("appends a new item and replaces an existing one, without fetching", async () => {
    const client = createAppQueryClient();
    let fetches = 0;
    await client.fetchQuery({ queryKey: key, queryFn: () => (fetches++, [item("a", "first")]) });
    await upsertListItem(client, { queryKey: key, item: item("b", "second") });
    await upsertListItem(client, { queryKey: key, item: item("a", "changed") });
    expect(client.getQueryData(key)).toEqual([item("a", "changed"), item("b", "second")]);
    expect(fetches).toBe(1);
  });

  it("cancels a read in flight so its older snapshot cannot overwrite the write", async () => {
    const client = createAppQueryClient();
    client.setQueryData(key, [item("a", "first")]);
    let release!: () => void;
    const stale = client.fetchQuery({
      queryKey: key,
      staleTime: 0,
      queryFn: () => new Promise<ReturnType<typeof item>[]>((r) => (release = () => r([item("a", "first")]))),
    });
    await upsertListItem(client, { queryKey: key, item: item("b", "second") });
    release();
    await stale.catch(() => undefined);
    expect(client.getQueryData(key)).toEqual([item("a", "first"), item("b", "second")]);
  });

  it("marks the list stale when nothing is cached, so its next use fetches it", async () => {
    const client = new QueryClient();
    let fetches = 0;
    client.getQueryCache().build(client, { queryKey: key, queryFn: () => (fetches++, [item("x", "server")]) });
    await upsertListItem(client, { queryKey: key, item: item("b", "second") });
    expect(client.getQueryData(key)).toBeUndefined();
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
    expect(fetches).toBe(0);
  });

  it("refreshQuery marks the query stale (an observed query refetches at once)", async () => {
    const client = createAppQueryClient();
    let n = 0;
    await client.fetchQuery({ queryKey: key, queryFn: () => [item(String(++n), "v")] });
    await refreshQuery(client, { queryKey: key });
    expect(client.getQueryState(key)?.isInvalidated).toBe(true);
  });
});

describe("errorMessage", () => {
  const t = (k: string) => i18n.t(k);
  const trpcError = (data: Record<string, unknown>, message = "Server said no.") =>
    TRPCClientError.from({ error: { message, code: -32000, data } } as never);

  it("translates known codes and keeps the message of an exposed 4xx application error", () => {
    expect(errorMessage(trpcError({ code: "NOT_FOUND", httpStatus: 404 }), t, i18n)).toBe("Not found.");
    expect(errorMessage(trpcError({ code: "BAD_REQUEST", httpStatus: 400, applicationCode: "INVALID_SLOT" }, "Slot must be a valid YYYY-MM-DDTHH:MM."), t, i18n)).toBe(
      "Slot must be a valid YYYY-MM-DDTHH:MM.",
    );
  });

  it("never shows the message of a 5xx or an unknown failure", () => {
    expect(errorMessage(trpcError({ code: "TEAPOT", httpStatus: 500 }, "internal canary-55aa"), t, i18n)).toBe("Something went wrong.");
    expect(errorMessage(new Error("internal canary-55aa"), t, i18n)).toBe("Something went wrong.");
  });

  it("reports a connection problem for a network failure or a non-JSON answer", () => {
    expect(errorMessage(new TypeError("Failed to fetch"), t, i18n)).toBe(i18n.t("common.messages.connectionFailed"));
    expect(errorMessage(new Error("wrapped", { cause: new ApiResponseError(502) }), t, i18n)).toBe(i18n.t("common.messages.connectionFailed"));
  });
});
