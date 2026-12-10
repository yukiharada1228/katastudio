# kata-starter

The template of a KataStudio generated app. This version holds the API base only: a Hono app on Cloudflare
Workers (run locally with workerd), tRPC procedures with Zod input/output, the error contract and the
composition root. The web app, persistence, authentication and the quality setup are added by later steps.

## Layout (ADR-041)

| Path | Role |
|---|---|
| `apps/api/src/index.ts` | Workers entry |
| `apps/api/src/app.ts` | Hono assembly: `/health`, `/api/trpc/*`, error handlers |
| `apps/api/src/router.ts` | All module routers and the `AppRouter` type |
| `apps/api/src/composition.ts` | Composition root: bindings to adapters and ports (no queries) |
| `apps/api/src/bindings.ts` | Workers bindings (`DB`: local D1) |
| `packages/modules/<context>/` | A module: `domain/`, `application/`, `adapters/` (incl. `router.ts`), `contracts.ts`, `index.ts` |
| `packages/platform/` | Technical base: tRPC init and error mapping, HTTP error contract, D1 connection, input parts |
| `packages/shared/` | Pure shared types: `result.ts` (`Result`), `domain-kit.ts` (type-only markers of domain elements, ADR-007), application errors, text values |
| `test/fixtures/booking/` | Example module with a port (domain, use-cases, Drizzle and in-memory adapters, composition). A fixture, not shipped |

## Boundaries (E10-02)

- `domain/` is pure: types, operations and errors declared with `packages/shared/domain-kit.ts`, returning `Result`.
  No package, no I/O, no clock.
- `application/` holds the use-cases and the ports they need (`ports.ts`), in domain types only. A use-case returns
  `Result`; a port that throws becomes a failure the use-case defines.
- `adapters/` implements the ports (Drizzle, in-memory) and the tRPC router. Only `apps/api/src/composition.ts`
  binds ports to adapters, from the bindings, without running a query.
- A module's `index.ts` exports by name what the outside wires or reads (router factory, adapter factories and
  deps types for the composition root, tables), not its domain operations or use-cases, and never `export *`.
- Checked by `npm run typecheck` (`tsconfig.inner.json`: shared, domain and application without Workers types and
  without packages), `npm run lint` (import restrictions of the inner layers, interim until the rule analyzer) and
  `test/boundaries/` (both fail on an injected drizzle-orm / hono import; a relative path into `node_modules` and
  triple-slash references are caught by ESLint only). See `test/fixtures/booking/README.md`.

## Error contract

- tRPC: failures keep tRPC's shape. `data.applicationCode` carries the application code (`VALIDATION_ERROR` for
  invalid input, with `data.details` per field), and internal failures are a fixed `500` with
  `"An internal server error occurred."`, without stack, details or cause.
- Other routes: `{ "error": { "code", "message", "details"? } }` with the status of the failure.
- Application failures (`packages/shared/application-errors.ts`) map to HTTP: validation 400, unauthorized 401,
  forbidden 403, not_found 404, conflict 409, too_large 413, unavailable 503 (500 through tRPC).

## Scripts

```sh
npm ci            # .npmrc keeps dependency install scripts off
npm run typecheck
npm run lint
npm test          # API and adapters inside workerd with a local D1 database; domain and use-cases in Node
                  # without I/O (*.unit.test.ts); boundary checks on a copy of the template (test/boundaries)
npm run build     # wrangler deploy --dry-run --outdir dist (bundles locally, uploads nothing)
```

Everything runs locally. No Cloudflare account, login or remote resource is used.
