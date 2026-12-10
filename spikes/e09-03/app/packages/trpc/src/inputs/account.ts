import { z } from "zod";

export const accountInputSchemas = {
  "account.searchApiKeyStatus": z.undefined(),
  "account.saveSearchApiKey": z.object({ apiKey: z.string().min(1) }),
  "account.deleteSearchApiKey": z.undefined(),
};
