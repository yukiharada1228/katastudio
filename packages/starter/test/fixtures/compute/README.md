# Compute fixture (E11-02)

How an app uses the optional Python compute service (`packages/starter-python` in KataStudio, ADR-009, design doc
§6.1): an Inference Port in the application layer, its HTTP adapter over a client generated from the service's
`openapi.json`, and the result checked (Zod, then the domain) before a Drizzle repository stores it in D1. Laid out
as an app root, like `test/fixtures/booking/`.

| Path | Layer | Role |
|---|---|---|
| `services/compute/openapi.json` | (contract) | Copy of the service's committed contract, where an app would keep the service. KataStudio's root test `tests/framework/compute-client.test.ts` requires it to equal `packages/starter-python/openapi.json` byte for byte |
| `packages/modules/statistics/domain/summary.ts` | domain | `Sample` (1 to 10000 finite numbers), `Summary`, `acceptSummary`: a computed result is accepted only if its count, min and max are those of the sample and stdev is not negative |
| `packages/modules/statistics/application/ports.ts` | application | `InferencePort` (the Inference Port: `summarize(sample)` returns a `Result`, never throws), `InferenceFailure`, `SummaryRepository`, the deps |
| `packages/modules/statistics/application/compute-summary.ts` | application | Use-cases: sample → port → `acceptSummary` → repository; every failure stores nothing. List with a bounded limit |
| `packages/modules/statistics/adapters/compute-http/kata-compute.generated.ts` | adapter | Generated client: Zod schemas of the contract and the operation descriptors. Do not edit |
| `packages/modules/statistics/adapters/compute-http/http-inference.ts` | adapter | The Inference Port over HTTP: `callCompute` (platform) with the generated `endpoints.summarize`, failures mapped to `InferenceFailure` |
| `packages/modules/statistics/adapters/schema.ts`, `drizzle-summary-repository.ts`, `in-memory-summary-repository.ts` | adapter | Table `statistics_summaries`, the standard Drizzle repository (E29-01) and its in-memory twin |
| `packages/modules/statistics/adapters/router.ts`, `contracts.ts`, `index.ts` | http-adapter, contracts, module-public | `statistics.summarize` (mutation) and `statistics.list` (query) |
| `apps/api/src/bindings.ts` | app-api | The starter's bindings plus `COMPUTE_URL` (optional, a plain variable) |
| `apps/api/src/composition.ts`, `router.ts`, `db-schema.ts` | composition, api-router, db-schema | Wiring. The composition root builds the adapters only; it neither queries D1 nor calls the service |
| `packages/modules/statistics/test/` | (tests) | Domain and use-case (`*.unit.test.ts`), repository contract on D1 and in memory, `d1-table.ts` (the migration's SQL) |

Where the pieces sit (ADR-041): the Inference Port is the module's (`application/ports.ts`, the issue's
`packages/application/ports/inference.ts`), the adapter is the module's (`adapters/compute-http/`, the issue's
`packages/adapters/inference-http/`), because both speak this module's domain types. What does not depend on a
module is platform: the HTTP client with the deadline, size cap, loopback check and error mapping
(`packages/platform/compute/http-client.ts`) and the generator (`scripts/compute/generate-client.ts`).

## Generated client

```sh
node scripts/compute/generate-client.ts --input services/compute/openapi.json \
  --output packages/modules/<context>/adapters/compute-http/kata-compute.generated.ts        # write
node scripts/compute/generate-client.ts --input ... --output ... --check                    # exit 1 if stale
```

The generator has no dependency (Node built-ins only) and emits Zod 4 (already a dependency of the starter). It
supports the subset of OpenAPI 3.1 that the service's Pydantic models produce (objects with `additionalProperties:
false` → `z.strictObject`, arrays with item bounds, numbers and integers with bounds, string enums and consts,
`anyOf`, local `$ref`, JSON bodies, `200` and one shared error schema for 4xx / 5xx) and fails on anything else with
the JSON pointer, instead of dropping a constraint. Output is deterministic (sorted schemas, properties and
operations). See ADR-009 for why no generator package was added.

## Runtime behavior

- `COMPUTE_URL` must be `http://` on a loopback address (`127.0.0.0/8`, `[::1]`, `localhost`) without credentials,
  query or fragment (ADR-050: the service runs on this PC). Missing or anything else: the app starts and every other
  procedure works; `statistics.summarize` answers `COMPUTE_NOT_CONFIGURED` without sending anything.
- Deadline 5 s per call (connection, headers and body); responses over 1 MiB, of another content type or status, or
  failing the generated schema are a contract violation. Redirects are not followed.
- Errors to the client: `COMPUTE_UNAVAILABLE` (not started, timeout, 5xx), `COMPUTE_REJECTED` (the service's 413 /
  422 error shape), `COMPUTE_CONTRACT_VIOLATION` (a response outside the contract, or a result that does not
  describe the sample), `INVALID_SAMPLE` (checked before the call). The service's messages never reach the client.
- The service receives only the request body. It gets no binding, database setting, credential or callback, and no
  procedure of the app offers generic database access (DB-12).

## Tests

- `test/compute-fixture.test.ts` (workerd, local D1): the app over HTTP with a controlled fetch in place of the
  service: AT01, AT02 (13 kinds of response outside the contract), timeout, service down, 422 / 500, no service.
- `test/compute/http-client.test.ts` (Node): the platform client and the adapter against the service mocked with
  MSW, a stalled body, a closed port, and the loopback rule.
- `test/compute/generate-client.test.ts` (Node): the committed client is current, `--check` fails on drift, the
  output is deterministic, unsupported input fails.
- `test/compute/python-compute.test.ts` (Node): `npm run db:generate` / `db:migrate:local` on a copy of the app
  with this module's schema (the generated SQL must equal `d1-table.ts`), then the real service started with uv
  (`uv run --frozen python -m app`, loopback) and the app storing through Drizzle into that local D1 (Wrangler's
  platform proxy). Skipped without uv or `../starter-python`, unless `KATA_REQUIRE_PYTHON_COMPUTE=1` (CI).

It is a fixture, not part of the template: the generated app ships no example business table (design doc v0.10
§3), and Python is optional. The shims under `packages/shared/` and `packages/platform/` re-export the starter's own
files, as in the booking fixture.
