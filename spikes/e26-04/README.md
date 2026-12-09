# E26-04 spike: table rebuild vs FK / ON DELETE CASCADE on Wrangler local D1

Report: [docs/spikes/E26-04.md](../../docs/spikes/E26-04.md). Not an npm workspace; dependencies are pinned here
(drizzle-orm / drizzle-kit 1.0.0-rc.6, wrangler 4.167.0, same as ADR-016).

```sh
cd spikes/e26-04
npm ci --ignore-scripts
npm test                    # detector unit tests (no wrangler), node --test test/detect.test.mjs
npm run test:d1             # local D1 integration test: drizzle rebuild loses child rows, recipe R2 keeps them (~15 s)
node run.mjs [filter]       # all 37 scenarios + PRAGMA probes -> results/ (~80 s, 4 in parallel)
node bin/detect.mjs <drizzle migrations dir>   # reusable detector over a drizzle-kit 1.0 migrations folder
node probe-replace.mjs      # REPLACE / schema-qualified / WITH probes on local D1 -> results/replace-probe.json (~65 s)
```

Everything is local (`wrangler d1 ... --local --persist-to .work/<scenario>/state`). No Cloudflare login, no remote D1.
Wrangler is started with `WRANGLER_SEND_METRICS=false`, `WRANGLER_HIDE_BANNER=true`, `CLOUDFLARE_CF_FETCH_ENABLED=false`
(ADR-016 condition 6). `.work/` holds the throw-away databases and is git-ignored.

| path | content |
|---|---|
| `schema/schema.ts` | fixture schema: CASCADE (with grandchild), SET NULL, RESTRICT, NO ACTION, self FK, composite FK, no FK. `STEP=2` makes one column NOT NULL in every parent (forces drizzle-kit to rebuild) |
| `lib/recipes.mjs` | R0 (drizzle output verbatim), R1 (legacy_alter_table rename-away), R2 (backup -> empty -> rebuild -> restore) and the FK / row guards |
| `lib/detect.mjs` | the detector (FK-graph simulation per statement; unrecognised statements are `unknown`, never `safe`) |
| `probe-replace.mjs` | review follow-up: REPLACE / `main.`-qualified / `WITH ... DELETE` on an FK parent, local D1 |
| `lib/d1local.mjs` | wrangler local D1 helpers |
| `results/` | `results.json` (raw), `summary.md`, the exact SQL of every scenario in `migrations/`, drizzle-kit output in `drizzle-generated/`, `detect-cli.log` |
