// Forbidden-dependency check (ADR-048, ADR-050, docs/operations/dependency-policy.md).
//
// KataStudio does not build its own agent, its own OAuth or an auth broker: users run their own, unmodified
// Claude Code. So Studio, the kata CLI, the analyzers and the templates (everything under apps/ and packages/)
// must not depend on an LLM SDK (Anthropic SDK, Claude Agent SDK, Claude Code itself, other vendors' SDKs and
// LLM frameworks) and must not call Claude's OAuth/API endpoints or read Claude credentials.
//
// Checked offline (in `npm run check`):
//   1. dependencies of the root, every workspace and every separate project package.json (all dependency kinds);
//   2. every package in the root package-lock.json and in the lockfile of every project excluded from the root
//      workspaces (`!packages/starter`, own lockfile), transitive dependencies and npm aliases included;
//   3. tracked files under apps/ and packages/ for imports of those SDKs, the endpoints, and credential names.
// packages/skills/upstream/ is skipped: it is third-party documentation shipped unmodified (LICENSING.md), not
// code that runs. A reviewed exception (e.g. the generated app's official ai module, P1, approved separately)
// is registered in scripts/ci/dependency-policy.json with the approval reference.
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { entryNames, loadPolicy, readLockfile, type DependencyPolicy, type Lockfile } from './lockfile.ts';
import { trackedFiles } from './tracked-files.ts';
import { listLockfileProjects, listSeparateProjects, listWorkspaces, readManifest, type PackageManifest } from './workspaces.ts';

/** Exact names, or `@scope/*` for a whole scope. */
export const FORBIDDEN_PACKAGES: { pattern: string; reason: string }[] = [
  { pattern: '@anthropic-ai/*', reason: 'Anthropic SDKs, the Claude Agent SDK and Claude Code (Studio never bundles or drives Claude Code; ADR-050)' },
  { pattern: 'anthropic', reason: 'Anthropic client' },
  { pattern: 'claude-code', reason: 'Claude Code wrapper' },
  { pattern: 'openai', reason: 'OpenAI SDK' },
  { pattern: '@openai/*', reason: 'OpenAI SDKs' },
  { pattern: '@google/generative-ai', reason: 'Gemini SDK' },
  { pattern: '@google/genai', reason: 'Gemini SDK' },
  { pattern: '@google-cloud/vertexai', reason: 'Vertex AI SDK' },
  { pattern: '@aws-sdk/client-bedrock-runtime', reason: 'Amazon Bedrock runtime SDK' },
  { pattern: '@aws-sdk/client-bedrock-agent-runtime', reason: 'Amazon Bedrock agent SDK' },
  { pattern: '@mistralai/*', reason: 'Mistral SDK' },
  { pattern: 'cohere-ai', reason: 'Cohere SDK' },
  { pattern: 'groq-sdk', reason: 'Groq SDK' },
  { pattern: 'ollama', reason: 'Ollama client' },
  { pattern: 'replicate', reason: 'Replicate SDK' },
  { pattern: 'together-ai', reason: 'Together SDK' },
  { pattern: '@huggingface/inference', reason: 'Hugging Face inference SDK' },
  { pattern: 'ai', reason: 'Vercel AI SDK' },
  { pattern: '@ai-sdk/*', reason: 'Vercel AI SDK providers' },
  { pattern: 'langchain', reason: 'LLM framework' },
  { pattern: '@langchain/*', reason: 'LLM framework' },
  { pattern: 'llamaindex', reason: 'LLM framework' },
];

const PY_MODULES = ['anthropic', 'claude_agent_sdk', 'claude_code_sdk', 'openai', 'google\\.generativeai', 'google\\.genai', 'mistralai', 'cohere', 'groq', 'litellm', 'langchain\\w*', 'llama_index'];

export const SOURCE_RULES: { name: string; re: RegExp }[] = [
  { name: 'Anthropic API endpoint', re: /\bapi\.anthropic\.com\b|\bapi\.claude\.(?:ai|com)\b/i },
  { name: 'Claude OAuth endpoint', re: /\b(?:claude\.ai|claude\.com|anthropic\.com)\/[^\s'"`]*oauth/i },
  { name: 'other LLM API endpoint', re: /\bapi\.openai\.com\b|\bgenerativelanguage\.googleapis\.com\b|\bbedrock-runtime\.[a-z0-9-]+\.amazonaws\.com\b|\bapi\.mistral\.ai\b|\bapi\.cohere\.(?:ai|com)\b|\bapi\.groq\.com\b/i },
  { name: 'Claude credential reference', re: /\.claude\/\.credentials\.json|\b(?:ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|CLAUDE_CODE_OAUTH_TOKEN)\b/ },
  { name: 'LLM SDK import (JS/TS)', re: /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"](?:@anthropic-ai\/[^'"]+|openai|@openai\/[^'"]+|@google\/(?:generative-ai|genai)|@ai-sdk\/[^'"]+|ai|langchain(?:\/[^'"]*)?|@langchain\/[^'"]+|@mistralai\/[^'"]+|cohere-ai|groq-sdk|ollama|llamaindex)['"]/ },
  { name: 'LLM SDK import (Python)', re: new RegExp(`^\\s*(?:import|from)\\s+(?:${PY_MODULES.join('|')})(?:\\s|\\.|$)`) },
];

