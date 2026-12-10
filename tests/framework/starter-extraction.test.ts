// E09-02: the API base extracted from VideoQ into packages/starter (ADR-005, ADR-041, ADR-049, ADR-031).
// Runs without VideoQ and without the starter's node_modules: provenance against the E09-01 inventory (AT04),
// excluded dependencies and design-system paths (AT02), secrets / environment values (security), the dependency
// allowlist and the license boundary. The starter's own typecheck / lint / test / build run in its own CI job.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const STARTER = 'packages/starter';
const SKIP = new Set(['node_modules', 'dist', '.wrangler']);
// Output of the starter's own tools, ignored only at the starter root (`/storybook-static/` etc. in its .gitignore).
// Skipping these names at every depth would hide a source directory such as `apps/api/src/logs/` from the scans.
const SKIP_AT_ROOT = new Set(['storybook-static', 'logs', 'debug-storybook.log', 'test-results', 'playwright-report']);

type Mode = 'verbatim' | 'split' | 'new' | 'not-source';
interface Entry {
  path: string;
  mode: Mode;
  local_sha256: string;
  source?: { repository: string; commit: string; path: string; sha256: string };
  inventory?: { row: string; classification: string; extraction: string };
  non_author_check?: string;
  coauthored_by_trailers?: string[];
  changes?: string;
  lines_also_in_videoq?: { line: number; videoq_file: string }[];
}
interface PathRow { path: string; kind: 'file' | 'dir'; classification: string }
interface Inventory {
  source: { commit: string };
  paths: PathRow[];
  contributors: {
    non_author_commits: { commits: { files: string[] }[] }[];
    blame: { files_with_non_author_lines: { file: string }[] };
    co_author_trailers: { files: string[] }[];
  };
}
interface AllowPkg { name: string; version: string; dependency_type: string; alias_of?: string }
interface Allowlist {
  packages: AllowPkg[];
  excluded: { name: string }[];
  overrides: { videoq: { key: string; value: string; decision: string }[]; added: { key: string; value: string }[] };
}
interface Manifest {
  name: string;
  license: string;
  private?: boolean;
  scripts: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  overrides?: Record<string, string>;
}

const prov = JSON.parse(readFileSync('docs/framework/starter-provenance.json', 'utf8')) as { issue: string; source: { commit: string }; counts: Record<Mode, number>; files: Entry[] };
const inv = JSON.parse(readFileSync('tests/fixtures/videoq-inventory.json', 'utf8')) as Inventory;
const allow = JSON.parse(readFileSync(`${STARTER}/dependency-allowlist.json`, 'utf8')) as Allowlist;
const manifest = JSON.parse(readFileSync(`${STARTER}/package.json`, 'utf8')) as Manifest;
const lock = JSON.parse(readFileSync(`${STARTER}/package-lock.json`, 'utf8')) as { packages: Record<string, { version?: string; name?: string }> };

const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');
const walk = (dir: string, root = STARTER): string[] =>
  readdirSync(dir).flatMap((n) => {
    if (SKIP.has(n) || (dir === root && SKIP_AT_ROOT.has(n))) return [];
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p, root) : [relative(root, p).split(sep).join('/')];
  });
const files = walk(STARTER).sort();
const owner = (file: string): PathRow | undefined => {
  let best: PathRow | undefined;
  for (const p of inv.paths) {
    const hit = p.kind === 'dir' ? file.startsWith(p.path) : file === p.path;
    if (hit && (!best || p.path.length > best.path.length)) best = p;
  }
  return best;
};
const copied = prov.files.filter((e) => e.mode === 'verbatim' || e.mode === 'split');
// text files written or copied by the extraction (the allowlist names excluded packages on purpose; the lockfile is checked by name)
const textFiles = files.filter((f) => !['dependency-allowlist.json', 'package-lock.json', 'LICENSE'].includes(f));
const text = (f: string) => readFileSync(join(STARTER, f), 'utf8');

