// E38-06 test plan "failure" and "security" for the E2E suite (playwright.config.ts, test/e2e/), without a browser:
// with KATA_E2E_SERVERS=external and no dev server running, `playwright test` stops before any test with a message
// naming the servers to start; and the artifact scan (test/e2e/scan-artifacts.ts) finds a canary inside a trace
// archive, inside the HTML report's embedded base64 zip and in base64 text, fails on an embedded zip it cannot
// unpack and without a trace, and passes on clean output. The suite itself, and a negative run with a deliberate
// leak (KATA_E2E_CANARY_LEAK=1), run in CI.
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { scanArtifacts } from "../../test/e2e/scan-artifacts.ts";

const STARTER = join(import.meta.dirname, "../..");

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen({ host: "127.0.0.1", port: 0 }, resolve));
  const { port } = server.address() as { port: number };
  await new Promise((resolve) => server.close(resolve));
  return port;
}

function run(args: string[], env: Record<string, string>): Promise<{ code: number | null; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, args, { cwd: STARTER, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.once("exit", (code) => resolve({ code, output }));
  });
}

const temporary: string[] = [];
const tempDir = () => {
  const dir = mkdtempSync(join(tmpdir(), "kata-e2e-contract-"));
  temporary.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of temporary.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe("E2E suite without its dev servers (failure)", () => {
  it("fails before any test, naming the servers to start", async () => {
    const [web, fixture] = [await freePort(), await freePort()];
    const out = tempDir();
    const { code, output } = await run(
      ["node_modules/playwright/cli.js", "test", "--reporter=list", "--output", out],
      { KATA_E2E_SERVERS: "external", KATA_WEB_PORT: String(web), KATA_E2E_FIXTURE_WEB_PORT: String(fixture), CI: "" },
    );
    expect(code, output).not.toBe(0);
    expect(output).toContain("The E2E suite needs its dev servers, and these are not running:");
    expect(output).toContain(`starter: nothing answers http://127.0.0.1:${web}/health. Start "npm run dev"`);
    expect(output).toContain(`crud-fixture: nothing answers http://127.0.0.1:${fixture}/health. Start "node test/e2e/fixture-stack.ts"`);
    expect(output).not.toMatch(/\d+ passed/);
  });
});

describe("artifact scan (security)", () => {
  const hasZip = spawnSync("zip", ["-v"]).status === 0;

  function traceWith(dir: string, text: string): void {
    const work = join(dir, "work");
    mkdirSync(join(dir, "results", "a-test"), { recursive: true });
    mkdirSync(work);
    writeFileSync(join(work, "trace.trace"), text);
    const zip = spawnSync("zip", ["-q", join(dir, "results", "a-test", "trace.zip"), "trace.trace"], { cwd: work });
    expect(zip.status).toBe(0);
    rmSync(work, { recursive: true });
  }

  it.runIf(hasZip)("finds the run's canary inside a trace archive", () => {
    const dir = tempDir();
    const canary = `canary-e2e-${Math.random().toString(36).slice(2)}`;
    traceWith(dir, `{"type":"log","text":"env ${canary}"}`);
    const result = scanArtifacts([join(dir, "results")], canary);
    expect(result.traces).toBe(1);
    expect(result.findings).toEqual([{ file: join(dir, "results", "a-test", "trace.zip"), rule: "this run's canary" }]);
  });

  it.runIf(hasZip)("passes on clean output and counts the traces", () => {
    const dir = tempDir();
    traceWith(dir, '{"type":"log","text":"GET /health 200"}');
    writeFileSync(join(dir, "results", "e2e.log"), "7 passed\n");
    const result = scanArtifacts([join(dir, "results")], "canary-not-there");
    expect(result).toEqual({ files: 2, traces: 1, embeddedZips: 0, findings: [] });
  });

  // Playwright 1.65.1's HTML report keeps the results (stdout, errors, attachments) in index.html as
  // `window.playwrightReportBase64 = "data:application/zip;base64,..."`.
  function reportWith(dir: string, text: string): string {
    const work = join(dir, "work");
    mkdirSync(work, { recursive: true });
    // Repetitive filler, so zip deflates the entry and the plain or base64 text does not show through.
    writeFileSync(join(work, "report.json"), `${text}\n${"passed ".repeat(500)}`);
    const zip = spawnSync("zip", ["-q", join(dir, "report.zip"), "report.json"], { cwd: work });
    expect(zip.status).toBe(0);
    const base64 = readFileSync(join(dir, "report.zip")).toString("base64");
    rmSync(work, { recursive: true });
    rmSync(join(dir, "report.zip"));
    const report = join(dir, "playwright-report");
    mkdirSync(report);
    writeFileSync(join(report, "index.html"), `<script>window.playwrightReportBase64 = "data:application/zip;base64,${base64}";</script>`);
    return report;
  }

  it.runIf(hasZip)("finds the canary in the HTML report's embedded zip", () => {
    const dir = tempDir();
    const canary = `canary-e2e-${Math.random().toString(36).slice(2)}`;
    const report = reportWith(dir, `{"stdout":[{"text":"env ${canary}\\n"}]}`);
    const result = scanArtifacts([report], canary);
    expect(result.embeddedZips).toBe(1);
    expect(result.findings).toEqual([{ file: join(report, "index.html"), rule: "this run's canary" }]);

    const clean = reportWith(tempDir(), '{"stdout":[{"text":"7 passed\\n"}]}');
    expect(scanArtifacts([clean], canary)).toEqual({ files: 1, traces: 0, embeddedZips: 1, findings: [] });
  });

  it("fails on an embedded zip it cannot unpack, and finds a base64-encoded canary", () => {
    const dir = tempDir();
    const html = join(dir, "index.html");
    writeFileSync(html, `<script>x = "data:application/zip;base64,${Buffer.from("not a zip").toString("base64")}";</script>`);
    expect(scanArtifacts([html], undefined).findings).toEqual([{ file: html, rule: "embedded zip that cannot be unpacked" }]);

    const canary = `canary-e2e-${Math.random().toString(36).slice(2)}`;
    for (const prefix of ["", "a", "ab"]) {
      writeFileSync(html, `{"body":"${Buffer.from(`${prefix}{"env":"${canary}"}`).toString("base64")}"}`);
      expect(scanArtifacts([html], canary).findings, prefix).toEqual([{ file: html, rule: "this run's canary (base64)" }]);
    }
  });

  it("flags key-shaped text in a log, and the command fails without a trace", async () => {
    const dir = tempDir();
    const log = join(dir, "e2e.log");
    writeFileSync(log, `token ${["sk", "ant", ""].join("-")}${"x".repeat(24)}\n`);
    expect(scanArtifacts([log], undefined).findings).toEqual([{ file: log, rule: "Anthropic API key" }]);

    writeFileSync(log, "7 passed\n");
    const { code, output } = await run(["test/e2e/scan-artifacts.ts", "--require-trace", dir], {});
    expect(code).toBe(1);
    expect(output).toContain("No trace.zip was saved by the E2E run.");
  });
});
