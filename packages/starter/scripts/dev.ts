// `npm run dev` (E09-04): the API in Wrangler's local runtime (workerd, local D1) on 127.0.0.1:<KATA_API_PORT> and
// the web app in Vite on 127.0.0.1:<KATA_WEB_PORT>, which proxies /api and /health to the API. The web port is also
// opened on [::1] and forwarded to 127.0.0.1, because browsers resolve "localhost" to either address (threat model
// T-28, E40-03 PT-08). Both servers bind loopback only and refuse a Host header that does not name this machine
// (DNS rebinding): Vite through apps/web/vite.config.ts, which also limits CORS to loopback origins, and the API
// through its own check (packages/platform/http/loopback-host.ts). Stops both on Ctrl+C (SIGINT) or SIGTERM.
import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import { createConnection, createServer as createTcpServer, type Server } from "node:net";
import { fileURLToPath } from "node:url";
import { createServer as createViteServer, type ViteDevServer } from "vite";
import { nodeVersionProblem, portFromEnv, portInUseMessage, probePort } from "./lib/preflight.ts";
import { WRANGLER_ENTRY, WRANGLER_ENV, wranglerArgsProblem } from "./lib/wrangler.ts";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const LOOPBACK = "127.0.0.1";
const LOOPBACK6 = "::1";
const READY_TIMEOUT_MS = 120_000;

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { engines: { node: string } };
const versionProblem = nodeVersionProblem(process.versions.node, manifest.engines.node);
if (versionProblem !== null) fail(versionProblem);

const webPort = portFromEnv(process.env, "KATA_WEB_PORT", 5173);
const apiPort = portFromEnv(process.env, "KATA_API_PORT", 8787);
if (typeof webPort === "string") fail(webPort);
if (typeof apiPort === "string") fail(apiPort);
if (webPort === apiPort) fail(`KATA_WEB_PORT and KATA_API_PORT must differ (both are ${webPort}).`);

for (const [host, port, variable] of [[LOOPBACK, webPort, "KATA_WEB_PORT"], [LOOPBACK6, webPort, "KATA_WEB_PORT"], [LOOPBACK, apiPort, "KATA_API_PORT"]] as const) {
  if ((await probePort(host, port)) === "in-use") fail(portInUseMessage(host, port, variable));
}

let vite: ViteDevServer | undefined;
let stopping = false;

// [::1]:<web port> → 127.0.0.1:<web port>, listening once the web server is up.
const forwarder: Server = createTcpServer((socket) => {
  const upstream = createConnection({ host: LOOPBACK, port: webPort });
  socket.pipe(upstream).pipe(socket);
  socket.on("error", () => upstream.destroy());
  upstream.on("error", () => socket.destroy());
});

const wranglerArgs = ["dev", "--ip", LOOPBACK, "--port", String(apiPort), "--local-protocol", "http", "--show-interactive-dev-session=false"];
const wranglerProblem = wranglerArgsProblem(wranglerArgs);
if (wranglerProblem !== null) fail(wranglerProblem);

const wrangler: ChildProcess = spawn(
  process.execPath,
  [WRANGLER_ENTRY, ...wranglerArgs],
  { cwd: ROOT, stdio: ["ignore", "inherit", "inherit"], env: { ...process.env, ...WRANGLER_ENV } },
);

async function stop(code: number): Promise<never> {
  stopping = true;
  if (forwarder.listening) forwarder.close();
  if (wrangler.exitCode === null && wrangler.signalCode === null) wrangler.kill("SIGTERM");
  await vite?.close();
  process.exit(code);
}
process.once("SIGINT", () => void stop(0));
process.once("SIGTERM", () => void stop(0));

wrangler.once("exit", (code) => {
  if (stopping) return;
  process.stderr.write(`The API (wrangler dev) stopped with code ${String(code)}.\n`);
  void stop(code === 0 || code === null ? 1 : code);
});

try {
  // apps/web/vite.config.ts reads both ports for its dev server and its proxy.
  process.env.KATA_WEB_PORT = String(webPort);
  process.env.KATA_API_PORT = String(apiPort);
  vite = await createViteServer({ configFile: fileURLToPath(new URL("../apps/web/vite.config.ts", import.meta.url)) });
  await vite.listen();
} catch (error) {
  process.stderr.write(`The web dev server did not start: ${error instanceof Error ? error.message : String(error)}\n`);
  await stop(1);
}

// Skipped with a note when this machine has no IPv6 loopback.
forwarder.on("error", (error: NodeJS.ErrnoException) => {
  if (error.code === "EADDRINUSE") {
    process.stderr.write(`${portInUseMessage(LOOPBACK6, webPort, "KATA_WEB_PORT")}\n`);
    void stop(1);
  } else {
    process.stderr.write(`Not listening on [::1]:${webPort} (${error.code ?? error.message}); open http://127.0.0.1:${webPort}/ instead.\n`);
  }
});
forwarder.listen({ host: LOOPBACK6, port: webPort, exclusive: true });

// Ready when the API answers /health, first directly (no proxy errors while it starts), then through the web
// server's proxy.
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
      process.stderr.write(`The API did not answer /health within ${READY_TIMEOUT_MS / 1000}s.\n`);
      await stop(1);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}
process.stdout.write(`\nReady: http://localhost:${webPort}/ (API: /api/trpc, health: /health). Press Ctrl+C to stop.\n`);
