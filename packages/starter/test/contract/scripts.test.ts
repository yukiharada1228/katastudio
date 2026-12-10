// E09-04 (ADR-021): the npm scripts contract of the starter. Names, what each command runs, the exit codes of the
// reserved names, and the guards the scripts share (Node version, ports, local-only Wrangler). The commands that do
// real work (typecheck, lint, test, build) run as their own CI steps; dev and db:* run in dev.test.ts, db.test.ts and
// db-scripts.test.ts.
import { spawnSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nodeVersionProblem, portFromEnv, portInUseMessage, probePort } from "../../scripts/lib/preflight.ts";
import { WRANGLER_ENV, wranglerArgsProblem } from "../../scripts/lib/wrangler.ts";

const STARTER = join(import.meta.dirname, "../..");
const manifest = JSON.parse(readFileSync(join(STARTER, "package.json"), "utf8")) as { scripts: Record<string, string>; engines: { node: string } };
const scripts = manifest.scripts;

/** The contract (README "Scripts contract"). `reserved`: the name exists, the command is not in this template version yet. */
const CONTRACT = {
  dev: "runs",
  build: "runs",
  typecheck: "runs",
  lint: "runs",
  test: "runs",
  "db:status": "runs",
  "db:migrate:local": "runs",
  "db:generate": "runs",
  "db:check": "runs",
  "architecture:check": "reserved",
  "deps:check": "runs",
  storybook: "runs",
  "build-storybook": "runs",
  "test:storybook": "runs",
  "test:e2e": "runs",
} as const;

const TSC7 = "node node_modules/@typescript/native/bin/tsc";
const commands = (script: string) => script.split(/\s*(?:&&|\|\||;|\|)\s*/);

describe("names", () => {
  it("defines exactly the scripts of the contract", () => {
    expect(Object.keys(scripts).sort()).toEqual(Object.keys(CONTRACT).sort());
  });

  it("has no lifecycle script (install, prepare, pre*/post*) that npm would run on its own", () => {
    const lifecycle = /^(?:pre|post)|^(?:install|prepare|prepublish|prepack|postpack|publish|preinstall|postinstall|restart|start|stop)$/;
    expect(Object.keys(scripts).filter((n) => lifecycle.test(n))).toEqual([]);
  });
});

describe("commands", () => {
  it("typecheck runs the native TypeScript 7 by its path (scripts/ci/toolchain.ts rule) on every tsconfig but the analyzer's", () => {
    const runs = commands(scripts.typecheck ?? "");
    for (const c of runs) expect(c).toMatch(new RegExp(`^${TSC7} -p tsconfig(?:\\.[a-z-]+)?\\.json$`));
    const checked = runs.map((c) => c.split(" -p ")[1]).sort();
    // tsconfig.architecture.json is the analyzer's single Program (E16-01), not a type check (README "Web base").
    const all = readdirSync(STARTER).filter((f) => /^tsconfig(?:\.[a-z-]+)?\.json$/.test(f) && f !== "tsconfig.architecture.json").sort();
    expect(checked).toEqual(all);
  });

  it("no script reaches a tool through npx, a bare tsc or a global binary of Wrangler", () => {
    for (const [name, script] of Object.entries(scripts)) {
      expect(script, name).not.toMatch(/\bnpx\b|\bpnpm\b|\byarn\b/);
      for (const c of commands(script)) {
        expect(c, name).not.toMatch(/^(?:\S*\/)?tsc\b/);
        expect(c, name).not.toMatch(/^wrangler\b/);
      }
    }
  });

  it("Wrangler runs through scripts/wrangler.ts, locally only", () => {
    // build: the API bundle (dry run), the web bundle, then the CSS layer check of the entry and the output (E39-02)
    expect(scripts.build).toMatch(
      /^node scripts\/wrangler\.ts deploy --dry-run --outdir dist && vite build --config apps\/web\/vite\.config\.ts && node scripts\/check-css-layers\.ts --entry apps\/web\/src\/ui\/app\.css && node scripts\/check-css-layers\.ts dist\/web$/,
    );
    // E26-02: the db scripts check before they run Wrangler (db:migrate:local) or read the local database
    // read-only (db:status); drizzle-kit runs only through scripts/db/ (generate and check).
    expect(scripts["db:status"]).toBe("node scripts/db/status.ts");
    expect(scripts["db:migrate:local"]).toBe("node scripts/db/migrate-local.ts");
    expect(scripts["db:generate"]).toBe("node scripts/db/generate.ts");
    expect(scripts["db:check"]).toBe("node scripts/db/check.ts");
    for (const [name, script] of Object.entries(scripts)) expect(script, name).not.toMatch(/drizzle-kit/);
    expect(scripts.dev).toBe("node scripts/dev.ts");
    for (const [name, script] of Object.entries(scripts)) expect(script, name).not.toMatch(/--remote\b/);
  });

  it("the reserved names exit with 2 and say so on stderr, with nothing on stdout", () => {
    for (const [name, kind] of Object.entries(CONTRACT)) {
      if (kind !== "reserved") continue;
      expect(scripts[name], name).toMatch(new RegExp(`^node scripts/not-available\\.ts ${name}(?: |$)`));
      const r = spawnSync("npm", ["run", "--silent", name], { cwd: STARTER, encoding: "utf8" });
      expect(r.status, name).toBe(2);
      expect(r.stdout, name).toBe("");
      expect(r.stderr, name).toContain(`"npm run ${name}" is not available in this template version.`);
    }
  });
});

