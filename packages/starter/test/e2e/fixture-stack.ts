// The booking fixture's dev stack for the E2E suite (E38-06), built like `npm run dev` (scripts/dev.ts, E09-04): the
// fixture API in Wrangler's local runtime (workerd, local D1) on 127.0.0.1:<KATA_E2E_FIXTURE_API_PORT> and the
// fixture's screens in Vite on 127.0.0.1:<KATA_E2E_FIXTURE_WEB_PORT>, which proxies /api and /health to the API with
// the starter's own Vite settings (test/e2e/fixture/vite.config.ts). Loopback only. The D1 database lives in a new
// temporary directory, removed on exit, so every run starts empty. Playwright starts this script (playwright.config.ts,
// `webServer`) and stops it with SIGTERM; it can also be started by hand for `KATA_E2E_SERVERS=external`.
//
// Wrangler runs with a fixed argument list (only the ports and the temporary directory vary), the starter's
// WRANGLER_ENV (no telemetry, no update check, no cf.json download) and no account: nothing leaves this machine.
import { spawn, type ChildProcess } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createServer as createViteServer, type ViteDevServer } from "vite";
import { nodeVersionProblem, portFromEnv, portInUseMessage, probePort } from "../../scripts/lib/preflight.ts";
import { WRANGLER_ENTRY, WRANGLER_ENV } from "../../scripts/lib/wrangler.ts";
import { DEFAULT_PORTS } from "./ports.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const LOOPBACK = "127.0.0.1";
const READY_TIMEOUT_MS = 120_000;

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { engines: { node: string } };
const versionProblem = nodeVersionProblem(process.versions.node, manifest.engines.node);
if (versionProblem !== null) fail(versionProblem);

const webPort = portFromEnv(process.env, "KATA_E2E_FIXTURE_WEB_PORT", DEFAULT_PORTS.KATA_E2E_FIXTURE_WEB_PORT);
const apiPort = portFromEnv(process.env, "KATA_E2E_FIXTURE_API_PORT", DEFAULT_PORTS.KATA_E2E_FIXTURE_API_PORT);
if (typeof webPort === "string") fail(webPort);
if (typeof apiPort === "string") fail(apiPort);
if (webPort === apiPort) fail(`KATA_E2E_FIXTURE_WEB_PORT and KATA_E2E_FIXTURE_API_PORT must differ (both are ${webPort}).`);
for (const [port, variable] of [[webPort, "KATA_E2E_FIXTURE_WEB_PORT"], [apiPort, "KATA_E2E_FIXTURE_API_PORT"]] as const) {
  if ((await probePort(LOOPBACK, port)) === "in-use") fail(portInUseMessage(LOOPBACK, port, variable));
}

const persistTo = mkdtempSync(join(tmpdir(), "kata-e2e-fixture-d1-"));
let vite: ViteDevServer | undefined;
let stopping = false;

const wrangler: ChildProcess = spawn(
  process.execPath,
  [
    WRANGLER_ENTRY,
    "dev",
    "--config", join("test", "e2e", "fixture", "wrangler.jsonc"),
    "--ip", LOOPBACK,
    "--port", String(apiPort),
    "--local-protocol", "http",
    "--persist-to", persistTo,
    "--show-interactive-dev-session=false",
  ],
  { cwd: ROOT, stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, ...WRANGLER_ENV } },
);

async function stop(code: number): Promise<never> {
  stopping = true;
  if (wrangler.exitCode === null && wrangler.signalCode === null) {
    const exited = new Promise((resolve) => wrangler.once("exit", resolve));
    wrangler.kill("SIGTERM");
    await exited;
  }
  await vite?.close();
  rmSync(persistTo, { recursive: true, force: true });
  process.exit(code);
}
process.once("SIGINT", () => void stop(0));
process.once("SIGTERM", () => void stop(0));
// Vite registers its own SIGTERM handler that exits the process, possibly before stop() is done: the last word is
// this synchronous exit hook, which stops Wrangler and removes the database directory whichever path exits.
process.once("exit", () => {
  if (wrangler.exitCode === null && wrangler.signalCode === null) wrangler.kill("SIGTERM");
  rmSync(persistTo, { recursive: true, force: true });
});

wrangler.once("exit", (code) => {
  if (stopping) return;
  process.stderr.write(`The fixture API (wrangler dev) stopped with code ${String(code)}.\n`);
  void stop(code === 0 || code === null ? 1 : code);
});

try {
  // apps/web/vite.config.ts (merged by the fixture's config) reads both ports for its dev server and its proxy.
  process.env.KATA_WEB_PORT = String(webPort);
  process.env.KATA_API_PORT = String(apiPort);
  vite = await createViteServer({ configFile: join(ROOT, "test", "e2e", "fixture", "vite.config.ts") });
  await vite.listen();
} catch (error) {
  process.stderr.write(`The fixture's web dev server did not start: ${error instanceof Error ? error.message : String(error)}\n`);
  await stop(1);
}

const deadline = Date.now() + READY_TIMEOUT_MS;
for (const origin of [`http://127.0.0.1:${apiPort}`, `http://127.0.0.1:${webPort}`]) {
  for (;;) {
    try {
      const response = await fetch(`${origin}/health`);
      if (response.ok) break;
    } catch {
      // not up yet
    }
    if (Date.now() > deadline) {
      process.stderr.write(`The fixture API did not answer /health within ${READY_TIMEOUT_MS / 1000}s.\n`);
      await stop(1);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
process.stdout.write(`\nFixture ready: http://127.0.0.1:${webPort}/bookings (API on port ${apiPort}). Press Ctrl+C to stop.\n`);
