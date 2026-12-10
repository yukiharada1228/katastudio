// Checks the E2E suite's output before it is kept (E38-06, test plan "security"): traces (zip archives, read with
// `unzip -p`), screenshots, the HTML report and the logs must not contain the run's canary (KATA_E2E_CANARY, a
// random value the CI job gives the fixture API as a secret and the fixture's web server as a VITE_ variable) or
// anything shaped like an API key. With --require-trace it also fails when no trace was saved (E38-06-AT01).
//
// Base64 is decoded before searching: Playwright's HTML report (playwright-report/index.html) carries the test
// results, stdout, errors and attachments as an embedded zip in a `data:application/zip;base64,...` URI, so every
// base64 `data:` URI is decoded, and decoded zips are unpacked and scanned like a trace. A zip that cannot be
// unpacked is a finding, not a pass. The canary is also searched in its base64 forms.
//
// usage: node test/e2e/scan-artifacts.ts [--require-trace] <file or directory>...
// Exit 0: clean. Exit 1: a finding (the matched text is not printed) or no trace. Exit 2: wrong usage.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Spelled in parts: the template's own files must not contain these markers literally (the starter's secret scans,
// tests/framework/starter-extraction.test.ts and scripts/ci/check-secrets.ts, would flag this file).
const PATTERNS: { name: string; re: RegExp }[] = [
  { name: "canary marker", re: new RegExp(`${["KATA", "CANARY", ""].join("_")}[A-Za-z0-9]`) },
  { name: "Anthropic API key", re: new RegExp(`${["sk", "ant", ""].join("-")}[A-Za-z0-9_-]{20,}`) },
];

// A base64 `data:` URI (also URL-safe base64, and inside JSON strings where "/" may be written "\/").
const DATA_URI = /data:([\w.+-]+\/[\w.+-]+)?(?:;[\w.+-]+=[^;,"'\s]*)*;base64,((?:[A-Za-z0-9+/_=-]|\\\/)+)/g;
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const EMPTY_ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x05, 0x06]);
const MAX_DEPTH = 4;

export interface ScanResult {
  readonly files: number;
  readonly traces: number;
  /** Zip archives embedded as base64 `data:` URIs (the HTML report's data) that were unpacked and scanned. */
  readonly embeddedZips: number;
  readonly findings: readonly { file: string; rule: string }[];
}

function walk(path: string): string[] {
  if (!existsSync(path)) return [];
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path).flatMap((name) => walk(join(path, name)));
}

function isZip(data: Buffer): boolean {
  const head = data.subarray(0, 4);
  return head.equals(ZIP_MAGIC) || head.equals(EMPTY_ZIP_MAGIC);
}

/** The concatenated entries of a zip archive, or null when unzip cannot read it. */
function unzip(data: Buffer): Buffer | null {
  const dir = mkdtempSync(join(tmpdir(), "kata-e2e-scan-"));
  try {
    const file = join(dir, "embedded.zip");
    writeFileSync(file, data);
    const run = spawnSync("unzip", ["-p", file], { maxBuffer: 1024 * 1024 * 1024 });
    // 0: ok; 1: ok with warnings. An empty archive (no entries) exits 11 and holds nothing.
    if (run.status === 11 && data.subarray(0, 4).equals(EMPTY_ZIP_MAGIC)) return Buffer.alloc(0);
    return run.status === 0 || run.status === 1 ? run.stdout : null;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The canary as it reads inside base64 text, at each of the three byte alignments. */
function base64Forms(canary: string): string[] {
  const forms: string[] = [];
  for (let pad = 0; pad < 3; pad++) {
    const encoded = Buffer.concat([Buffer.alloc(pad), Buffer.from(canary)]).toString("base64");
    // Drop the characters that depend on the padding bytes or on what follows the value.
    const start = pad === 0 ? 0 : pad === 1 ? 2 : 3;
    const usableBytes = canary.length + pad;
    const end = Math.floor(usableBytes / 3) * 4;
    const form = encoded.slice(start, end);
    if (form.length >= 8) forms.push(form, form.replace(/\+/g, "-").replace(/\//g, "_"));
  }
  return forms;
}

export function scanArtifacts(paths: readonly string[], canary: string | undefined): ScanResult {
  const files = paths.flatMap(walk);
  const findings: { file: string; rule: string }[] = [];
  const seen = new Set<string>();
  const report = (file: string, rule: string) => {
    const key = `${file}\0${rule}`;
    if (seen.has(key)) return;
    seen.add(key);
    findings.push({ file, rule });
  };
  const withCanary = canary !== undefined && canary !== "";
  const canaryBase64 = withCanary ? base64Forms(canary) : [];
  let embeddedZips = 0;

  const scanBytes = (file: string, data: Buffer, depth: number): void => {
    if (isZip(data)) {
      const inner = unzip(data);
      if (inner === null) {
        report(file, "zip archive that cannot be unpacked");
        return;
      }
      scanBytes(file, inner, depth + 1);
      return;
    }
    // latin1 keeps every byte, so an ASCII value is found inside binary data too.
    const text = data.toString("latin1");
    if (withCanary && text.includes(canary)) report(file, "this run's canary");
    if (canaryBase64.some((form) => text.includes(form))) report(file, "this run's canary (base64)");
    for (const p of PATTERNS) if (p.re.test(text)) report(file, p.name);

    for (const match of text.matchAll(DATA_URI)) {
      const mime = match[1] ?? "";
      const decoded = Buffer.from(match[2].replaceAll("\\/", "/"), "base64");
      if (mime === "application/zip" || isZip(decoded)) {
        embeddedZips++;
        if (depth >= MAX_DEPTH) {
          report(file, "embedded zip nested too deeply to unpack");
          continue;
        }
        const inner = unzip(decoded);
        if (inner === null) report(file, "embedded zip that cannot be unpacked");
        else scanBytes(file, inner, depth + 1);
      } else if (depth < MAX_DEPTH) {
        scanBytes(file, decoded, depth + 1);
      }
    }
  };

  for (const file of files) {
    const data = readFileSync(file);
    if (file.endsWith(".zip") && !isZip(data)) {
      report(file, "zip archive that cannot be unpacked");
      continue;
    }
    scanBytes(file, data, 0);
  }
  return { files: files.length, traces: files.filter((f) => f.endsWith("trace.zip")).length, embeddedZips, findings };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const requireTrace = args.includes("--require-trace");
  const paths = args.filter((a) => a !== "--require-trace");
  if (paths.length === 0) {
    process.stderr.write("usage: node test/e2e/scan-artifacts.ts [--require-trace] <file or directory>...\n");
    process.exit(2);
  }
  const result = scanArtifacts(paths, process.env.KATA_E2E_CANARY);
  process.stdout.write(
    `E2E artifacts: ${result.files} files scanned, ${result.traces} traces, ${result.embeddedZips} embedded zips unpacked.\n`,
  );
  let failed = false;
  if (requireTrace && result.traces === 0) {
    process.stderr.write("No trace.zip was saved by the E2E run.\n");
    failed = true;
  }
  for (const f of result.findings) {
    process.stderr.write(`  - ${f.file}: ${f.rule} (matched text not printed)\n`);
    failed = true;
  }
  if (failed) process.exit(1);
  process.stdout.write("No canary or key-shaped text found.\n");
}
