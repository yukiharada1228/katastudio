import type { Context } from "hono";
import { accountCredentials } from "../../integrations/account-credentials";
import type { AppEnv } from "../../types/bindings";
import { requireUserId, rpcError, type HandlersFor } from "./shared";

export function accountHandlers(
  c: Context<AppEnv>,
  authenticatedUserId: string | null,
): HandlersFor<"account"> {
  const userId = () => requireUserId(authenticatedUserId);
  const credentials = accountCredentials(c.env, userId);
  return {
    "account.searchApiKeyStatus": async () => {
      const has = await credentials.status();
      if (has === null) return rpcError("NOT_FOUND", "User not found");
      return { has_api_key: has };
    },
    "account.saveSearchApiKey": async ({ apiKey }) => {
      const ok = await credentials.save(apiKey);
      if (!ok) return rpcError("NOT_FOUND", "User not found");
      return { success: true };
    },
    "account.deleteSearchApiKey": async () => {
      const ok = await credentials.remove();
      if (!ok) return rpcError("NOT_FOUND", "User not found");
      return { success: true };
    },
  };
}
