# E26-05 spike: consistent backup/restore of the local D1 database

Throwaway measurement code for `docs/spikes/E26-05.md` (ADR-017). Not an npm workspace and not product code.

- `app/`: a minimal Worker + local D1 (`wrangler.jsonc`, `src/worker.js`, `migrations/0001_init.sql`).
  `POST /write` runs one `db.batch()` (= one transaction): 1 order + 3 items + `counters.n += 1`, so every
  consistent snapshot satisfies `counter = count(orders)` and `count(items) = 3 * count(orders)`.
- `writer.mjs`: keeps calling `/write` through `wrangler dev` until a stop file appears.
- `backup.mjs`: one backup of the live file with `backup-api` (node:sqlite `backup()`, all pages in one step),
  `backup-api-step` (default 100 pages/step), `vacuum-into`, `cp-db` (main file only), `cp-all` (main, -wal, -shm).
- `lib.mjs`: `verify()` (integrity_check, foreign_key_check, counts, invariant, d1_migrations), `dbDigest()` (v1, see the report), `seed()`.
- `harness.mjs`: starts/stops `wrangler dev`, runs wrangler with telemetry, update check and cf.json fetch disabled (ADR-016 condition 6).
- `phases.mjs`: the measurements, one phase per letter. Logs (local paths redacted) go to `results/<phase>.log`.

| phase | what |
|---|---|
| a | where the local D1 lives, WAL files after each kind of process exit, empty DB |
| b | each method while the Worker keeps writing (8 trials), then one restore per method through wrangler |
| c | determinism of each method on a quiescent DB, `dbDigest` round trips and negative check |
| r | restore time of `d1 execute --local --file <dump>` by size |
| d | value round trip (64-bit integers, REAL, NUL, Unicode, BLOB) through export/restore and backup API |
| e | FTS5 virtual table |
| g | ~500 MiB DB timings (backup, verify, digest, stop/copy/start, restore) |
| f | killing a backup / export mid-way (needs phase g's DB) |
| h | restore hazards: swapping the file under a running dev server, stale `-wal` |

Everything is local (Miniflare under `work/<phase>/.wrangler/state`). No Cloudflare account, no login, no remote D1.

```sh
npm ci --prefix spikes/e26-05
cd spikes/e26-05
node phases.mjs a
SEED=50000 TRIALS=8 node phases.mjs b
node phases.mjs c
R_SIZES=1000,5000,20000 node phases.mjs r
node phases.mjs d
node phases.mjs e
node phases.mjs g
node phases.mjs f
node phases.mjs h
```

Requires macOS/Linux, Node 26 (node:sqlite with `backup()`), `/usr/bin/sqlite3`, port 8799 free, and ~3 GB free disk for phase g.
