// E40-01: does any Studio / kata code in the repository read Claude credentials, query the Keychain, pass
// ANTHROPIC_* / CLAUDE_CODE_OAUTH_TOKEN, or restrict the login method? Scans tracked files under apps/ and
// packages/ (code only). Writes results/static-scan.json. Intended to become a CI check (follow-up).
//
//   node probes/static-scan.mjs [repoRoot]
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = join(dirname(fileURLToPath(import.meta.url)), '..');
const repo = process.argv[2] ?? join(here, '..', '..');
const CODE = /\.(m?[jt]s|cjs|cts|tsx|jsx|sh|json)$/;
const RULES = [
  { id: 'credentials-file', re: /\.credentials\.json/ },
  { id: 'keychain-cli', re: /\bsecurity\s+(find|dump|export)-/ },
  { id: 'keychain-api', re: /SecItemCopyMatching|keytar|node-keychain/ },
  { id: 'anthropic-env', re: /ANTHROPIC_(API_KEY|AUTH_TOKEN)|CLAUDE_CODE_OAUTH_TOKEN/ },
  { id: 'claude-config-read', re: /['"`]~?\/?\.claude(\/|\.json)/ },
  { id: 'login-restriction', re: /forceLoginMethod|forceLoginOrgUUID|allowedProviders/ },
  { id: 'api-key-helper', re: /apiKeyHelper/ },
];
const files = execFileSync('git', ['ls-files', 'apps', 'packages'], { cwd: repo, encoding: 'utf8' })
  .split('\n').filter((f) => f && CODE.test(f));
const findings = [];
for (const f of files) {
  readFileSync(join(repo, f), 'utf8').split('\n').forEach((line, i) => {
    for (const r of RULES) if (r.re.test(line)) findings.push({ file: f, line: i + 1, rule: r.id });
  });
}
const head = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim();
const out = { spike: 'E40-01', generatedAt: new Date().toISOString(), commit: head, scanned: files.length, scannedFiles: files, rules: RULES.map((r) => r.id), findings };
writeFileSync(join(here, 'results', 'static-scan.json'), `${JSON.stringify(out, null, 2)}\n`);
console.log(`static scan: ${files.length} files, ${findings.length} findings`);
