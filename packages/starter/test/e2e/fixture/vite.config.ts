// Web dev server of the booking fixture for the E2E suite (E38-06): the starter's own config (apps/web/vite.config.ts:
// loopback only, no foreign Host header, loopback CORS, /api and /health proxied to the API on KATA_API_PORT) with the
// fixture's entry page as the root. test/e2e/fixture-stack.ts sets the ports before it loads this file.
import { fileURLToPath } from "node:url";
import { mergeConfig } from "vite";
import base from "../../../apps/web/vite.config.ts";

export default mergeConfig(base, {
  root: fileURLToPath(new URL("./web", import.meta.url)),
  // The entry page imports the fixture's screens from test/fixtures/ and the starter's web base from apps/web/.
  server: { fs: { allow: [fileURLToPath(new URL("../../..", import.meta.url))] } },
});
