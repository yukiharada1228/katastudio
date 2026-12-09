// E26-05 spike: take one backup of a (possibly live) local D1 SQLite file.
// usage: node backup.mjs <method> <live.sqlite> <out>
//   backup-api      node:sqlite backup() with rate=-1 (whole DB in one step = one read snapshot)
//   backup-api-step node:sqlite backup() with the default rate (100 pages/step; restarts if the source changes)
//   vacuum-into     VACUUM INTO on a read-only connection
//   cp-db           copy only <live>.sqlite (what a naive file copy does)
//   cp-all          copy <live>.sqlite, -wal and -shm one after another (not atomic)
// Prints one JSON line: {method, ms, ...}
import { backup, DatabaseSync } from "node:sqlite";
import { copyFileSync, existsSync, renameSync, rmSync, statSync } from "node:fs";
import { open } from "./lib.mjs";

const [method, live, out] = process.argv.slice(2);
// DIRECT=1 writes straight to <out> (no temp name + rename), used by the kill test.
const direct = process.env.DIRECT === "1";
const tmp = direct ? out : `${out}.partial`;
for (const p of [out, `${out}-wal`, `${out}-shm`, `${out}-journal`, tmp, `${tmp}-wal`, `${tmp}-shm`, `${tmp}-journal`]) rmSync(p, { force: true });
const t0 = performance.now();
const info = { method };

if (method === "backup-api" || method === "backup-api-step") {
  const src = open(live);
  let steps = 0;
  const opts = { progress: () => steps++ };
  // node:sqlite rejects rate=-1 (ERR_OUT_OF_RANGE), so "all pages in one step" is a huge positive rate.
  if (method === "backup-api") opts.rate = 2 ** 31 - 1;
  info.pages = await backup(src, tmp, opts);
  info.progress_calls = steps;
  src.close();
  // The copy inherits the WAL flag; switch the copy (never the live DB) to a single self-contained file.
  const t = new DatabaseSync(tmp);
  t.exec("PRAGMA journal_mode=DELETE");
  t.close();
} else if (method === "vacuum-into") {
  const src = open(live);
  src.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  src.close();
} else if (method === "cp-db") {
  copyFileSync(live, tmp);
} else if (method === "cp-all") {
  copyFileSync(live, tmp);
  for (const s of ["-wal", "-shm"]) if (existsSync(live + s)) copyFileSync(live + s, tmp + s);
} else {
  throw new Error(`unknown method ${method}`);
}
// publish atomically: a reader never sees a half-written <out>
if (!direct) {
  for (const s of ["-wal", "-shm"]) if (existsSync(tmp + s)) renameSync(tmp + s, out + s);
  renameSync(tmp, out);
}
info.ms = Math.round(performance.now() - t0);
info.bytes = statSync(out).size;
console.log(JSON.stringify(info));
