// E09-01: the VideoQ extraction inventory is complete, consistent and safe to publish.
// The comparison against the fixed commit itself needs a VideoQ clone (scripts/framework/check_videoq_inventory.py);
// this test checks what can be checked without one.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Cls = 'core' | 'optional' | 'excluded' | 'undetermined';
type Ext = 'whole' | 'split' | 'none';
interface PathRow { path: string; kind: 'file' | 'dir'; classification: Cls; extraction: Ext; reason: string; covered_files: number }
interface Declared { manifest: string; section: string; range: string; resolved: string | null }
interface Dep { name: string; classification: Cls; reason: string; declared: Declared[]; lockfile_versions: string[] }
interface Pkg { path: string; name: string; manager: string; classification: Cls; extraction: Ext; reason: string }
interface Diff { section: string; name: string; manifest: string; design_declared: string | null; manifest_declared: string; resolved: string; declared_differs: boolean; resolved_differs: boolean }
interface Commit { sha: string; files: string[] }
interface Inventory {
  schema_version: number;
  source: { repository: string; commit: string; retrieved: string; tracked_files: number };
  paths: PathRow[];
  packages: Pkg[];
  dependencies: Dep[];
  version_diffs: Diff[];
  multiple_versions: { name: string; versions: string[] }[];
  contributors: {
    author_identities: string[];
    files_examined: number;
    non_author_commits: { name: string; kind: string; commits: Commit[] }[];
    co_author_trailers: { name: string; commits: string[]; files: string[] }[];
    blame: { files_with_non_author_lines: { file: string; non_author_lines: { name: string; kind: string; lines: number }[] }[] };
    other_person_files: string[];
    ai_agent_account_files: string[];
    bot_files: string[];
    third_party_notice_scan: { files_scanned: number; hits: string[] };
  };
}

const JSON_PATH = 'tests/fixtures/videoq-inventory.json';
const raw = readFileSync(JSON_PATH, 'utf8');
const inv = JSON.parse(raw) as Inventory;
const doc = readFileSync('docs/framework/videoq-inventory.md', 'utf8');
const COMMIT = '65e242ef48c6c46226ec3aea920aedfa115fe52d';
const CLASSES: Cls[] = ['core', 'optional', 'excluded', 'undetermined'];
const rules = new Map(inv.paths.map((p) => [p.path, p]));

/** The inventory row that governs a file: the longest matching path (directories end with "/"). */
const owner = (file: string): PathRow | undefined => {
  let best: PathRow | undefined;
  for (const p of inv.paths) {
    const hit = p.kind === 'dir' ? file.startsWith(p.path) : file === p.path;
    if (hit && (!best || p.path.length > best.path.length)) best = p;
  }
  return best;
};
const extracted = (file: string) => ['core', 'optional'].includes(owner(file)?.classification ?? '');
const floor = (range: string) => (range.startsWith('npm:') ? range.slice(range.lastIndexOf('@') + 1) : range).replace(/^[\^~]/, '');

