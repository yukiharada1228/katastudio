// Workers entry of the booking fixture's API for the E2E suite (E38-06): the starter's Hono app (apps/api/src/app.ts,
// with its loopback Host check, limits and error contract) around the fixture router on the local D1 database of
// `wrangler dev`. The fixture has no migration (test/fixtures/booking/README.md), so the tables are created from the
// fixture's DDL (the same statements the API tests use) before the first request is served. Test setup only: an app
// gets its tables from its migrations.
import { createApp } from "../../../apps/api/src/app";
import type { Bindings } from "../../../apps/api/src/bindings";
import { compose } from "../../../test/fixtures/booking/apps/api/src/composition";
import { createAppRouter } from "../../../test/fixtures/booking/apps/api/src/router";
import { BOOKING_TABLES_DDL } from "../../../test/fixtures/booking/packages/modules/booking/test/d1-table";

const app = createApp((env) => createAppRouter(compose(env)));

const CREATE_IF_MISSING = BOOKING_TABLES_DDL.map((ddl) => ddl.replace(/^CREATE TABLE /, "CREATE TABLE IF NOT EXISTS "));

// Per isolate. Not a shared promise: workerd does not let one request wait on I/O started by another.
let tablesReady = false;

export default {
  async fetch(request, env, ctx) {
    if (!tablesReady) {
      await env.DB.batch(CREATE_IF_MISSING.map((ddl) => env.DB.prepare(ddl)));
      tablesReady = true;
    }
    const response = await app.fetch(request, env, ctx);
    // The negative run of the artifact scan only (test/e2e/fixture-stack.ts, KATA_E2E_CANARY_LEAK=1).
    const leak = env as Bindings & { KATA_E2E_CANARY?: string; KATA_E2E_CANARY_LEAK?: string };
    if (leak.KATA_E2E_CANARY_LEAK !== "1" || leak.KATA_E2E_CANARY === undefined) return response;
    const leaked = new Response(response.body, response);
    leaked.headers.set("x-kata-e2e-canary", leak.KATA_E2E_CANARY);
    return leaked;
  },
} satisfies ExportedHandler<Bindings>;
