// Web dev server of the booking fixture for the E2E suite (E38-06): the starter's own config (apps/web/vite.config.ts:
// loopback only, no foreign Host header, loopback CORS, /api and /health proxied to the API on KATA_API_PORT) with the
// fixture's entry page as the root. test/e2e/fixture-stack.ts sets the ports before it loads this file.
import { fileURLToPath } from "node:url";
import { mergeConfig } from "vite";
import base from "../../../apps/web/vite.config.ts";

export default mergeConfig(base, {
  root: fileURLToPath(new URL("./web", import.meta.url)),
  // Its own dependency cache: Playwright runs this server next to `npm run dev`, whose config differs (root), and a
  // shared node_modules/.vite made each server re-optimize and invalidate the other's pre-bundled modules ("504
  // Outdated Optimize Dep" on the welcome screen once the web base imported the design system, E39-02).
  cacheDir: fileURLToPath(new URL("../../../node_modules/.vite-e2e-fixture", import.meta.url)),
  // The entry page imports the fixture's screens from test/fixtures/ and the starter's web base from apps/web/.
  server: { fs: { allow: [fileURLToPath(new URL("../../..", import.meta.url))] } },
});
