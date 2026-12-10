// Checks the E2E suite's output before it is kept (E38-06, test plan "security"): traces (zip archives, read with
// `unzip -p`), screenshots, the HTML report and the logs must not contain the run's canary (KATA_E2E_CANARY, a
// random value the CI job puts into the dev servers' environment) or anything shaped like an API key. With
// --require-trace it also fails when no trace was saved (E38-06-AT01).
//
// usage: node test/e2e/scan-artifacts.ts [--require-trace] <file or directory>...
// Exit 0: clean. Exit 1: a finding (the matched text is not printed) or no trace. Exit 2: wrong usage.
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Spelled in parts: the template's own files must not contain these markers literally (the starter's secret scans,
// tests/framework/starter-extraction.test.ts and scripts/ci/check-secrets.ts, would flag this file).
const PATTERNS: { name: string; re: RegExp }[] = [
  { name: "canary marker", re: new RegExp(`${["KATA", "CANARY", ""].join("_")}[A-Za-z0-9]`) },
  { name: "Anthropic API key", re: new RegExp(`${["sk", "ant", ""].join("-")}[A-Za-z0-9_-]{20,}`) },
];

export interface ScanResult {
  readonly files: number;
  readonly traces: number;
  readonly findings: readonly { file: string; rule: string }[];
}

function walk(path: string): string[] {
  if (!existsSync(path)) return [];
  if (!statSync(path).isDirectory()) return [path];
  return readdirSync(path).flatMap((name) => walk(join(path, name)));
}

function content(file: string): Buffer {
  if (!file.endsWith(".zip")) return readFileSync(file);
  const unzip = spawnSync("unzip", ["-p", file], { maxBuffer: 1024 * 1024 * 1024 });
  if (unzip.status !== 0) throw new Error(`Cannot read ${file} with unzip (exit ${String(unzip.status)}).`);
  return unzip.stdout;
}

export function scanArtifacts(paths: readonly string[], canary: string | undefined): ScanResult {
  const files = paths.flatMap(walk);
  const findings: { file: string; rule: string }[] = [];
  for (const file of files) {
    const data = content(file);
    // latin1 keeps every byte, so an ASCII value is found inside binary data too.
    const text = data.toString("latin1");
    if (canary !== undefined && canary !== "" && text.includes(canary)) findings.push({ file, rule: "this run's canary" });
    for (const p of PATTERNS) if (p.re.test(text)) findings.push({ file, rule: p.name });
  }
  return { files: files.length, traces: files.filter((f) => f.endsWith("trace.zip")).length, findings };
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
  process.stdout.write(`E2E artifacts: ${result.files} files scanned, ${result.traces} traces.\n`);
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
