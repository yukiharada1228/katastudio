# E10-01: structure comparison for ADR-041 (layer / module / VideoQ shape)

Report: `docs/spikes/E10-01.md`. Decision: `planning/src/adrs.txt` ADR-041 (generated to `docs/adr/ADR-041.md`).
Not an npm workspace (own `package.json` + `package-lock.json`; `node_modules/` is not committed). Throwaway
spike code: the production rule schema is E10-03, the production boundaries are E10-02.

## Environment (2026-12-10)

| Item | Version |
|---|---|
| Node.js | v26.13.1 (runs `.ts` directly via type stripping), npm 11.20.0, macOS 26.5 arm64 |
| TypeScript compiler API | `typescript` = `npm:@typescript/typescript6@6.0.2` (`tsc6 -v` prints `Version 6.0.3`; ADR-052) |
| @trpc/server, @trpc/client | 11.36.8 |
| drizzle-orm | 1.0.0-rc.6 (ADR-016) |
| zod | 4.6.7 |

## Commands

```sh
cd spikes/e10-01
npm ci --ignore-scripts
npm test                                    # fixture smoke tests (4) + measurement assertions (6) + edge extraction (3)
npm run measure                             # rewrites results/measure.json (about 25 s)
node src/videoq-extraction.ts > results/videoq-extraction.json
node node_modules/typescript/bin/tsc6 -p fixtures/a-layer/tsconfig.json   # same for a-layer-ctx, b-module, c-videoq, and ./tsconfig.json
```

## Layout

- `fixtures/{a-layer,b-module,c-videoq}/`: the same booking + payment app (create, confirm with payment
  authorization, payment status) in three structures. Each has domain, use-cases, ports, Drizzle and in-memory
  adapters, Drizzle tables (payments has a foreign key to bookings), Zod inputs, tRPC routers, a composition root,
  two web screens (tRPC client calls) and a smoke test through the tRPC router with in-memory adapters.
  - `a-layer`: design document §5 (`packages/{domain,application}/<context>/`, `packages/adapters/`,
    `packages/infrastructure/`, `packages/contracts/`, routers in `apps/api`).
  - `b-module`: design document §29.9 (`packages/modules/<context>/{domain,application,adapters}` + `contracts.ts`
    + `index.ts` as the only public entry; `packages/platform/` for tRPC init and the Db type).
  - `c-videoq`: VideoQ's actual shape (videoq@65e242ef, E09-03 §9): `packages/trpc` with routers, aggregated
    inputs/outputs/contracts and `ctx.call('<procedure>')`; `apps/api/src/{domain,features,persistence/{contracts,d1,memory},db/schema,integrations,trpc/handlers,application/use-case-bus}`.
  - `a-layer-ctx`: a-layer revised after the negatives had been run (the A counterpart of `b-module-split`): one
    schema file per context (`packages/infrastructure/database/schema/<context>.ts`); adapter file names spell
    the context (`*-<context>-repository.ts`).
  - All of them use a consumer-owned `PaymentPort` in booking, wired to payment in the composition root.
- `rules/*.json`: one static rule set per option (element patterns with a `{context}` capture, allow table,
  allowed externals, allowed context pairs, public entry types). The first rule sets (`a-layer`, `b-module`,
  `c-videoq`) were written before the negatives. After the negatives had been run, each option got one revision
  pass: `b-module-split` (tRPC router `adapters/router.ts` as its own element type), `a-layer-ctx` (with the
  `a-layer-ctx` fixture) and `c-videoq-pub` (feature / port / per-table schema as a context's public entry; rules
  only, VideoQ's shape kept). The format is the spike's own; E10-03 defines the real rules.json.
- `negatives/*.json`: 15 violations (N01-N15), the same intent in each option, injected one at a time in memory.
  All were written by the implementer after the B design; N13 and N07 probe A's single schema file and C's missing
  public entry. N14 (`import('...').T` in a type position) and N15 (`import { type X }`, which still loads the
  module at runtime) were added in review.
- Edge semantics (`src/project.ts`): only `import type {…}` / `export type {…}`, `import('...')` type nodes,
  JSDoc `@import` and `/// <reference path>` are type-only. `import { type X }` with only inline `type` specifiers is
  a runtime edge (verbatimModuleSyntax and Node type stripping emit `import {} from '...'`). `import x = require()`
  is an edge too.
- `scenarios/<id>/<option>/`: the after-state files of three typical changes (S1 add a cancel operation, S2 add a
  field, S3 add a new context). `_rules.json` = the change also had to edit the rule set.
- `mapping/e09-03-paths.json`: where each VideoQ-derived file of the E09-03 extraction would go under a-layer and
  b-module (the implementer's assignment, a judgement).
- `src/project.ts` (program + import graph, `ts.resolveModuleName`), `src/rules.ts` (classification, checks,
  Tarjan cycles, rule size), `src/chain.ts` (screen -> procedure -> use-case -> port -> adapter -> table),
  `src/measure.ts`, `src/videoq-extraction.ts`. The analyzed code is never imported or executed by these scripts.
- `results/measure.json`, `results/videoq-extraction.json`, `results/test-run.txt`: raw results.
