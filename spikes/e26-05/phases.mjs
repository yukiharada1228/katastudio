// E26-05 spike phases. usage: node phases.mjs <a|b|c|d|e|f|g|h>
// Everything is local: wrangler dev / d1 --local under spikes/e26-05/work/, results in results/<phase>.log
import { copyFileSync, existsSync, readFileSync, rmSync, statSync, mkdirSync, writeFileSync, renameSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { verify, dbDigest, seed, loadDump, open } from "./lib.mjs";
import { HERE, WORK, WRANGLER, ENV, setLog, log, freshApp, d1File, wrangler, node, listState, startDev, stopDev, stats, startWriter, sleep } from "./harness.mjs";

const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const mib = (b) => +(b / 1048576).toFixed(1);
const tmpDir = (name) => {
  const d = join(WORK, name);
  rmSync(d, { recursive: true, force: true });
  mkdirSync(d, { recursive: true });
  return d;
};
const backupFile = (method, live, out) => JSON.parse(node(["backup.mjs", method, live, out]));
const exportDump = (app, out) => {
  rmSync(out, { force: true });
  const r = wrangler(app, ["d1", "export", "spike", "--local", "--output", out], { quiet: true });
  return { status: r.status, ms: r.ms, bytes: existsSync(out) ? statSync(out).size : null, err: r.status ? r.out.split("\n").filter((l) => /rror/.test(l)).slice(0, 3).join(" | ") : undefined };
};
// Restore a SQL dump the documented way: d1 execute --local --file into a fresh app.
const restoreDump = (name, dump) => {
  const app = freshApp(name);
  const r = wrangler(app, ["d1", "execute", "spike", "--local", "--file", dump, "--yes"], { quiet: true });
  return { app, status: r.status, ms: r.ms };
};
// Restore a file backup: create the empty local D1 (to learn Miniflare's file name), then swap the file in
// while no wrangler process is running, removing any -wal/-shm that belong to the old file.
const restoreFile = (name, backup) => {
  const app = freshApp(name);
  wrangler(app, ["d1", "execute", "spike", "--local", "--command", "SELECT 1"], { quiet: true });
  const target = d1File(app);
  const t0 = performance.now();
  for (const s of ["", "-wal", "-shm"]) rmSync(target + s, { force: true });
  copyFileSync(backup, target + ".restore-tmp");
  renameSync(target + ".restore-tmp", target);
  return { app, target, ms: Math.round(performance.now() - t0) };
};
const wranglerCounts = (app) => {
  const r = wrangler(app, ["d1", "execute", "spike", "--local", "--json", "--command", "SELECT (SELECT count(*) FROM orders) AS orders, (SELECT count(*) FROM items) AS items, (SELECT n FROM counters WHERE name='orders') AS counter"], { quiet: true });
  try {
    return JSON.parse(r.out.slice(r.out.indexOf("["))).at(0).results.at(0);
  } catch {
    return { error: r.out.slice(-300) };
  }
};
const pendingMigrations = (app) => {
  const r = wrangler(app, ["d1", "migrations", "list", "spike", "--local"], { quiet: true });
  return /No migrations to apply/.test(r.out) ? "none pending" : r.out.split("\n").filter((l) => /\.sql/.test(l)).join(" ");
};

async function phaseA() {
  setLog("a-location-wal-empty");
  const app = freshApp("a");
  log("## A1 before any command:", listState(app));
  wrangler(app, ["d1", "execute", "spike", "--local", "--command", "SELECT 1"]);
  log("## A2 after `d1 execute --local SELECT 1` (empty DB, no migrations):", listState(app));
  const empty = d1File(app);
  log("D1 file (relative):", empty.slice(app.length + 1).replace(/[0-9a-f]{64}/, "<64hex>"), "name:", empty.match(/[0-9a-f]{64}/)[0]);
  log("verify(empty):", verify(empty));
  log("dbDigest(empty):", dbDigest(empty));
  const ed = join(app, "empty.sql");
  log("export(empty):", exportDump(app, ed), "content:", JSON.stringify(readFileSync(ed, "utf8")));
  const re = restoreDump("a-restore-empty", ed);
  log("restore(empty dump):", { status: re.status, ms: re.ms }, "digest:", dbDigest(d1File(re.app)));

  wrangler(app, ["d1", "migrations", "apply", "spike", "--local"]);
  log("## A3 after `d1 migrations apply --local`:", listState(app));
  const live = d1File(app);
  const only = join(app, "only-db.sqlite");
  copyFileSync(live, only);
  log("copy of <db>.sqlite only (no -wal) -> tables:", new DatabaseSync(only, { readOnly: true }).prepare("SELECT count(*) AS n FROM sqlite_schema").get(), "verify:", verify(only));
  log("live (read-only open, WAL applied) verify:", verify(live));

  const dev = await startDev(app);
  log(`## A4 wrangler dev started in ${dev.ms} ms:`, listState(app));
  const w = startWriter(join(app, "stop"), 8);
  await sleep(3000);
  log("writer:", await w.stop(), "stats:", await stats());
  log("## A5 while dev runs after writes:", listState(app));
  const only2 = join(app, "only-db-2.sqlite");
  copyFileSync(live, only2);
  log("copy of <db>.sqlite only while dev runs -> verify:", verify(only2));
  log(`## A6 stop dev with SIGINT took ${await stopDev(dev)} ms:`, listState(app));
  log("verify after clean stop:", verify(live));

  const dev2 = await startDev(app);
  const w2 = startWriter(join(app, "stop"), 8);
  await sleep(2000);
  const ws = await w2.stop();
  const before = await stats();
  log("writer:", ws, "stats before kill:", before);
  log(`## A7 SIGKILL dev process group took ${await stopDev(dev2, "SIGKILL")} ms:`, listState(app));
  const only3 = join(app, "only-db-3.sqlite");
  copyFileSync(live, only3);
  log("copy of <db>.sqlite only after SIGKILL -> verify:", verify(only3));
  log("live after SIGKILL (read-only open replays WAL) verify:", verify(live));
}

// B: consistency of each method while the Worker keeps writing.
const METHODS = ["export", "backup-api", "backup-api-step", "vacuum-into", "sqlite3-cli-backup", "cp-db", "cp-all"];
async function takeBackup(method, app, out) {
  const live = d1File(app);
  if (method === "export") return exportDump(app, out);
  if (method === "sqlite3-cli-backup") {
    for (const s of ["", "-wal", "-shm", "-journal"]) rmSync(out + s, { force: true });
    const t0 = performance.now();
    const r = (await import("node:child_process")).spawnSync("/usr/bin/sqlite3", ["-readonly", live, `.backup '${out}'`], { encoding: "utf8" });
    return { status: r.status, ms: Math.round(performance.now() - t0), err: r.stderr.trim() || undefined, bytes: existsSync(out) ? statSync(out).size : null };
  }
  try {
    return { status: 0, ...backupFile(method, live, out) };
  } catch (e) {
    return { status: 1, err: String(e).slice(0, 300) };
  }
}
function checkBackup(method, out, dir) {
  if (method === "export") {
    const f = join(dir, "dump-loaded.sqlite");
    rmSync(f, { force: true });
    try {
      loadDump(readFileSync(out, "utf8"), f);
    } catch (e) {
      return { load_error: String(e).slice(0, 200) };
    }
    return verify(f);
  }
  return verify(out);
}

async function phaseB() {
  setLog("b-concurrent");
  const trials = Number(process.env.TRIALS ?? 8);
  const app = freshApp("b");
  wrangler(app, ["d1", "migrations", "apply", "spike", "--local"]);
  const seedN = Number(process.env.SEED ?? 200_000);
  let t0 = performance.now();
  seed(d1File(app), seedN, 64);
  log(`seeded ${seedN} orders (${seedN * 3} items) in ${Math.round(performance.now() - t0)} ms; verify:`, verify(d1File(app)));
  const dev = await startDev(app);
  const dir = tmpDir("b-out");
  const w = startWriter(join(app, "stop"), 8);
  await sleep(1500);
  const summary = {};
  for (let t = 1; t <= trials; t++) {
    for (const m of METHODS) {
      const out = join(dir, `${m}.${m === "export" ? "sql" : "sqlite"}`);
      const s0 = await stats();
      const r = await takeBackup(m, app, out);
      const s1 = await stats();
      let v;
      try {
        v = r.status === 0 ? checkBackup(m, out, dir) : { error: r.err };
      } catch (e) {
        v = { error: `verify failed: ${String(e).slice(0, 200)}` };
      }
      const ok = v.integrity === "ok" && v.invariant_ok === true && v.foreign_key_violations === 0 && v.migrations?.length === 1;
      const inWindow = v.counter >= s0.counter && v.counter <= s1.counter;
      log(`trial ${t} ${m}:`, { ...r, integrity: v.integrity, orders: v.orders, items: v.items, counter: v.counter, invariant_ok: v.invariant_ok, fk: v.foreign_key_violations, migrations: v.migrations?.length, live_counter_before: s0.counter, live_counter_after: s1.counter, snapshot_within_window: inWindow, error: v.error ?? v.load_error });
      const k = (summary[m] ??= { trials: 0, ok: 0, snapshot_within_window: 0, ms: [] });
      k.trials++;
      if (ok) k.ok++;
      if (inWindow) k.snapshot_within_window++;
      k.ms.push(r.ms);
    }
  }
  const ws = await w.stop();
  log("writer:", ws, "final live stats:", await stats());
  for (const k of Object.values(summary)) k.ms = { min: Math.min(...k.ms), max: Math.max(...k.ms) };
  log("SUMMARY (ok = integrity ok + invariant + 0 FK violations + d1_migrations 1 row):", summary);

  // One full restore per method through wrangler, while writes continue on the source.
  const w2 = startWriter(join(app, "stop"), 8);
  for (const m of METHODS) {
    const out = join(dir, `restore-src-${m}.${m === "export" ? "sql" : "sqlite"}`);
    const r = await takeBackup(m, app, out);
    if (r.status !== 0) {
      log(`restore ${m}: backup failed`, r);
      continue;
    }
    const expect = checkBackup(m, out, dir);
    let rr;
    if (m === "export") rr = restoreDump(`b-restore-${m}`, out);
    else rr = restoreFile(`b-restore-${m}`, out);
    const counts = wranglerCounts(rr.app);
    log(`restore ${m}: restore ${rr.ms} ms; backup had`, { orders: expect.orders, counter: expect.counter, integrity: expect.integrity }, "restored (via wrangler d1 execute):", counts, "migrations:", pendingMigrations(rr.app), "verify:", (({ integrity, invariant_ok, foreign_key_violations, journal_mode }) => ({ integrity, invariant_ok, foreign_key_violations, journal_mode }))(verify(d1File(rr.app))));
  }
  log("writer:", await w2.stop());
  log(`stop dev: ${await stopDev(dev)} ms`);
}

async function phaseC() {
  setLog("c-determinism");
  const app = freshApp("c");
  wrangler(app, ["d1", "migrations", "apply", "spike", "--local"]);
  seed(d1File(app), Number(process.env.C_SEED ?? 5000), 64);
  const dev = await startDev(app);
  const w = startWriter(join(app, "stop"), 8);
  await sleep(2000);
  log("writer:", await w.stop());
  log(`stop dev (SIGINT): ${await stopDev(dev)} ms`);
  const live = d1File(app);
  log("quiescent source (dev stopped):", listState(app));
  const dir = tmpDir("c-out");
  const base = dbDigest(live);
  log("dbDigest(live):", base);
  const res = {};
  for (const m of ["export", "backup-api", "vacuum-into", "cp-db"]) {
    const files = [1, 2].map((i) => join(dir, `${m}-${i}.${m === "export" ? "sql" : "sqlite"}`));
    for (const f of files) await takeBackup(m, app, f);
    const [a, b] = files.map(sha);
    const d = m === "export" ? null : files.map((f) => dbDigest(f).digest);
    res[m] = { sha256_equal: a === b, sha256_1: a.slice(0, 16), sha256_2: b.slice(0, 16), dbDigest_equal_to_live: d ? d.every((x) => x === base.digest) : undefined };
    log(m, res[m]);
  }
  // dump -> restore via wrangler -> digest and re-export
  const rr = restoreDump("c-restore", join(dir, "export-1.sql"));
  const rd = dbDigest(d1File(rr.app));
  log("export -> d1 execute --file restore:", { ms: rr.ms, dbDigest_equal_to_live: rd.digest === base.digest, rows: rd.rows, live_rows: base.rows });
  const re = join(dir, "re-export.sql");
  exportDump(rr.app, re);
  log("re-export of restored DB byte-identical to first export:", sha(re) === sha(join(dir, "export-1.sql")));
  // file backup -> restore via file swap -> digest after wrangler touched it
  const rf = restoreFile("c-restore-file", join(dir, "backup-api-1.sqlite"));
  wranglerCounts(rf.app);
  log("backup-api -> file restore -> after wrangler opened it: dbDigest equal:", dbDigest(d1File(rf.app)).digest === base.digest, "file sha equal to backup:", sha(d1File(rf.app)) === sha(join(dir, "backup-api-1.sqlite")), "state:", listState(rf.app));
  // the same logical content written in a different physical order still has the same dbDigest
  const v1 = join(dir, "vac.sqlite");
  log("VACUUM INTO copy: file sha differs from backup-api copy:", sha(join(dir, "vacuum-into-1.sqlite")) !== sha(join(dir, "backup-api-1.sqlite")), "dbDigest equal:", dbDigest(join(dir, "vacuum-into-1.sqlite")).digest === base.digest);
  // negative: one changed value must change the digest
  copyFileSync(join(dir, "backup-api-1.sqlite"), v1);
  const db = new DatabaseSync(v1);
  db.exec("UPDATE items SET qty = qty WHERE id = 1"); // no-op write: digest must stay
  const same = dbDigest(v1).digest === base.digest;
  db.exec("UPDATE items SET data = x'00' WHERE id = 1");
  db.close();
  log("negative: no-op UPDATE keeps digest:", same, "; one BLOB changed changes digest:", dbDigest(v1).digest !== base.digest);
  const t0 = performance.now();
  dbDigest(live);
  log(`dbDigest time on ${mib(statSync(live).size)} MiB / ${base.rows} rows: ${Math.round(performance.now() - t0)} ms`);
}

// Restore time of `d1 execute --local --file <dump>` by dump size.
async function phaseR() {
  setLog("r-dump-restore-scaling");
  for (const n of (process.env.R_SIZES ?? "2000,10000,30000").split(",").map(Number)) {
    const app = freshApp("r");
    wrangler(app, ["d1", "migrations", "apply", "spike", "--local"], { quiet: true });
    seed(d1File(app), n, 64);
    const dump = join(app, "dump.sql");
    const e = exportDump(app, dump);
    const rr = restoreDump("r-restore", dump);
    const v = rr.status === 0 ? verify(d1File(rr.app)) : {};
    log(`orders ${n} (${n * 4 + 2} rows): db ${mib(statSync(d1File(app)).size)} MiB, export ${e.ms} ms -> dump ${mib(e.bytes)} MiB; d1 execute --file: exit ${rr.status} in ${rr.ms} ms`, { integrity: v.integrity, orders: v.orders, invariant_ok: v.invariant_ok });
  }
}

async function phaseD() {
  setLog("d-values");
  const app = freshApp("d");
  wrangler(app, ["d1", "migrations", "apply", "spike", "--local"]);
  const rows = [
    ["int_max", "9223372036854775807", "NULL", "NULL", "NULL"],
    ["int_min", "-9223372036854775808", "NULL", "NULL", "NULL"],
    ["int_2p53_plus1", "9007199254740993", "NULL", "NULL", "NULL"],
    ["real_0_1", "NULL", "0.1", "NULL", "NULL"],
    ["real_1_0", "NULL", "1.0", "NULL", "NULL"],
    ["real_neg_zero", "NULL", "-0.0", "NULL", "NULL"],
    ["real_max", "NULL", "1.7976931348623157e308", "NULL", "NULL"],
    ["real_min_sub", "NULL", "4.9406564584124654e-324", "NULL", "NULL"],
    ["real_inf", "NULL", "9e999", "NULL", "NULL"],
    ["real_pi17", "NULL", "3.1415926535897931", "NULL", "NULL"],
    ["real_in_int_col", "2.5", "NULL", "NULL", "NULL"],
    ["text_unicode", "NULL", "NULL", "'é 日本語 😀 ‮'", "NULL"],
    ["text_crlf_quote", "NULL", "NULL", "'a''b' || char(13) || char(10) || 'c'", "NULL"],
    ["text_nul", "NULL", "NULL", "'x' || char(0) || 'y'", "NULL"],
    ["text_empty", "NULL", "NULL", "''", "NULL"],
    ["blob", "NULL", "NULL", "NULL", "x'00ff10'"],
    ["blob_empty", "NULL", "NULL", "NULL", "x''"],
    ["all_null", "NULL", "NULL", "NULL", "NULL"],
  ];
  const sql = rows.map((r) => `INSERT INTO vals (k, i, r, t, b) VALUES ('${r[0]}', ${r.slice(1).join(", ")});`).join("\n");
  writeFileSync(join(app, "vals.sql"), sql);
  wrangler(app, ["d1", "execute", "spike", "--local", "--file", "vals.sql", "--yes"]);
  const describe = (p) => {
    const db = open(p);
    const r = db.prepare("SELECT k, typeof(i) ti, quote(i) qi, typeof(r) tr, hex(r) hr, CAST(r AS TEXT) sr, typeof(t) tt, hex(t) ht, length(t) lt, typeof(b) tb, hex(b) hb FROM vals ORDER BY k").all();
    db.close();
    return r;
  };
  const live = d1File(app);
  const before = describe(live);
  const dump = join(app, "vals-dump.sql");
  log("export:", exportDump(app, dump));
  log("dump lines for vals:\n" + readFileSync(dump, "utf8").split("\n").filter((l) => l.startsWith('INSERT INTO "vals"')).join("\n"));
  log("dump contains a raw NUL byte:", readFileSync(dump).includes(0));
  let rr = restoreDump("d-restore", dump);
  log("restore status:", rr.status);
  if (rr.status !== 0) {
    log("restore of the full dump failed; removing the text_nul row from the source and exporting again");
    wrangler(app, ["d1", "execute", "spike", "--local", "--command", "DELETE FROM vals WHERE k = 'text_nul'"]);
    before.splice(before.findIndex((b) => b.k === "text_nul"), 1);
    log("export:", exportDump(app, dump));
    rr = restoreDump("d-restore", dump);
    log("restore status:", rr.status);
  }
  const after = describe(d1File(rr.app));
  const diffs = [];
  for (const b of before) {
    const a = after.find((x) => x.k === b.k);
    const changed = Object.keys(b).filter((k) => String(a?.[k]) !== String(b[k]));
    if (changed.length) diffs.push({ k: b.k, changed: Object.fromEntries(changed.map((c) => [c, { before: String(b[c]), after: String(a?.[c]) }])) });
  }
  log(`export->restore: ${before.length} rows, ${diffs.length} differ`);
  for (const d of diffs) log(" ", d);
  log("dbDigest equal after export->restore:", dbDigest(live).digest === dbDigest(d1File(rr.app)).digest);
  const bk = join(app, "vals-backup.sqlite");
  log("backup-api:", backupFile("backup-api", live, bk));
  log("dbDigest equal after backup-api:", dbDigest(live).digest === dbDigest(bk).digest);
  log("rows via D1 binding (JS numbers):", wrangler(app, ["d1", "execute", "spike", "--local", "--json", "--command", "SELECT k, i, r FROM vals WHERE k IN ('int_max','int_2p53_plus1','real_neg_zero','real_inf')"], { quiet: true }).out.replace(/\s+/g, " ").slice(0, 600));
}

async function phaseE() {
  setLog("e-virtual-table");
  const app = freshApp("e");
  wrangler(app, ["d1", "migrations", "apply", "spike", "--local"]);
  const r = wrangler(app, ["d1", "execute", "spike", "--local", "--command", "CREATE VIRTUAL TABLE notes_fts USING fts5(body); INSERT INTO notes_fts(body) VALUES ('hello local d1'), ('backup restore');"]);
  log("create fts5 via D1:", r.status === 0 ? "ok" : "failed");
  const live = d1File(app);
  log("schema:", open(live).prepare("SELECT type, name FROM sqlite_schema ORDER BY name").all().map((x) => `${x.type}:${x.name}`).join(", "));
  const dump = join(app, "fts.sql");
  log("export with fts5 table:", exportDump(app, dump));
  log("export --table orders (skip the virtual table):", (() => {
    const out = join(app, "orders-only.sql");
    rmSync(out, { force: true });
    const x = wrangler(app, ["d1", "export", "spike", "--local", "--table", "orders", "--output", out], { quiet: true });
    return { status: x.status, bytes: existsSync(out) ? statSync(out).size : null };
  })());
  const bk = join(app, "fts-backup.sqlite");
  log("backup-api:", backupFile("backup-api", live, bk), "verify:", (({ integrity }) => integrity)(verify(bk)));
  log("dbDigest equal:", dbDigest(live).digest === dbDigest(bk).digest);
  const rf = restoreFile("e-restore", bk);
  const q = wrangler(rf.app, ["d1", "execute", "spike", "--local", "--json", "--command", "SELECT body FROM notes_fts WHERE notes_fts MATCH 'restore'"], { quiet: true });
  log("fts query on restored DB:", q.status, q.out.slice(q.out.indexOf("[")).replace(/\s+/g, " ").slice(0, 200));
}

// G: realistic size (~500 MiB) timings.
async function phaseG() {
  setLog("g-timing-500mib");
  const app = freshApp("g");
  wrangler(app, ["d1", "migrations", "apply", "spike", "--local"]);
  const n = Number(process.env.G_ORDERS ?? 1_000_000);
  let t0 = performance.now();
  seed(d1File(app), n, 128);
  const live = d1File(app);
  log(`seeded ${n} orders / ${n * 3} items (128 B blob) in ${Math.round(performance.now() - t0)} ms; file ${mib(statSync(live).size)} MiB`);
  t0 = performance.now();
  const v0 = verify(live);
  log(`verify (integrity_check + counts) ${Math.round(performance.now() - t0)} ms:`, v0);
  t0 = performance.now();
  const d0 = dbDigest(live);
  log(`dbDigest ${Math.round(performance.now() - t0)} ms:`, d0);
  const dir = tmpDir("g-out");

  // dev running, idle
  let dev = await startDev(app);
  log(`dev start ${dev.ms} ms`);
  for (const m of ["backup-api", "vacuum-into", "sqlite3-cli-backup", "export"]) {
    const out = join(dir, `${m}.${m === "export" ? "sql" : "sqlite"}`);
    const r = await takeBackup(m, app, out);
    log(`idle dev, ${m}:`, r);
    try {
      log("  dev still answers:", await stats());
    } catch (e) {
      log("  dev unreachable after", m, String(e.cause?.code ?? e), "exit code:", dev.p.exitCode, "tail:", dev.output().split("\n").filter((l) => l.trim()).slice(-6).join(" | ").slice(0, 800));
      await stopDev(dev, "SIGKILL").catch(() => {});
      dev = await startDev(app);
      log(`  dev restarted in ${dev.ms} ms`);
    }
  }
  // dev running with writes
  let w = startWriter(join(app, "stop"), 8);
  await sleep(1000);
  const safeStats = async () => {
    try {
      return await stats();
    } catch (e) {
      return { counter: null, dev_unreachable: String(e.cause?.code ?? e) };
    }
  };
  for (const m of ["backup-api", "vacuum-into", "export"]) {
    const out = join(dir, `w-${m}.${m === "export" ? "sql" : "sqlite"}`);
    const s0 = await safeStats();
    const r = await takeBackup(m, app, out);
    const s1 = await safeStats();
    if (s1.dev_unreachable) {
      log(`dev server unreachable after ${m}:`, s1, "dev process exit code:", dev.p.exitCode, "dev output tail:", dev.output().split("\n").filter((l) => l.trim()).slice(-6).join(" | ").slice(0, 800));
      log("writer:", await w.stop());
      await stopDev(dev, "SIGKILL").catch(() => {});
      dev = await startDev(app);
      log(`dev restarted in ${dev.ms} ms; stats:`, await stats(), "verify(live):", (({ integrity, invariant_ok, counter }) => ({ integrity, invariant_ok, counter }))(verify(live)));
      w = startWriter(join(app, "stop"), 8);
      await sleep(1000);
    }
    const v = r.status === 0 ? (m === "export" ? { skipped: "see restore below" } : verify(out)) : {};
    log(`writing dev, ${m}:`, r, { integrity: v.integrity, invariant_ok: v.invariant_ok, counter: v.counter, live_before: s0.counter, live_after: s1.counter });
  }
  // backup-api-step under writes: does it finish? (cap 120 s)
  {
    const out = join(dir, "w-backup-api-step.sqlite");
    const p = spawn(process.execPath, [join(HERE, "backup.mjs"), "backup-api-step", live, out], { stdio: ["ignore", "pipe", "pipe"] });
    let o = "";
    p.stdout.on("data", (d) => (o += d));
    p.stderr.on("data", (d) => (o += d));
    const t = performance.now();
    const res = await Promise.race([new Promise((r) => p.on("exit", (c) => r(`exit ${c}`))), sleep(120_000).then(() => "timeout")]);
    if (res === "timeout") p.kill("SIGKILL");
    log(`writing dev, backup-api-step (rate 100 pages): ${res} after ${Math.round(performance.now() - t)} ms`, o.trim().slice(0, 300));
  }
  log("writer:", await w.stop());
  // write-stop approach: stop dev, copy files, restart
  t0 = performance.now();
  const stopMs = await stopDev(dev);
  const c0 = performance.now();
  const cpOut = join(dir, "stopped-copy.sqlite");
  copyFileSync(live, cpOut);
  const cpMs = Math.round(performance.now() - c0);
  log("after stop:", listState(app));
  dev = await startDev(app);
  log(`write-stop copy: stop ${stopMs} ms + copy ${cpMs} ms + start ${dev.ms} ms = downtime ${Math.round(performance.now() - t0)} ms`);
  await stopDev(dev);

  // restores
  for (const m of ["backup-api", "vacuum-into"]) {
    const rf = restoreFile(`g-restore-${m}`, join(dir, `${m}.sqlite`));
    t0 = performance.now();
    const v = verify(d1File(rf.app));
    log(`restore ${m}: file swap ${rf.ms} ms, verify ${Math.round(performance.now() - t0)} ms`, { integrity: v.integrity, orders: v.orders, invariant_ok: v.invariant_ok }, "via wrangler:", wranglerCounts(rf.app));
  }
  // Restoring the dump with `d1 execute --file` is not attempted at this size: phase r measured
  // 199 s for a 13.8 MiB dump (superlinear) and phase b hit an internal error after 600 s for ~60 MiB.
  log("export restore at this size: not attempted (see r-dump-restore-scaling.log, b-concurrent.log)");
}

// F: kill during backup -> is the incomplete result detectable?
async function phaseF() {
  setLog("f-kill");
  const app = join(WORK, "g");
  if (!existsSync(app)) throw new Error("run phase g first");
  const live = d1File(app);
  const dir = tmpDir("f-out");
  const killAfter = async (args, ms, env = {}) => {
    const p = spawn(args[0], args.slice(1), { cwd: app, env: { ...ENV, ...env }, stdio: "ignore", detached: true });
    const exited = new Promise((r) => p.on("exit", (c, s) => r(s ?? `exit ${c}`)));
    const res = await Promise.race([exited, sleep(ms).then(() => null)]);
    if (res === null) {
      process.kill(-p.pid, "SIGKILL");
      return `killed at ${ms} ms (${await exited})`;
    }
    return `finished before kill: ${res}`;
  };
  const describe = (p) => {
    if (!existsSync(p)) return "absent";
    let v;
    try {
      v = verify(p);
    } catch (e) {
      v = { open_error: String(e).slice(0, 120) };
      // A hot journal blocks a read-only open. Open a copy read-write (SQLite rolls the journal back)
      // and check what a careless restore would get.
      const c = p + ".rw-copy";
      copyFileSync(p, c);
      if (existsSync(p + "-journal")) copyFileSync(p + "-journal", c + "-journal");
      const db = new DatabaseSync(c);
      v.after_rw_open = {
        integrity: db.prepare("PRAGMA integrity_check").all().map((x) => x.integrity_check).join("; "),
        schema_objects: Number(db.prepare("SELECT count(*) AS n FROM sqlite_schema").get().n),
        bytes_after_rollback: null,
      };
      db.close();
      v.after_rw_open.bytes_after_rollback = statSync(c).size;
    }
    return { bytes: statSync(p).size, ...v };
  };
  for (const ms of [300, 1500]) {
    const out = join(dir, `direct-${ms}.sqlite`);
    for (const s of ["", "-wal", "-shm", "-journal"]) rmSync(out + s, { force: true });
    log(`backup-api-step DIRECT (writes straight to target), ${await killAfter([process.execPath, join(HERE, "backup.mjs"), "backup-api-step", live, out], ms, { DIRECT: "1" })}:`, describe(out));
    const out2 = join(dir, `atomic-${ms}.sqlite`);
    log(`backup-api-step temp+rename, ${await killAfter([process.execPath, join(HERE, "backup.mjs"), "backup-api-step", live, out2], ms)}: final name`, describe(out2), "; partial left:", existsSync(out2 + ".partial"));
  }
  for (const ms of [1500, 6000, 9000]) {
    const out = join(dir, `export-${ms}.sql`);
    rmSync(out, { force: true });
    log(`wrangler d1 export, ${await killAfter([WRANGLER, "d1", "export", "spike", "--local", "--output", out], ms)}:`, existsSync(out) ? { bytes: statSync(out).size, last_line: readFileSync(out, "utf8").trimEnd().split("\n").at(-1).slice(0, 80) } : "absent");
  }
  // A truncated dump is still valid SQL up to the cut: show what a restore of it reports.
  // (the ~500 MiB export never completes, so use phase c's complete dump of the 1.6 MiB DB)
  const full = join(WORK, "c-out", "export-1.sql");
  if (existsSync(full)) {
    const txt = readFileSync(full, "utf8");
    const cut = txt.slice(0, txt.lastIndexOf("\n", Math.floor(txt.length * 0.6)) + 1);
    const tf = join(dir, "truncated.sql");
    writeFileSync(tf, cut);
    const rr = restoreDump("f-restore-truncated", tf);
    log(`restore of a dump truncated at a line boundary (60%): exit ${rr.status}`, (({ integrity, orders, items, counter, invariant_ok }) => ({ integrity, orders, items, counter, invariant_ok }))(verify(d1File(rr.app))));
  }
}

// H: restore procedure hazards.
async function phaseH() {
  setLog("h-restore-hazards");
  const app = freshApp("h");
  wrangler(app, ["d1", "migrations", "apply", "spike", "--local"]);
  seed(d1File(app), 1000, 64);
  const live = d1File(app);
  const dir = tmpDir("h-out");
  const bk = join(dir, "old.sqlite");
  backupFile("backup-api", live, bk);
  log("backup taken at:", verify(bk).counter);
  // 1) restore while dev is running
  let dev = await startDev(app);
  let w = startWriter(join(app, "stop"), 4);
  await sleep(1500);
  log("writer:", await w.stop(), "live:", await stats());
  copyFileSync(bk, live + ".tmp");
  renameSync(live + ".tmp", live);
  log("H1 replaced <db>.sqlite (rename) while dev runs; dev now sees:", await stats(), "state:", listState(app));
  w = startWriter(join(app, "stop"), 4);
  await sleep(1000);
  log("writer after swap:", await w.stop(), "dev sees:", await stats());
  await stopDev(dev);
  let hv;
  try {
    hv = (({ integrity, counter, orders, invariant_ok }) => ({ integrity, counter, orders, invariant_ok }))(verify(live));
  } catch (e) {
    hv = { open_error: String(e).slice(0, 200) };
  }
  log("after stop: state", listState(app), "file verify:", hv);
  log("via wrangler after the swap:", wranglerCounts(app));
  // 2) stale WAL: crash leaves a -wal, then restore swaps only the main file
  const app2 = freshApp("h2");
  wrangler(app2, ["d1", "migrations", "apply", "spike", "--local"]);
  seed(d1File(app2), 1000, 64);
  dev = await startDev(app2);
  w = startWriter(join(app2, "stop"), 4);
  await sleep(1500);
  log("writer:", await w.stop());
  await stopDev(dev, "SIGKILL");
  const live2 = d1File(app2);
  log("H2 after SIGKILL:", listState(app2));
  copyFileSync(bk, live2 + ".tmp");
  renameSync(live2 + ".tmp", live2); // leaves the old -wal/-shm in place
  let v;
  try {
    v = verify(live2);
  } catch (e) {
    v = { open_error: String(e) };
  }
  log("restore that keeps the stale -wal: verify:", (({ integrity, counter, orders, invariant_ok, open_error }) => ({ integrity, counter, orders, invariant_ok, open_error }))(v), "(backup had counter", verify(bk).counter, ")");
  log("via wrangler:", wranglerCounts(app2));
}

const phases = { r: phaseR, a: phaseA, b: phaseB, c: phaseC, d: phaseD, e: phaseE, f: phaseF, g: phaseG, h: phaseH };
const which = process.argv[2];
if (!phases[which]) throw new Error("usage: node phases.mjs <a|b|c|d|e|f|g|h>");
try {
  await phases[which]();
} catch (e) {
  log("PHASE FAILED:", String(e.stack ?? e).slice(0, 1500));
  process.exitCode = 1;
}
process.exit();
