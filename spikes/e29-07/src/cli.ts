// usage: node src/cli.ts <project-root> [--today YYYY-MM-DD]
// reads <root>/tsconfig.json, <root>/db-policy.config.json and (optional) <root>/db-policy-exceptions.json
import fs from 'node:fs';
import path from 'node:path';
import { checkProject, type Finding, type PolicyConfig } from './checker.ts';
import { applyRegistry, validateRegistry, type Registry, type RegistryProblem } from './exceptions.ts';

export interface RunResult { ok: boolean; findings: Finding[]; registryProblems: RegistryProblem[] }

export function run(rootDir: string, today: string): RunResult {
  const root = path.resolve(rootDir);
  const config = JSON.parse(fs.readFileSync(path.join(root, 'db-policy.config.json'), 'utf8')) as PolicyConfig;
  const regPath = path.join(root, 'db-policy-exceptions.json');
  const reg: Registry = fs.existsSync(regPath) ? JSON.parse(fs.readFileSync(regPath, 'utf8')) as Registry : { version: 1, exceptions: [] };
  const findings = checkProject(root, path.join(root, 'tsconfig.json'), config);
  const problems = validateRegistry(reg, root, today);
  const unused = applyRegistry(findings, reg, problems);
  const registryProblems = [...problems, ...unused];
  const ok = findings.every((f) => f.status === 'excepted') && registryProblems.length === 0;
  return { ok, findings, registryProblems };
}

if (import.meta.main) {
  const args = process.argv.slice(2);
  const t = args.indexOf('--today');
  const today = t >= 0 ? args[t + 1]! : new Date().toISOString().slice(0, 10);
  const root = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--today');
  if (!root) { console.error('usage: node src/cli.ts <project-root> [--today YYYY-MM-DD]'); process.exit(2); }
  const res = run(root, today);
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.ok ? 0 : 1);
}
