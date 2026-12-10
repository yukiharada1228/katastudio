// NEW (KataStudio, E09-03). VideoQ `packages/trpc/src/outputs.ts` is not classified core/optional
// (it aggregates business output schemas); only the three account procedures used here.
import { z } from "zod";

const success = z.object({ success: z.literal(true) });

export const outputSchemas = {
  "account.searchApiKeyStatus": z.object({ has_api_key: z.boolean() }),
  "account.saveSearchApiKey": success,
  "account.deleteSearchApiKey": success,
};
