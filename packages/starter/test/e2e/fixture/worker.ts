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
    return app.fetch(request, env, ctx);
  },
} satisfies ExportedHandler<Bindings>;