describe('VideoQ inventory (E09-01)', () => {
  it('is pinned to the fixed commit in both the JSON and the document', () => {
    expect(inv.schema_version).toBe(1);
    expect(inv.source.commit).toBe(COMMIT);
    expect(inv.source.repository).toBe('https://github.com/videoq-jp/videoq');
    expect(doc.split('\n').slice(0, 5).join('\n')).toContain(COMMIT);
  });

  it('classifies every path with a reason (no unclassified rows; AT01)', () => {
    expect(inv.paths.length).toBeGreaterThan(0);
    expect(rules.size).toBe(inv.paths.length);
    for (const p of inv.paths) {
      expect(CLASSES, p.path).toContain(p.classification);
      expect(p.kind, p.path).toBe(p.path.endsWith('/') ? 'dir' : 'file');
      expect(p.reason.trim().length, p.path).toBeGreaterThan(3);
      expect(Number.isInteger(p.covered_files) && p.covered_files >= 0, p.path).toBe(true);
      if (p.classification === 'core' || p.classification === 'optional') expect(['whole', 'split'], p.path).toContain(p.extraction);
      else expect(p.extraction, p.path).toBe('none');
    }
    expect(inv.paths.reduce((n, p) => n + p.covered_files, 0)).toBe(inv.source.tracked_files);
  });

  it('classifies every top-level package and every dependency with a reason, none left undetermined (AT01)', () => {
    for (const x of [...inv.packages, ...inv.dependencies]) {
      expect(['core', 'optional', 'excluded'], x.name).toContain(x.classification);
      expect(x.reason.trim().length, x.name).toBeGreaterThan(3);
    }
    for (const w of ['apps/api', 'apps/web', 'packages/domain', 'packages/trpc', 'apps/docs', 'apps/demo-video', 'apps/worker', 'apps/inference/whisper', 'whisper.cpp'])
      expect(inv.packages.map((p) => p.path), w).toContain(w);
    expect(new Set(inv.dependencies.map((d) => d.name)).size).toBe(inv.dependencies.length);
    for (const d of inv.dependencies) expect(d.declared.length, d.name).toBeGreaterThan(0);
  });

  it('keeps video/RAG/LangChain/OpenAI/MCP/mediabunny/pg and design-system-only dependencies out of core (AT02)', () => {
    const banned = /^(@langchain\/|langchain$|langsmith$|openai$|@videoq-jp\/langchainjs-|js-tiktoken$|mediabunny$|pg$|@types\/pg$|@modelcontextprotocol\/|@hono\/mcp$|@better-auth\/oauth-provider$|@radix-ui\/|class-variance-authority$|tailwind-merge$|clsx$|@remotion\/|remotion$|@docusaurus\/)/;
    const hits = inv.dependencies.filter((d) => banned.test(d.name));
    expect(hits.length).toBeGreaterThanOrEqual(20);
    for (const d of hits) expect(d.classification, d.name).toBe('excluded');
    // the same holds for paths: PostgreSQL, design-system, MCP, LTI, Python and inference code is never extracted
    const bannedPaths = ['apps/api/src/persistence/postgres/', 'apps/api/src/db/pool.ts', 'apps/api/drizzle/', 'apps/api/src/features/lti/x.ts',
      'apps/api/src/features/mcp/x.ts', 'apps/api/src/tools/x.ts', 'apps/web/src/components/ui/x.tsx', 'apps/web/src/lib/digital-agency/cn.ts',
      'apps/web/src/styles/digital-agency.css', 'apps/web/components.json', 'apps/web/NOTICE', 'apps/web/THIRD_PARTY_LICENSES.md',
      'apps/web/scripts/sync-digital-agency-ui.mjs', 'apps/worker/x.py', 'apps/inference/whisper/x.py', 'whisper.cpp', 'LICENSE',
      'apps/api/worker-configuration.d.ts', 'apps/web/public/licenses/mediabunny.txt',
      // the MCP OAuth authorization server is excluded together with the repository and tests that operate on its tables
      'apps/api/src/application/identity/oauth-consent.ts', 'apps/web/src/lib/oauthResume.ts',
      'apps/api/src/persistence/contracts/oauth-grant-repository.ts', 'apps/api/src/persistence/d1/oauth-grant-repository.ts',
      'apps/api/test/persistence/contracts/oauth-grant.contract.ts', 'apps/api/test/oauth-grant.integration.test.ts'];
    for (const f of bannedPaths) expect(extracted(f.endsWith('/') ? `${f}x.ts` : f), f).toBe(false);
    // no extracted row describes itself as part of the OAuth grant / provider feature
    for (const p of inv.paths.filter((x) => x.classification === 'core' || x.classification === 'optional'))
      expect(/oauth-grant|oauth-provider/i.test(p.path), p.path).toBe(false);
  });

  it('records the D1 path for extraction and the PostgreSQL path as excluded', () => {
    expect(owner('apps/api/drizzle.d1.config.ts')?.classification).toBe('core');
    expect(owner('apps/api/src/db/d1/connection.ts')?.classification).toBe('core');
    expect(owner('apps/api/src/db/schema/sqlite/columns.ts')?.classification).toBe('core');
    expect(owner('apps/api/vitest.workers.config.ts')?.classification).toBe('core');
    expect(owner('apps/api/drizzle.config.ts')?.classification).toBe('excluded');
    expect(owner('apps/api/src/db/schema/modern.ts')?.classification).toBe('excluded');
  });

  it('marks files mixing generic and business code as "split" (edge case)', () => {
    const split = inv.paths.filter((p) => p.extraction === 'split');
    expect(split.length).toBeGreaterThan(0);
    expect(rules.get('apps/api/src/lib/auth.ts')?.extraction).toBe('split');
    expect(doc).toContain('分割して抽出');
    // files verified (2026-12-10, fixed commit) to contain PostgreSQL / MCP / LTI branches or to import excluded or
    // undetermined modules; check_videoq_inventory.py (7) re-checks the import closure against the commit itself
    const mixed = ['apps/api/src/persistence/auth.ts', 'apps/api/src/middleware/cors.ts', 'apps/api/src/middleware/security-headers.ts',
      'apps/api/tsconfig.application.json', 'apps/api/src/persistence/contracts/user-repository.ts', 'apps/api/src/application/csv.ts',
      'apps/api/src/shared/csv.ts', 'apps/api/src/lib/mail.ts', 'apps/web/vitest.setup.ts', 'apps/web/src/lib/document-logout.test.tsx',
      'apps/api/test/billing-redirects.test.ts', 'apps/api/src/persistence/d1/idempotency-retention-repository.ts'];
    for (const f of mixed) {
      expect(owner(f)?.path, f).toBe(f);
      expect(owner(f)?.extraction, f).toBe('split');
    }
  });

  it('keeps undetermined rows out of extraction and lists every one of them in the document (failure case)', () => {
    const und = inv.paths.filter((p) => p.classification === 'undetermined');
    expect(und.length).toBeGreaterThan(0);
    const section = doc.slice(doc.indexOf('## 9. 未確定'), doc.indexOf('## 10.'));
    for (const p of und) {
      expect(p.extraction).toBe('none');
      expect(section, p.path).toContain(`\`${p.path}\``);
    }
  });

  it('lists every declared-vs-resolved difference (AT03)', () => {
    for (const v of inv.version_diffs) {
      const d = inv.dependencies.find((x) => x.name === v.name);
      const e = d?.declared.find((x) => x.manifest === v.manifest);
      expect(e, `${v.name} ${v.manifest}`).toBeDefined();
      expect(v.manifest_declared).toBe(e?.range);
      expect(v.resolved).toBe(e?.resolved);
      expect(v.declared_differs).toBe(v.design_declared !== null && v.design_declared !== v.manifest_declared);
      // workspace packages (@videoq/*) resolve to a link, not a version
      expect(v.resolved_differs).toBe(v.design_declared !== null && !v.resolved.startsWith('link:') && floor(v.design_declared) !== v.resolved);
    }
    const all = inv.dependencies.flatMap((d) => d.declared.flatMap((e) => (e.resolved !== null && !e.resolved.startsWith('link:') && floor(e.range) !== e.resolved ? [{ name: d.name, resolved: e.resolved }] : [])));
    const table = doc.slice(doc.indexOf('### 7.2'), doc.indexOf('### 7.3'));
    const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    for (const { name, resolved } of all) expect(table, name).toMatch(new RegExp(`\\| \`${esc(name)}\` \\|[^\\n]*\\| ${esc(resolved)} \\|`));
    expect(table.split('\n').filter((l) => l.startsWith('| `')).length).toBe(all.length);
    for (const m of inv.multiple_versions) expect(m.versions.length, m.name).toBeGreaterThan(1);
  });

  it('records non-author commits for extracted files only, with bots and AI accounts listed separately (AT04)', () => {
    const c = inv.contributors;
    expect(c.files_examined).toBeGreaterThan(0);
    expect(c.author_identities.length).toBeGreaterThan(0);
    for (const a of c.non_author_commits) {
      expect(c.author_identities).not.toContain(a.name);
      expect(['bot', 'ai_agent_account', 'other_person', 'unlinked_name', 'unknown']).toContain(a.kind);
      if (a.name.endsWith('[bot]')) expect(a.kind).toBe('bot');
      for (const x of a.commits) {
        expect(x.sha).toMatch(/^[0-9a-f]{40}$/);
        for (const f of x.files) expect(extracted(f), f).toBe(true);
      }
    }
    const section = doc.slice(doc.indexOf('## 8.'), doc.indexOf('## 9.'));
    for (const s of c.blame.files_with_non_author_lines) {
      expect(extracted(s.file), s.file).toBe(true);
      expect(section, s.file).toContain(`\`${s.file}\``);
    }
    const byKind = (k: string[]) => [...new Set(c.blame.files_with_non_author_lines.filter((s) => s.non_author_lines.some((x) => k.includes(x.kind))).map((s) => s.file))].sort();
    expect(c.other_person_files).toEqual(byKind(['other_person', 'unlinked_name', 'unknown']));
    expect(c.ai_agent_account_files).toEqual(byKind(['ai_agent_account']));
    expect(c.bot_files).toEqual(byKind(['bot']));
    // the document states the count of other people's contributions, including when it is zero
    expect(section).toContain(c.other_person_files.length === 0 ? '作者以外の人（人間）のアカウントによる寄与: 0件' : c.other_person_files[0]);
    expect(c.third_party_notice_scan.files_scanned).toBe(c.files_examined);
    expect(c.third_party_notice_scan.hits).toEqual([]);
  });

  it('contains no e-mail address, UUID (production resource IDs) or secret canary (security)', () => {
    for (const [name, text] of [[JSON_PATH, raw], ['docs/framework/videoq-inventory.md', doc]] as const) {
      expect(text, name).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z0-9.-]*[A-Za-z]{2,}/);
      expect(text, name).not.toMatch(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i);
      expect(text, name).not.toMatch(/KATA_CANARY_/);
      expect(text, name).not.toMatch(/noreply|users\.noreply/);
    }
  });
});
