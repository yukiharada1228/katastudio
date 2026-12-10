// E11-02 end to end on this PC: the statistics module's table goes through the db scripts (ADR-016, E26-02), and
// the compute fixture app calls the real Python service (packages/starter-python, started with uv on loopback) and
// stores the checked result through Drizzle in a local D1 database (Wrangler's platform proxy, Miniflare).
//
// - "migration" always runs: `npm run db:generate` on a copy of the app with this module's schema writes exactly
//   STATISTICS_MIGRATION_SQL (the SQL the workerd tests create the table from), and `npm run db:migrate:local`
//   applies it (nothing flagged by ADR-016 condition (3)).
// - "real service" needs uv and packages/starter-python (the monorepo). It is skipped without them, unless
//   KATA_REQUIRE_PYTHON_COMPUTE=1 (CI), which turns their absence into a failure.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { D1Database } from "@cloudflare/workers-types";
import { drizzle } from "drizzle-orm/d1";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";
import { createApp } from "../../apps/api/src/app";
import type { Bindings } from "../fixtures/compute/apps/api/src/bindings";
import { compose } from "../fixtures/compute/apps/api/src/composition";
import { createAppRouter } from "../fixtures/compute/apps/api/src/router";
import { statisticsSummaries } from "../fixtures/compute/packages/modules/statistics/adapters/schema";
import { STATISTICS_MIGRATION_SQL } from "../fixtures/compute/packages/modules/statistics/test/d1-table";

const STARTER = join(import.meta.dirname, "../..");
const SERVICE = join(STARTER, "../starter-python");
const required = process.env.KATA_REQUIRE_PYTHON_COMPUTE === "1";
const hasUv = spawnSync("uv", ["--version"], { encoding: "utf8" }).status === 0;
const hasService = existsSync(join(SERVICE, "pyproject.toml"));
const runReal = hasUv && hasService;

const temps: string[] = [];
const cleanups: (() => Promise<void> | void)[] = [];
afterAll(async () => {
  for (const c of cleanups.reverse()) await c();
  for (const t of temps) rmSync(t, { recursive: true, force: true });
});

/** A copy of the app's db files (as test/contract/db-scripts.test.ts makes) whose schema is the statistics table. */
function appWithStatistics(): string {
  const dir = mkdtempSync(join(tmpdir(), "kata-compute-app-"));
  temps.push(dir);
  for (const f of ["package.json", ".npmrc", "drizzle.config.ts", "wrangler.jsonc"]) cpSync(join(STARTER, f), join(dir, f));
  for (const d of ["migrations", "scripts"]) cpSync(join(STARTER, d), join(dir, d), { recursive: true });
  mkdirSync(join(dir, "apps/api/src"), { recursive: true });
  cpSync(join(STARTER, "test/fixtures/compute/packages/modules/statistics/adapters/schema.ts"), join(dir, "apps/api/src/statistics-schema.ts"));
  writeFileSync(join(dir, "apps/api/src/db-schema.ts"), 'export { statisticsSummaries } from "./statistics-schema";\n');
  symlinkSync(join(STARTER, "node_modules"), join(dir, "node_modules"), "dir");
  return dir;
}

function npm(dir: string, script: string, ...args: string[]) {
  return spawnSync("npm", ["run", "--silent", script, ...(args.length > 0 ? ["--", ...args] : [])], {
    cwd: dir,
    encoding: "utf8",
    env: { ...process.env, CI: "1", WRANGLER_SEND_METRICS: "false" },
  });
}

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const address = probe.address();
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  if (typeof address !== "object" || address === null) throw new Error("no port");
  return address.port;
}

let app: string;
beforeAll(() => {
  app = appWithStatistics();
});

describe("migration of the statistics table through the db scripts (ADR-016)", () => {
  it("db:generate writes exactly the SQL the workerd tests use, and db:migrate:local applies it", () => {
    const generated = npm(app, "db:generate", "--name", "statistics");
    expect(generated.status, generated.stderr).toBe(0);
    const added = readdirSync(join(app, "migrations")).filter((m) => m.endsWith("_statistics"));
    expect(added).toHaveLength(1);
    expect(readFileSync(join(app, "migrations", added[0] ?? "", "migration.sql"), "utf8")).toBe(STATISTICS_MIGRATION_SQL);
    const applied = npm(app, "db:migrate:local");
    expect(applied.status, applied.stderr).toBe(0);
  });
});

