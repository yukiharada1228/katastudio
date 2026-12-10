// Fails when a tracked file contains something that looks like a credential, or the test canary marker.
// Fixtures that intentionally contain fake secrets live under tests/fixtures/secrets/.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { trackedFiles } from './tracked-files.ts';

export const CANARY_PREFIX = 'KATA_CANARY_';
/** Also used by scripts/pack-distribution.mjs on the files of a distribution tarball. */
export const SECRET_RULES: { name: string; re: RegExp }[] = [
  { name: 'private key', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/ },
  { name: 'AWS access key id', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: 'GitHub token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b/ },
  { name: 'Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: 'Slack token', re: /\bxox[abposr]-[A-Za-z0-9-]{10,}/ },
  { name: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'npm token', re: /\bnpm_[A-Za-z0-9]{36}\b/ },
  { name: 'OpenAI API key', re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{40,}/ },
  { name: 'Stripe secret key', re: /\b[rs]k_live_[A-Za-z0-9]{20,}/ },
  { name: 'Cloudflare API token assignment', re: /CLOUDFLARE_API_TOKEN\s*[=:]\s*['"]?[A-Za-z0-9_-]{40}/ },
  { name: 'canary marker', re: new RegExp(`${CANARY_PREFIX}[A-Za-z0-9]+`) },
];
const EXCLUDED_PREFIXES = ['tests/fixtures/secrets/', 'node_modules/'];
const EXCLUDED_FILES = new Set(['scripts/ci/check-secrets.ts', 'tests/ci/check-secrets.test.ts', 'package-lock.json']);
const MAX_BYTES = 2_000_000; // larger files and binaries are skipped and listed (not silently)

export interface SecretFinding { file: string; line: number; rule: string }
export const skippedFiles: string[] = [];

export function findSecrets(root: string, files: string[]): SecretFinding[] {
  const out: SecretFinding[] = [];
  for (const file of files) {
    if (EXCLUDED_FILES.has(file) || EXCLUDED_PREFIXES.some((p) => file.startsWith(p))) continue;
    const path = join(root, file);
    if (!existsSync(path)) continue;
    if (statSync(path).size > MAX_BYTES) { skippedFiles.push(`${file} (over ${MAX_BYTES} bytes)`); continue; }
    const buf = readFileSync(path);
    if (buf.includes(0)) { skippedFiles.push(`${file} (binary)`); continue; }
    buf.toString('utf8').split('\n').forEach((line, i) => {
      for (const r of SECRET_RULES) if (r.re.test(line)) out.push({ file, line: i + 1, rule: r.name });
    });
  }
  return out;
}

if (import.meta.main) {
  const root = process.cwd();
  const findings = findSecrets(root, trackedFiles(root));
  if (findings.length) {
    console.error(`secret check failed (${findings.length}); matched text is not printed:`);
    for (const f of findings) console.error(`  - ${f.file}:${f.line}: ${f.rule}`);
    process.exit(1);
  }
  for (const f of skippedFiles) console.log(`secret check: not scanned: ${f}`);
  console.log('secret check passed');
}