const SCANNED_PREFIXES = ['apps/', 'packages/'];
const SKIPPED_PREFIXES = ['packages/skills/upstream/'];
const MAX_BYTES = 2_000_000;

export interface ForbiddenFinding { where: string; what: string; reason: string }

export function isForbiddenPackage(name: string): { pattern: string; reason: string } | undefined {
  return FORBIDDEN_PACKAGES.find((f) => (f.pattern.endsWith('/*') ? name.startsWith(f.pattern.slice(0, -1)) : name === f.pattern));
}

/** The real package name behind a dependency spec (`npm:@anthropic-ai/sdk@1` -> `@anthropic-ai/sdk`). */
function aliasTarget(spec: string): string | undefined {
  const m = /^npm:((?:@[^/@]+\/)?[^@]+)/.exec(spec);
  return m?.[1];
}

function excepted(policy: DependencyPolicy, pkg: string, dir: string | undefined): boolean {
  return policy.forbiddenPackageExceptions.some((e) => e.package === pkg && (dir === undefined || e.paths.includes(dir)));
}

export function checkManifests(manifests: { dir: string; manifest: PackageManifest }[], policy: DependencyPolicy): ForbiddenFinding[] {
  const out: ForbiddenFinding[] = [];
  for (const { dir, manifest } of manifests) {
    for (const kind of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies'] as const) {
      for (const [name, spec] of Object.entries(manifest[kind] ?? {})) {
        for (const candidate of new Set([name, aliasTarget(spec) ?? name])) {
          const hit = isForbiddenPackage(candidate);
          if (hit && !excepted(policy, candidate, dir))
            out.push({ where: `${dir === '.' ? '' : `${dir}/`}package.json (${kind})`, what: candidate, reason: hit.reason });
        }
      }
    }
  }
  return out;
}

export function checkLockfilePackages(lock: Lockfile, policy: DependencyPolicy, file = 'package-lock.json'): ForbiddenFinding[] {
  const out: ForbiddenFinding[] = [];
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (path === '') continue;
    for (const name of entryNames(path, entry)) {
      const hit = isForbiddenPackage(name);
      if (hit && !excepted(policy, name, undefined)) out.push({ where: `${file} ${path}`, what: name, reason: hit.reason });
    }
  }
  return out;
}

export function checkSources(root: string, files: string[], policy: DependencyPolicy): ForbiddenFinding[] {
  const out: ForbiddenFinding[] = [];
  for (const file of files) {
    if (!SCANNED_PREFIXES.some((p) => file.startsWith(p)) || SKIPPED_PREFIXES.some((p) => file.startsWith(p))) continue;
    if (file.includes('/node_modules/')) continue;
    const path = join(root, file);
    if (!existsSync(path) || statSync(path).size > MAX_BYTES) continue;
    const buf = readFileSync(path);
    if (buf.includes(0)) continue;
    buf.toString('utf8').split('\n').forEach((line, i) => {
      for (const r of SOURCE_RULES) {
        if (!r.re.test(line)) continue;
        if (policy.forbiddenSourceExceptions.some((e) => e.file === file && e.rule === r.name)) continue;
        out.push({ where: `${file}:${i + 1}`, what: r.name, reason: 'Studio, kata CLI, analyzers and templates must not use LLM SDKs or Claude OAuth/API endpoints (ADR-050)' });
      }
    });
  }
  return out;
}

export function checkRepository(root: string, files: string[], policy: DependencyPolicy): ForbiddenFinding[] {
  const manifests = [{ dir: '.', manifest: readManifest(join(root, 'package.json')) }, ...listWorkspaces(root), ...listSeparateProjects(root)];
  return [
    ...checkManifests(manifests, policy),
    ...listLockfileProjects(root).flatMap((p) => checkLockfilePackages(readLockfile(join(root, p.lockfile)), policy, p.lockfile)),
    ...checkSources(root, files, policy),
  ];
}

if (import.meta.main) {
  const root = process.cwd();
  const findings = checkRepository(root, trackedFiles(root), loadPolicy(root));
  if (findings.length) {
    console.error(`forbidden-dependency check failed (${findings.length}):`);
    for (const f of findings) console.error(`  - ${f.where}: ${f.what} (${f.reason})`);
    process.exit(1);
  }
  console.log('forbidden-dependency check passed');
}