describe.runIf(runReal || required)("real compute service (uv) and local D1", () => {
  // Only what the service needs to run: no binding, no database setting, no credential (DB-12, E11-02 AT03).
  const serviceEnv = (port: number): Record<string, string> => {
    const env: Record<string, string> = { KATA_COMPUTE_HOST: "127.0.0.1", KATA_COMPUTE_PORT: String(port), UV_NO_PROGRESS: "1" };
    for (const name of ["PATH", "HOME", "TMPDIR", "UV_CACHE_DIR", "UV_PYTHON_INSTALL_DIR", "SYSTEMROOT"]) {
      const value = process.env[name];
      if (value !== undefined) env[name] = value;
    }
    return env;
  };
  let service: ChildProcess | undefined;
  let serviceUrl = "";
  let spawnedEnv: Record<string, string> = {};
  let db: D1Database;

  const stopService = async () => {
    if (service === undefined || service.exitCode !== null) return;
    const exited = new Promise<void>((resolve) => service?.once("exit", () => resolve()));
    service.kill("SIGTERM");
    await exited;
  };

  beforeAll(async () => {
    if (!runReal) throw new Error(`KATA_REQUIRE_PYTHON_COMPUTE=1 but ${hasUv ? "packages/starter-python is missing" : "uv is not on PATH"}`);
    // The table comes from the migration the previous block generated and applied; the platform proxy opens the same
    // local database (Wrangler's .wrangler/state/v3 of the copy).
    if (!readdirSync(join(app, "migrations")).some((m) => m.endsWith("_statistics"))) {
      expect(npm(app, "db:generate", "--name", "statistics").status).toBe(0);
      expect(npm(app, "db:migrate:local").status).toBe(0);
    }
    const proxy = await getPlatformProxy<{ DB: D1Database }>({ configPath: join(app, "wrangler.jsonc"), persist: { path: join(app, ".wrangler/state/v3") }, remoteBindings: false });
    cleanups.push(() => proxy.dispose());
    db = proxy.env.DB;

    const port = await freePort();
    spawnedEnv = serviceEnv(port);
    serviceUrl = `http://127.0.0.1:${port}`;
    service = spawn("uv", ["run", "--frozen", "python", "-m", "app"], { cwd: SERVICE, env: spawnedEnv, stdio: ["ignore", "pipe", "pipe"] });
    let log = "";
    service.stdout?.on("data", (d: Buffer) => (log += d.toString()));
    service.stderr?.on("data", (d: Buffer) => (log += d.toString()));
    cleanups.push(stopService);
    const deadline = Date.now() + 120_000;
    for (;;) {
      try {
        if ((await fetch(`${serviceUrl}/healthz`)).ok) break;
      } catch {
        // not up yet
      }
      if (service.exitCode !== null || Date.now() > deadline) throw new Error(`the compute service did not start:\n${log.slice(-2000)}`);
      await new Promise((r) => setTimeout(r, 250));
    }
  });

  const appFor = (computeUrl: string) => {
    const hono = createApp((b) => createAppRouter(compose(b)));
    const bindings: Bindings = { DB: db, COMPUTE_URL: computeUrl };
    return (procedure: string, input: unknown) =>
      hono.request(`http://localhost/api/trpc/${procedure}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) }, bindings);
  };
  const rows = () => drizzle(db).select().from(statisticsSummaries);
  type Body = { result: { data: { id: string; count: number; mean: number; min: number; max: number; stdev: number } } };
  type ErrorBody = { error: { data: { applicationCode?: string } } };

  it("AT01: the service's result passes the generated Zod schema and is stored through Drizzle in D1", async () => {
    const before = (await rows()).length;
    const res = await appFor(serviceUrl)("statistics.summarize", { values: [1, 2, 3, 4] });
    expect(res.status).toBe(200);
    const data = ((await res.json()) as Body).result.data;
    expect(data).toMatchObject({ count: 4, mean: 2.5, min: 1, max: 4, stdev: Math.sqrt(1.25) });
    const stored = await rows();
    expect(stored).toHaveLength(before + 1);
    expect(stored.find((r) => r.id === data.id)).toMatchObject({ sampleSize: 4, mean: 2.5, min: 1, max: 4, stdev: Math.sqrt(1.25) });
  });

  it("edge: 10000 values (the contract's maximum), a mean one ulp above max, and values near the float limit", async () => {
    const call = appFor(serviceUrl);
    const big = await call("statistics.summarize", { values: Array.from({ length: 10_000 }, (_, i) => i) });
    expect(big.status).toBe(200);
    expect(((await big.json()) as Body).result.data).toMatchObject({ count: 10_000, min: 0, max: 9999, mean: 4999.5 });
    const tenths = await call("statistics.summarize", { values: [0.1, 0.1, 0.1] });
    expect(((await tenths.json()) as Body).result.data).toMatchObject({ count: 3, mean: 0.10000000000000002, max: 0.1 });
    const huge = await call("statistics.summarize", { values: [1e300, 0] });
    expect(((await huge.json()) as Body).result.data).toMatchObject({ count: 2, mean: 5e299, stdev: 5e299 });
  });

  it("edge: an empty sample is refused by the app before the service; nothing stored", async () => {
    const before = (await rows()).length;
    const res = await appFor(serviceUrl)("statistics.summarize", { values: [] });
    expect(res.status).toBe(400);
    expect((await rows()).length).toBe(before);
  });

  it("failure: a service that accepts the connection but never answers times out (5 s) with a defined error", async () => {
    const sockets: Socket[] = [];
    const silent: Server = createServer((s) => sockets.push(s));
    await new Promise<void>((resolve) => silent.listen(0, "127.0.0.1", resolve));
    const address = silent.address();
    const port = typeof address === "object" && address !== null ? address.port : 0;
    try {
      const before = (await rows()).length;
      const started = Date.now();
      const res = await appFor(`http://127.0.0.1:${port}`)("statistics.summarize", { values: [1] });
      expect(Date.now() - started).toBeGreaterThanOrEqual(4_500);
      expect(Date.now() - started).toBeLessThan(15_000);
      expect(((await res.json()) as ErrorBody).error.data.applicationCode).toBe("COMPUTE_UNAVAILABLE");
      expect((await rows()).length).toBe(before);
    } finally {
      for (const s of sockets) s.destroy();
      await new Promise<void>((resolve) => silent.close(() => resolve()));
    }
  });

  it("AT03: the service runs with no binding, database or credential setting, and the DB-free check passes", () => {
    const names = Object.keys(spawnedEnv);
    expect(names.filter((n) => /DB|D1|DATABASE|DSN|SQL|POSTGRES|MYSQL|REDIS|CLOUDFLARE|WRANGLER|ANTHROPIC|TOKEN|SECRET|KEY|PASSWORD/i.test(n))).toEqual([]);
    expect(Object.values(spawnedEnv).filter((v) => /:\/\/|\.sqlite\b|d1_databases/i.test(v))).toEqual([]);
    for (const config of ["wrangler.jsonc", "wrangler.json", "wrangler.toml", ".dev.vars", ".env"]) expect(existsSync(join(SERVICE, config)), config).toBe(false);
    const check = spawnSync("uv", ["run", "--frozen", "python", "scripts/check_db_free.py"], { cwd: SERVICE, env: spawnedEnv, encoding: "utf8" });
    expect(check.status, check.stdout + check.stderr).toBe(0);
  });

  it("failure: the service stopped gives COMPUTE_UNAVAILABLE and stores nothing", async () => {
    await stopService();
    const before = (await rows()).length;
    const res = await appFor(serviceUrl)("statistics.summarize", { values: [1, 2] });
    expect(((await res.json()) as ErrorBody).error.data.applicationCode).toBe("COMPUTE_UNAVAILABLE");
    expect((await rows()).length).toBe(before);
  });
});
