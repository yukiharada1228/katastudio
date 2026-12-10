// E09-04 AT01 (in place; the copy into an empty directory is recorded in docs/framework/extraction-map.md §13):
// `npm run dev` serves the welcome screen and answers /health, the typed API answers through the web server, both
// servers stay on loopback, and the web server refuses foreign Host headers and CORS origins (threat model T-28).
// Edge: a port in use stops dev before anything starts, with a message naming the variable to change.
import { spawn, type ChildProcess } from "node:child_process";
import { request } from "node:http";
import { createServer } from "node:net";
import { networkInterfaces } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { probePort } from "../../scripts/lib/preflight.ts";

const STARTER = join(import.meta.dirname, "../..");

async function freePort(): Promise<number> {
  for (;;) {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen({ host: "127.0.0.1", port: 0 }, resolve));
    const { port } = server.address() as { port: number };
    await new Promise((resolve) => server.close(resolve));
    if ((await probePort("::1", port)) !== "in-use") return port;
  }
}

interface Run {
  child: ChildProcess;
  output: () => string;
  exited: Promise<number | null>;
}

function startDev(env: Record<string, string>): Run {
  const child = spawn(process.execPath, ["scripts/dev.ts"], { cwd: STARTER, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  let text = "";
  child.stdout.on("data", (chunk: Buffer) => (text += chunk.toString()));
  child.stderr.on("data", (chunk: Buffer) => (text += chunk.toString()));
  const exited = new Promise<number | null>((resolve) => child.once("exit", (code) => resolve(code)));
  return { child, output: () => text, exited };
}

/** A raw HTTP GET, so that the Host and Origin headers can be set (fetch does not send a custom Host). */
function get(host: string, port: number, path: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }>((resolve, reject) => {
    const req = request({ host, port, path, headers }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

describe("npm run dev (AT01, T-28)", () => {
  let run: Run;
  let web: number;
  let api: number;

  beforeAll(async () => {
    [web, api] = [await freePort(), await freePort()];
    run = startDev({ KATA_WEB_PORT: String(web), KATA_API_PORT: String(api) });
    const deadline = Date.now() + 150_000;
    while (!run.output().includes("Ready: ")) {
      if (run.child.exitCode !== null) throw new Error(`dev exited early:\n${run.output()}`);
      if (Date.now() > deadline) throw new Error(`dev was not ready:\n${run.output()}`);
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }, 180_000);

  afterAll(async () => {
    if (run.child.exitCode === null) {
      run.child.kill("SIGTERM");
      await run.exited;
    }
  });

  it("prints where the app is", () => {
    expect(run.output()).toContain(`Ready: http://localhost:${web}/`);
  });

  it("serves the welcome screen's page and its entry module", async () => {
    const page = await get("127.0.0.1", web, "/", { Host: `localhost:${web}` });
    expect(page.status).toBe(200);
    expect(page.body).toContain('<div id="root"></div>');
    const entry = await get("127.0.0.1", web, "/src/main.tsx", { Host: `localhost:${web}` });
    expect(entry.status).toBe(200);
    expect(entry.body).toContain("createRoot");
    const home = await get("127.0.0.1", web, "/src/pages/home.tsx", { Host: `localhost:${web}` });
    expect(home.status).toBe(200);
    expect(home.body).toContain("home.title");
  });

  it("answers /health and a typed procedure through the web server (same origin as the page)", async () => {
    const health = await get("127.0.0.1", web, "/health", { Host: `localhost:${web}` });
    expect(health.status).toBe(200);
    expect(JSON.parse(health.body)).toEqual({ data: { status: "ok" } });
    const input = encodeURIComponent(JSON.stringify({ text: "hi" }));
    const echo = await get("127.0.0.1", web, `/api/trpc/system.echo?input=${input}`, { Host: `localhost:${web}` });
    expect(echo.status).toBe(200);
    expect((JSON.parse(echo.body) as { result: { data: { text: string } } }).result.data.text).toBe("hi");
  });

  it("answers on [::1] as well, for browsers that resolve localhost to IPv6 (E40-03 PT-08)", async ({ skip }) => {
    if ((await probePort("::1", 0)) === "unavailable") skip("no IPv6 loopback on this machine");
    const health = await get("::1", web, "/health", { Host: `localhost:${web}` });
    expect(health.status).toBe(200);
  });

  it("listens on loopback only", async ({ skip }) => {
    // The API answers directly on 127.0.0.1 …
    expect((await get("127.0.0.1", api, "/health")).status).toBe(200);
    // … and neither server accepts a connection on this machine's network address.
    const lan = Object.values(networkInterfaces()).flat().find((a) => a !== undefined && a.family === "IPv4" && !a.internal);
    if (lan === undefined) return skip("no non-loopback IPv4 address on this machine");
    for (const port of [web, api]) {
      const error = await get(lan.address, port, "/health").then(() => null, (e: NodeJS.ErrnoException) => e.code);
      expect(error, `${lan.address}:${port}`).toBe("ECONNREFUSED");
    }
  });

  it("negative: refuses a foreign Host header (DNS rebinding)", async () => {
    const res = await get("127.0.0.1", web, "/health", { Host: `attacker.example:${web}` });
    expect(res.status).toBe(403);
    expect(res.body).not.toContain('"status":"ok"');
  });

  it("negative: the API port refuses a foreign Host header as well (DNS rebinding past the web server)", async () => {
    const input = encodeURIComponent(JSON.stringify({ text: "hi" }));
    for (const path of ["/health", `/api/trpc/system.echo?input=${input}`]) {
      const res = await get("127.0.0.1", api, path, { Host: `attacker.example:${api}` });
      expect(res.status, path).toBe(403);
      expect(JSON.parse(res.body), path).toEqual({ error: { code: "FORBIDDEN_HOST", message: "This server only answers requests addressed to localhost." } });
    }
    expect((await get("127.0.0.1", api, "/health", { Host: `localhost:${api}` })).status).toBe(200);
  });

  it("negative: gives no CORS permission to a foreign origin, and does to a loopback one", async () => {
    const foreign = await get("127.0.0.1", web, "/src/main.tsx", { Host: `localhost:${web}`, Origin: "http://attacker.example" });
    expect(foreign.headers["access-control-allow-origin"]).toBeUndefined();
    const local = await get("127.0.0.1", web, "/src/main.tsx", { Host: `localhost:${web}`, Origin: "http://localhost:3000" });
    expect(local.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
  });

  it("stops both servers on SIGTERM", async () => {
    run.child.kill("SIGTERM");
    expect(await run.exited).toBe(0);
    await new Promise((resolve) => setTimeout(resolve, 500));
    expect(await probePort("127.0.0.1", web)).toBe("free");
    expect(await probePort("127.0.0.1", api)).toBe("free");
  }, 30_000);
});

describe("edge: a port in use", () => {
  it.each(["KATA_WEB_PORT", "KATA_API_PORT"])("stops before starting anything when %s is taken", async (variable) => {
    const holder = createServer();
    await new Promise<void>((resolve) => holder.listen({ host: "127.0.0.1", port: 0 }, resolve));
    const taken = (holder.address() as { port: number }).port;
    const other = await freePort();
    try {
      const run = startDev(variable === "KATA_WEB_PORT" ? { KATA_WEB_PORT: String(taken), KATA_API_PORT: String(other) } : { KATA_WEB_PORT: String(other), KATA_API_PORT: String(taken) });
      expect(await run.exited).toBe(1);
      expect(run.output()).toContain(`Port ${taken} is already in use (127.0.0.1:${taken}). Stop the program that uses it, or set ${variable} to a free port`);
      expect(run.output()).not.toContain("Ready: ");
    } finally {
      await new Promise((resolve) => holder.close(resolve));
    }
  });

  it("rejects a malformed port", async () => {
    const run = startDev({ KATA_WEB_PORT: "80a" });
    expect(await run.exited).toBe(1);
    expect(run.output()).toContain('KATA_WEB_PORT must be a port number from 1 to 65535 (found "80a").');
  });
});