describe("local-only Wrangler (ADR-016 condition (6), ADR-050)", () => {
  it("allows dev, deploy --dry-run and d1 migrations list|apply --local", () => {
    expect(wranglerArgsProblem(["dev", "--ip", "127.0.0.1"])).toBeNull();
    expect(wranglerArgsProblem(["dev", "--ip", "127.0.0.1", "--port=8787", "--local-protocol", "http", "--show-interactive-dev-session=false"])).toBeNull();
    expect(wranglerArgsProblem(["deploy", "--dry-run", "--outdir=dist", "--dry-run"])).toBeNull();
    expect(wranglerArgsProblem(["deploy", "--dry-run", "--outdir", "dist"])).toBeNull();
    expect(wranglerArgsProblem(["d1", "migrations", "list", "DB", "--local"])).toBeNull();
    expect(wranglerArgsProblem(["d1", "migrations", "apply", "DB", "--local", "--persist-to", "x"])).toBeNull();
  });

  it("negative: refuses remote access, a real deploy, login and raw SQL", () => {
    for (const args of [
      ["d1", "migrations", "apply", "DB", "--remote"],
      ["d1", "migrations", "apply", "DB", "--local", "--remote"],
      ["d1", "migrations", "list", "DB"],
      ["dev", "--remote"],
      ["dev", "--x-remote-bindings"],
      ["deploy"],
      ["deploy", "--outdir", "dist"],
      // yargs: short aliases, negations and the last value of a flag (review of PR #344).
      ["dev", "-r"],
      ["dev", "-r", "--ip", "127.0.0.1"],
      ["dev", "--ip", "0.0.0.0"],
      ["dev", "--ip=192.168.1.2"],
      ["dev", "--port", "--remote"],
      ["dev", "--config", "other.jsonc"],
      ["dev", "-c", "other.jsonc"],
      ["dev", "--env", "production"],
      ["dev", "--var", "A:1"],
      ["deploy", "--dry-run", "--no-dry-run"],
      ["deploy", "--dry-run", "--dry-run=false"],
      ["deploy", "--dry-run=false", "--dry-run", "--dry-run=false"],
      ["deploy", "--dry-run", "--dry-run", "false"],
      ["deploy", "--no-dry-run"],
      ["deploy", "--dry-run", "--outdir", "--remote"],
      ["deploy", "--dry-run", "--name", "other"],
      ["deploy", "--dry-run", "--", "--no-dry-run"],
      ["d1", "migrations", "apply", "DB", "--local", "--local=false"],
      ["d1", "migrations", "apply", "DB", "--local", "--no-local"],
      ["d1", "migrations", "apply", "DB", "--local", "-r"],
      ["d1", "migrations", "apply", "DB", "--local", "--preview"],
      ["d1", "migrations", "apply", "DB", "OTHER", "--local"],
      ["d1", "migrations", "apply", "--local"],
      ["login"],
      ["whoami"],
      ["d1", "execute", "DB", "--local", "--command", "DROP TABLE x"],
      [],
    ]) {
      expect(wranglerArgsProblem(args), args.join(" ")).not.toBeNull();
    }
  });

  it("negative: scripts/wrangler.ts exits with 2 before starting Wrangler on a refused command", () => {
    const r = spawnSync(process.execPath, ["scripts/wrangler.ts", "d1", "migrations", "apply", "DB", "--remote"], { cwd: STARTER, encoding: "utf8" });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain('"--remote" is not allowed');
    const negated = spawnSync(process.execPath, ["scripts/wrangler.ts", "deploy", "--dry-run", "--no-dry-run"], { cwd: STARTER, encoding: "utf8" });
    expect(negated.status).toBe(2);
    expect(negated.stderr).toContain('"--no-dry-run" is not allowed');
  });

  it("switches off telemetry, the banner's update check and the cf.json download", () => {
    expect(WRANGLER_ENV).toEqual({ WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true", CLOUDFLARE_CF_FETCH_ENABLED: "false" });
    expect(readFileSync(join(STARTER, "wrangler.jsonc"), "utf8")).toMatch(/"send_metrics": false/);
  });
});

describe("preflight (test plan edge: Node version, port in use)", () => {
  it("accepts the Node.js versions of engines.node and explains the others", () => {
    expect(manifest.engines.node).toBe(">=26.0.0 <27");
    expect(nodeVersionProblem(process.versions.node, manifest.engines.node)).toBeNull();
    expect(nodeVersionProblem("26.0.0", ">=26.0.0 <27")).toBeNull();
    expect(nodeVersionProblem("v26.13.1", ">=26.0.0 <27")).toBeNull();
    expect(nodeVersionProblem("26.1.0", ">=26.0.5 <27")).toBeNull();
    expect(nodeVersionProblem("26.0.4", ">=26.0.5 <27")).toMatch(/needs Node\.js >=26\.0\.5 <27/);
    expect(nodeVersionProblem("24.11.0", ">=26.0.0 <27")).toBe(
      'This app needs Node.js >=26.0.0 <27 (package.json "engines.node"), but this is Node.js 24.11.0. Install Node.js 26 and run the command again.',
    );
    expect(nodeVersionProblem("27.0.0", ">=26.0.0 <27")).toMatch(/but this is Node\.js 27\.0\.0/);
    expect(nodeVersionProblem("26.0.0", "^26")).toMatch(/must have the form/);
  });

  it("reads ports from the environment and rejects anything but 1-65535", () => {
    expect(portFromEnv({}, "KATA_WEB_PORT", 5173)).toBe(5173);
    expect(portFromEnv({ KATA_WEB_PORT: "" }, "KATA_WEB_PORT", 5173)).toBe(5173);
    expect(portFromEnv({ KATA_WEB_PORT: "4000" }, "KATA_WEB_PORT", 5173)).toBe(4000);
    for (const bad of ["0", "65536", "-1", "12ab", "1e3", " 80"]) expect(portFromEnv({ KATA_WEB_PORT: bad }, "KATA_WEB_PORT", 5173), bad).toMatch(/must be a port number/);
  });

  it("reports a port in use with the variable to change", async () => {
    const holder = createServer();
    await new Promise<void>((resolve) => holder.listen({ host: "127.0.0.1", port: 0 }, resolve));
    const port = (holder.address() as { port: number }).port;
    try {
      expect(await probePort("127.0.0.1", port)).toBe("in-use");
    } finally {
      await new Promise((resolve) => holder.close(resolve));
    }
    expect(await probePort("127.0.0.1", port)).toBe("free");
    expect(portInUseMessage("::1", 5173, "KATA_WEB_PORT")).toBe(
      "Port 5173 is already in use ([::1]:5173). Stop the program that uses it, or set KATA_WEB_PORT to a free port, and run the command again.",
    );
  });
});