describe('the file walk behind the scans', () => {
  it('skips tool output only at the starter root, so a nested source directory with the same name is scanned', () => {
    const root = mkdtempSync(join(tmpdir(), 'starter-walk-'));
    try {
      for (const f of ['logs/a.log', 'storybook-static/index.html', 'debug-storybook.log', 'apps/api/src/logs/x.ts', 'apps/web/storybook-static/y.ts', 'node_modules/z/index.js', 'apps/web/node_modules/z/index.js']) {
        mkdirSync(join(root, f, '..'), { recursive: true });
        writeFileSync(join(root, f), '');
      }
      expect(walk(root, root).sort()).toEqual(['apps/api/src/logs/x.ts', 'apps/web/storybook-static/y.ts']);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

describe('provenance of the extraction (AT04, ADR-005 condition (1))', () => {
  it('records the fixed VideoQ commit of the inventory and every file it lists exists', () => {
    expect(prov.issue).toBe('E09-02');
    expect(prov.source.commit).toBe(inv.source.commit);
    for (const e of prov.files) expect(existsSync(join(STARTER, e.path)), e.path).toBe(true);
    expect(copied.length).toBe(prov.counts.verbatim + prov.counts.split);
    expect(copied.length).toBeGreaterThan(0);
  });

  it('keeps copied files as recorded: verbatim ones byte-identical to VideoQ, split ones with the change written down', () => {
    for (const e of copied) {
      expect(sha(join(STARTER, e.path)), `${e.path} changed since the provenance was recorded (rerun scripts/framework/starter_provenance.py)`).toBe(e.local_sha256);
      expect(e.source?.commit, e.path).toBe(inv.source.commit);
      if (e.mode === 'verbatim') expect(e.local_sha256, e.path).toBe(e.source?.sha256);
      else {
        expect(e.local_sha256, e.path).not.toBe(e.source?.sha256);
        expect(e.changes?.trim().length, e.path).toBeGreaterThan(10);
      }
    }
  });

  it('copies only core/optional files without non-author commits, non-author lines or Co-authored-by trailers', () => {
    const c = inv.contributors;
    const dirty = new Set([...c.non_author_commits.flatMap((g) => g.commits.flatMap((x) => x.files)), ...c.blame.files_with_non_author_lines.map((x) => x.file)]);
    const coauthored = new Set(c.co_author_trailers.flatMap((t) => t.files));
    for (const e of copied) {
      const src = e.source?.path ?? '';
      expect(['core', 'optional'], e.path).toContain(owner(src)?.classification);
      expect(owner(src)?.path, e.path).toBe(e.inventory?.row);
      expect(dirty.has(src), `${e.path} <- ${src}`).toBe(false);
      expect(coauthored.has(src), `${e.path} <- ${src}`).toBe(false);
      expect(e.non_author_check).toBe('clean');
      expect(e.coauthored_by_trailers).toEqual([]);
    }
  });

  it('does not copy the files ADR-005 condition (2) says must be written new', () => {
    const mustBeNew = ['packages/trpc/src/router.ts', 'packages/trpc/src/index.ts', 'packages/trpc/src/contracts.ts', 'packages/trpc/src/outputs.ts',
      'apps/api/src/types/bindings.ts', 'apps/api/src/trpc/context.ts', 'apps/api/src/app.ts', 'apps/api/src/index.ts', 'apps/api/src/lib/secret-encryption.ts',
      'apps/api/src/lib/auth.ts', 'apps/api/src/db/schema/sqlite/modern.ts', 'apps/api/src/shared/errors.ts', 'apps/api/src/db/errors.ts',
      'apps/api/src/application/use-case-bus.ts', 'apps/api/vitest.workers.config.ts', 'apps/api/wrangler.jsonc', 'apps/api/package.json'];
    for (const e of copied) expect(mustBeNew, e.path).not.toContain(e.source?.path);
  });

  it('procedures call use-cases directly: no string-keyed use-case bus is inherited (ADR-041)', () => {
    for (const f of textFiles.filter((x) => x.endsWith('.ts'))) {
      expect(text(f), f).not.toMatch(/createUseCaseBus|createRpcCaller|ctx\.call\(|RpcCaller/);
    }
  });
});

describe('excluded dependencies and design-system paths (AT02)', () => {
  const banned = /^(langchain|@langchain\/.*|openai|mediabunny|pg|@types\/pg|whisper.*|@videoq-jp\/.*)$/;

  it('has none of them in the manifest or the lockfile', () => {
    const declared = [manifest.dependencies, manifest.devDependencies, manifest.optionalDependencies, manifest.peerDependencies].flatMap((d) => Object.keys(d ?? {}));
    expect(declared.filter((n) => banned.test(n))).toEqual([]);
    const locked = Object.keys(lock.packages).filter((k) => k).map((k) => k.slice(k.lastIndexOf('node_modules/') + 'node_modules/'.length));
    expect(locked.length).toBeGreaterThan(0);
    expect(locked.filter((n) => banned.test(n))).toEqual([]);
  });

  it('does not name them or the Digital Agency design system in any extracted file', () => {
    for (const f of textFiles) {
      const t = text(f);
      expect(t, f).not.toMatch(/\b(langchain|openai|mediabunny|whisper)\b/i);
      expect(t, f).not.toMatch(/['"]pg['"/]|\bfrom ['"]pg\b/);
      expect(t, f).not.toMatch(/digital-agency|digital-go-jp|components\/ui\//i);
    }
  });
});

describe('no VideoQ secrets, environment values or production URLs (security)', () => {
  it('contains no credential, e-mail address, UUID, canary, VideoQ name or non-local URL', () => {
    for (const f of textFiles) {
      const t = text(f);
      expect(t, f).not.toMatch(/videoq/i);
      expect(t, f).not.toMatch(/[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z0-9.-]*[A-Za-z]{2,}/);
      // drizzle-kit's snapshot.json carries generated ids (E09-04 initial migration): only in its "id" and "prevIds".
      const uuidChecked = /^migrations\/[^/]+\/snapshot\.json$/.test(f) ? JSON.stringify({ ...(JSON.parse(t) as object), id: null, prevIds: null }) : t;
      expect(uuidChecked, f).not.toMatch(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i);
      expect(t, f).not.toMatch(/KATA_CANARY_|sk-ant-|ANTHROPIC_|CLAUDE_CODE_OAUTH|\.credentials\.json/);
      expect(t, f).not.toMatch(/workers\.dev|"account_id"|"database_id"|"routes?"\s*:|"zone_/);
      // Loopback only; the port may be interpolated (`${port}`, scripts/dev.ts). `.example` (RFC 2606) is a test's foreign origin.
      for (const m of t.matchAll(/https?:\/\/[^\s"'`)]+/g)) expect(m[0], f).toMatch(/^http:\/\/(?:(?:localhost|127\.0\.0\.1|\[::1\])(?::(?:\d+|\$\{\w+(?:\(|\}))?)?(?:\/|$)|[a-z]+\.example$)/);
    }
  });

  it('does not depend on Studio: no Studio session, management API or Studio UI package (design §1, §22.1)', () => {
    const deps = [manifest.dependencies, manifest.devDependencies, manifest.optionalDependencies, manifest.peerDependencies].flatMap((d) => Object.keys(d ?? {}));
    expect(deps.filter((n) => n.startsWith('@katastudio/'))).toEqual([]);
    for (const f of textFiles) expect(text(f), f).not.toMatch(/studio-ui|control-api|control-contracts|studio-server|studio_session/i);
  });
});

describe('dependencies follow the allowlist (ADR-031) and the license boundary (ADR-049)', () => {
  const byName = new Map(allow.packages.map((p) => [p.name, p]));
  const sections = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'] as const;

  it('pins every direct dependency to the allowlisted exact version and section', () => {
    for (const section of sections) {
      for (const [name, spec] of Object.entries(manifest[section] ?? {})) {
        const p = byName.get(name);
        expect(p, `${name} is not in the allowlist`).toBeDefined();
        expect(allow.excluded.some((x) => x.name === name), name).toBe(false);
        const alias = /^npm:((?:@[^/@]+\/)?[^@]+)@(.+)$/.exec(spec);
        expect(alias?.[1] ?? name, name).toBe(p?.alias_of ?? name);
        expect(alias?.[2] ?? spec, name).toBe(p?.version);
        expect(section, name).toBe(p?.dependency_type);
        // the lockfile resolves the same version
        expect(lock.packages[`node_modules/${name}`]?.version, name).toBe(p?.version);
      }
    }
  });

  it('only uses overrides the allowlist inherits from VideoQ or adds', () => {
    const inherited = new Map(allow.overrides.videoq.filter((o) => o.decision === 'inherit').map((o) => [o.key, o.value]));
    for (const [key, value] of Object.entries(manifest.overrides ?? {})) {
      expect(inherited.has(key) || allow.overrides.added.some((o) => o.key === key), key).toBe(true);
      // `$name` pins the override to the direct dependency of the same name (npm requires it for direct dependencies)
      if (value.startsWith('$')) expect(value.slice(1), key).toBe(key);
      else expect(value, key).toBe(inherited.get(key));
    }
  });

  it('is MIT, carries the MIT license text and is not a workspace of the PolyForm monorepo', () => {
    expect(manifest.license).toBe('MIT');
    expect(manifest.private).toBe(true);
    expect(readFileSync(`${STARTER}/LICENSE`, 'utf8')).toBe(readFileSync('LICENSE-MIT', 'utf8'));
    expect(readFileSync('LICENSING.md', 'utf8')).toMatch(/`packages\/starter`/);
    const root = JSON.parse(readFileSync('package.json', 'utf8')) as { workspaces: string[] };
    expect(root.workspaces).toContain('!packages/starter');
    const rootLock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, unknown> };
    // packages/starter itself, not packages/starter-ui (a root workspace whose sources are copied into the starter)
    expect(Object.keys(rootLock.packages).filter((k) => /(?:^|\/)packages\/starter(?:\/|$)/.test(k))).toEqual([]);
  });

  it('defines the standard scripts and keeps dependency install scripts off', () => {
    for (const s of ['typecheck', 'lint', 'test', 'build']) expect(manifest.scripts[s], s).toBeTruthy();
    expect(manifest.scripts.build).toContain('--dry-run');
    expect(readFileSync(`${STARTER}/.npmrc`, 'utf8')).toMatch(/^ignore-scripts=true$/m);
  });
});
