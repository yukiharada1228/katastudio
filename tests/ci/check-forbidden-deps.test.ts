import { describe, expect, it } from 'vitest';
import { checkLockfilePackages, checkManifests, checkRepository, checkSources, isForbiddenPackage } from '../../scripts/ci/check-forbidden-deps.ts';
import { loadPolicy, type DependencyPolicy } from '../../scripts/ci/lockfile.ts';
import { tmpRepo } from '../helpers/tmp-repo.ts';

const empty: DependencyPolicy = { installScripts: {}, audit: { failOn: [], warnOn: [], exceptions: [] }, forbiddenPackageExceptions: [], forbiddenSourceExceptions: [] };
// Endpoint strings are assembled at runtime so that this test file is not itself a finding if it is ever scanned.
const oauthUrl = 'https://' + 'claude.ai' + '/oauth/authorize';
const apiHost = 'api.' + 'anthropic.com';

describe('forbidden-dependency check (E03-04-AT04)', () => {
  it('matches LLM SDK packages by exact name and scope', () => {
    for (const n of ['@anthropic-ai/sdk', '@anthropic-ai/claude-agent-sdk', '@anthropic-ai/claude-code', 'openai', 'ai', '@ai-sdk/anthropic', '@langchain/core', '@google/genai'])
      expect(isForbiddenPackage(n), n).toBeDefined();
    for (const n of ['aim', 'openai-like', 'hono', '@anthropic-ai2/x', 'zod']) expect(isForbiddenPackage(n), n).toBeUndefined();
  });

  it('fails when a workspace adds the Anthropic SDK or Agent SDK, including through an npm alias', () => {
    const findings = checkManifests([
      { dir: 'apps/studio-web', manifest: { dependencies: { '@anthropic-ai/sdk': '0.70.0', hono: '4.0.0' } } },
      { dir: 'packages/cli', manifest: { devDependencies: { agent: 'npm:@anthropic-ai/claude-agent-sdk@0.2.0' } } },
    ], empty);
    expect(findings.map((f) => `${f.where} ${f.what}`)).toEqual([
      'apps/studio-web/package.json (dependencies) @anthropic-ai/sdk',
      'packages/cli/package.json (devDependencies) @anthropic-ai/claude-agent-sdk',
    ]);
  });

  it('finds forbidden packages pulled in transitively (lockfile)', () => {
    const findings = checkLockfilePackages({ lockfileVersion: 3, packages: { '': {}, 'node_modules/x/node_modules/openai': { version: '5.0.0' }, 'node_modules/llm': { name: '@anthropic-ai/sdk', version: '1.0.0' }, 'node_modules/zod': { version: '4.0.0' } } }, empty);
    expect(findings.map((f) => `${f.where} ${f.what}`)).toEqual(['package-lock.json node_modules/x/node_modules/openai openai', 'package-lock.json node_modules/llm @anthropic-ai/sdk']);
  });

  it('reports code that refers to Claude OAuth/API endpoints, credentials or SDK imports, with file and line', () => {
    const root = tmpRepo({
      'packages/cli/src/login.ts': `// ok\nconst url = '${oauthUrl}';\n`,
      'apps/studio-web/src/api.ts': `import Anthropic from '@anthropic-ai/sdk';\nfetch('https://${apiHost}/v1/messages');\n`,
      'packages/starter/src/env.ts': 'const k = process.env.ANTHROPIC_API_KEY;\n',
      'packages/starter-python/app/llm.py': 'from anthropic import Anthropic\n',
      'packages/skills/upstream/x/SKILL.md': `See ${oauthUrl}\n`,
      'docs/notes.md': `${oauthUrl}\n`,
      'packages/cli/src/fine.ts': "import { z } from 'zod';\nconst aiText = 'ai';\n",
    });
    const files = ['apps/studio-web/src/api.ts', 'docs/notes.md', 'packages/cli/src/fine.ts', 'packages/cli/src/login.ts', 'packages/skills/upstream/x/SKILL.md', 'packages/starter-python/app/llm.py', 'packages/starter/src/env.ts'];
    expect(checkSources(root, files, empty).map((f) => `${f.where} ${f.what}`)).toEqual([
      'apps/studio-web/src/api.ts:1 LLM SDK import (JS/TS)',
      'apps/studio-web/src/api.ts:2 Anthropic API endpoint',
      'packages/cli/src/login.ts:2 Claude OAuth endpoint',
      'packages/starter-python/app/llm.py:1 LLM SDK import (Python)',
      'packages/starter/src/env.ts:1 Claude credential reference',
    ]);
  });

  it('honours a registered exception (e.g. the separately approved official ai module)', () => {
    const policy: DependencyPolicy = {
      ...empty,
      forbiddenPackageExceptions: [{ package: 'ai', paths: ['packages/module-registry'], approval: 'ADR-xxx', reason: 'official ai module' }],
      forbiddenSourceExceptions: [{ file: 'packages/module-registry/ai/index.ts', rule: 'LLM SDK import (JS/TS)', approval: 'ADR-xxx', reason: 'official ai module' }],
    };
    expect(checkManifests([{ dir: 'packages/module-registry', manifest: { dependencies: { ai: '5.0.0' } } }], policy)).toEqual([]);
    expect(checkManifests([{ dir: 'packages/cli', manifest: { dependencies: { ai: '5.0.0' } } }], policy)).toHaveLength(1);
    const root = tmpRepo({ 'packages/module-registry/ai/index.ts': "import { generateText } from 'ai';\n" });
    expect(checkSources(root, ['packages/module-registry/ai/index.ts'], policy)).toEqual([]);
  });

  // E09-02 review: packages/starter is negated out of the root workspaces (own lockfile); its manifest and its
  // lockfile (transitive dependencies) must still be checked.
  it('checks the manifest and the own lockfile of a project excluded from the root workspaces', () => {
    const lockOf = (packages: object) => ({ name: 'kata-starter', lockfileVersion: 3, packages: { '': {}, ...packages } });
    const root = tmpRepo({
      'package.json': { private: true, workspaces: ['packages/*', '!packages/starter'] },
      'package-lock.json': { name: 'root', lockfileVersion: 3, packages: { '': {} } },
      'packages/starter/package.json': { name: 'kata-starter', dependencies: { '@anthropic-ai/sdk': '0.70.0', hono: '4.0.0' } },
      'packages/starter/package-lock.json': lockOf({ 'node_modules/hono': { version: '4.0.0' }, 'node_modules/x/node_modules/ai': { version: '5.0.0' } }),
    });
    expect(checkRepository(root, [], empty).map((f) => `${f.where} ${f.what}`)).toEqual([
      'packages/starter/package.json (dependencies) @anthropic-ai/sdk',
      'packages/starter/package-lock.json node_modules/x/node_modules/ai ai',
    ]);
  });

  it('passes on the repository itself', () => {
    const root = process.cwd();
    expect(checkRepository(root, ['packages/skills/bin/verify.mjs', 'packages/skills/package.json'], loadPolicy(root))).toEqual([]);
  });
});
