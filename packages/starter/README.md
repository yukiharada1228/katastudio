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
| `packages/shared/` | Pure shared types (application errors, text values) |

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
npm test          # runs inside workerd with a local D1 database
npm run build     # wrangler deploy --dry-run --outdir dist (bundles locally, uploads nothing)
```

Everything runs locally. No Cloudflare account, login or remote resource is used.
