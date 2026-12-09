# E26-03 spike: Drizzle version x Wrangler local D1 migrations

Throwaway measurement code for `docs/spikes/E26-03.md` (ADR-016). Not an npm workspace and not product code.

- `v045/`: drizzle-orm 0.45.4 + drizzle-kit 0.31.11 + wrangler 4.167.0 (default `migrations_dir` only)
- `v1rc/`: drizzle-orm 1.0.0-rc.6 + drizzle-kit 1.0.0-rc.6 + wrangler 4.167.0 (`migrations_pattern = "migrations/*/migration.sql"`)
- `schema/step1..4.ts`: the same schema steps for both (create, add column, rename column, NOT NULL = table rebuild of a CASCADE parent)
- `run.sh`: the whole procedure (generate, apply --local, list, re-apply, d1_migrations, failure mid-way, edited applied file, D1 driver test)
- `driver.mjs`: Drizzle `db.transaction()` / `db.batch()` against the local D1 binding (wrangler `getPlatformProxy`)
- `egress.sh` + `proxy-log.mjs`: records which outbound connections `wrangler d1 migrations apply --local` makes under different telemetry/banner/cf-fetch settings. All traffic goes to a 127.0.0.1 proxy that logs and refuses it, so nothing leaves the machine (`results/egress/transcript.log`)
- `rename-045.exp`: answers drizzle-kit 0.31's interactive rename prompt (it has no non-interactive option)
- `results/<variant>/transcript.log`: the recorded run (local paths redacted), `results/<variant>/migrations-step1-4/`: the generated folder

Everything is local (Miniflare under `<variant>/.wrangler/state`). No Cloudflare account, no login, no remote D1.

```sh
npm ci --prefix spikes/e26-03/v045
npm ci --prefix spikes/e26-03/v1rc
bash spikes/e26-03/run.sh v045
bash spikes/e26-03/run.sh v1rc
bash spikes/e26-03/egress.sh
```

`run.sh` deletes and recreates `<variant>/migrations`, `<variant>/src`, `<variant>/.wrangler` and `results/<variant>/` on every run.
Requires macOS/Linux bash, Node 26, and `/usr/bin/expect` (for the 0.31 rename prompt).
