// Shared process helpers for the E26-05 phases (wrangler dev / d1 commands, local only).
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, readdirSync, statSync, existsSync, appendFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { findD1File } from "./lib.mjs";

export const HERE = dirname(fileURLToPath(import.meta.url));
export const WRANGLER = join(HERE, "node_modules/.bin/wrangler");
export const WORK = join(HERE, "work");
export const RESULTS = join(HERE, "results");
// ADR-016 condition (6): no telemetry, no update check, no cf.json fetch.
export const ENV = {
  ...process.env,
  WRANGLER_SEND_METRICS: "false",
  WRANGLER_HIDE_BANNER: "true",
  CLOUDFLARE_CF_FETCH_ENABLED: "false",
  CI: "1",
  NO_COLOR: "1",
};

let logFile = null;
export function setLog(name) {
  mkdirSync(RESULTS, { recursive: true });
  logFile = join(RESULTS, `${name}.log`);
  writeFileSync(logFile, "");
}
const redact = (s) => String(s).split(HERE).join("<spike>").split(process.env.HOME ?? "\0").join("~");
export function log(...a) {
  const line = redact(a.map((x) => (typeof x === "string" ? x : JSON.stringify(x))).join(" "));
  console.log(line);
  if (logFile) appendFileSync(logFile, line + "\n");
}

// A fresh copy of the spike app (config, worker, migrations) under work/<name>.
export function freshApp(name) {
  const dir = join(WORK, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const f of ["wrangler.jsonc", "src", "migrations"]) cpSync(join(HERE, "app", f), join(dir, f), { recursive: true });
  return dir;
}
export const persistDir = (app) => join(app, ".wrangler/state");
export const d1File = (app) => findD1File(persistDir(app));

export function wrangler(app, args, { quiet = false } = {}) {
  const t0 = performance.now();
  const r = spawnSync(WRANGLER, args, { cwd: app, env: ENV, encoding: "utf8", maxBuffer: 1 << 30 });
  const ms = Math.round(performance.now() - t0);
  const out = (r.stdout ?? "") + (r.stderr ?? "");
  if (!quiet || r.status !== 0) log(`$ wrangler ${args.join(" ")}  -> exit ${r.status} signal ${r.signal} (${ms} ms)`);
  if (r.status !== 0) log(out.split("\n").filter((l) => l.trim()).slice(-8).join("\n"));
  return { status: r.status, signal: r.signal, ms, out };
}

export function node(args) {
  const r = spawnSync(process.execPath, args, { cwd: HERE, encoding: "utf8", maxBuffer: 1 << 30 });
  if (r.status !== 0) throw new Error(`node ${args.join(" ")} failed: ${r.stderr}`);
  return r.stdout.trim();
}

export function listState(app) {
  const dir = join(persistDir(app), "v3/d1/miniflare-D1DatabaseObject");
  if (!existsSync(dir)) return "(no d1 dir)";
  return readdirSync(dir)
    .map((n) => `${n.replace(/^[0-9a-f]{64}/, "<db>")}=${statSync(join(dir, n)).size}`)
    .join(" ");
}

const PORT = 8799;
// Never leave a dev server or writer behind if a phase throws.
const live = new Set();
process.on("exit", () => {
  for (const p of live) try { process.kill(-p.pid, "SIGKILL"); } catch {}
});
export const BASE = `http://127.0.0.1:${PORT}`;
export async function startDev(app) {
  const t0 = performance.now();
  const p = spawn(WRANGLER, ["dev", "--port", String(PORT), "--ip", "127.0.0.1"], {
    cwd: app,
    env: ENV,
    stdio: ["ignore", "pipe", "pipe"],
    detached: true, // own process group so stopDev reaches workerd too
  });
  live.add(p);
  p.on("exit", () => live.delete(p));
  let out = "";
  p.stdout.on("data", (d) => (out += d));
  p.stderr.on("data", (d) => (out += d));
  for (let i = 0; i < 240; i++) {
    try {
      const r = await fetch(`${BASE}/stats`);
      if (r.ok) {
        await r.text();
        const ms = Math.round(performance.now() - t0);
        return { p, ms, output: () => out };
      }
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`wrangler dev did not start:\n${out}`);
}
export async function stopDev(dev, signal = "SIGINT") {
  const t0 = performance.now();
  const exited = dev.p.exitCode !== null || dev.p.signalCode !== null;
  const done = exited ? Promise.resolve() : new Promise((r) => dev.p.on("exit", r));
  try {
    process.kill(-dev.p.pid, signal); // also reaches a workerd left in the group
  } catch {}
  await done;
  // wait until the port is closed (workerd gone)
  for (let i = 0; i < 80; i++) {
    try {
      await fetch(`${BASE}/stats`);
    } catch {
      break;
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return Math.round(performance.now() - t0);
}
export async function stats() {
  return (await fetch(`${BASE}/stats`)).json();
}
export function startWriter(stopFile, conc = 8, pad = 64) {
  rmSync(stopFile, { force: true });
  const p = spawn(process.execPath, [join(HERE, "writer.mjs"), BASE, stopFile, String(conc), String(pad)], { stdio: ["ignore", "pipe", "inherit"], detached: true });
  live.add(p);
  p.on("exit", () => live.delete(p));
  let out = "";
  p.stdout.on("data", (d) => (out += d));
  const done = new Promise((r) => p.on("exit", () => r(JSON.parse(out.trim()))));
  return { stop: () => (writeFileSync(stopFile, ""), done) };
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
