// E32-06: kata init places the pinned core template into an empty directory.
// AT01 empty directory -> starter placed, template version and hashes recorded in .studio/, JSON output passes the
// schema; AT02 a directory with files -> nothing changes, conflict exit code; AT03 --dry-run --json -> no change, the
// placement plan is printed. Test plan: normal (placed tree equals the template, Git repository, operation log),
// edge (Japanese, spaces and symbols in names), failure (a failure while placing leaves nothing), security (path
// traversal, symlinks, nested projects, no absolute path or raw argument in the output).
import { spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { CORE_RECORD_PATH, CoreRecordSchema } from '../../src/contracts/core.ts';
import { LOCK_PATH, ModuleLockSchema } from '../../src/contracts/lock.ts';
import { CommandOutputSchema } from '../../src/contracts/output.ts';
import { InitDataSchema, normalizeProjectName, setInitTestHooks, type InitData } from '../../src/commands/init.ts';
import { BUNDLED_CORE_TEMPLATE, CORE_TEMPLATE_SHA256 } from '../../src/core/pinned.ts';
import { STAGE_PREFIX } from '../../src/core/place.ts';
import { loadCoreTemplate } from '../../src/core/template.ts';
import { OPLOG_DIR, OPLOG_FILE } from '../../src/oplog.ts';
import { kata, makeProject, sha, tempDir, treeDigest } from './helpers.ts';

const core = (() => {
  const r = loadCoreTemplate(BUNDLED_CORE_TEMPLATE);
  if (!r.ok) throw new Error(r.problem);
  return r.value;
})();

interface InitOutput {
  status: string;
  exitCode: number;
  dryRun: boolean;
  planDigest: string | null;
  diagnostics: { ruleId: string; severity: string; message: string }[];
  changes?: { path: string; action: string; preimageSha256: string | null; postimageSha256: string | null }[];
  conflicts?: { path: string; expectedSha256: string | null; actualSha256: string | null }[];
  data?: InitData;
}

async function init(cwd: string, argv: string[] = []) {
  const r = await kata(['init', ...argv, '--json'], { cwd, randomOperationId: true });
  const json = JSON.parse(r.stdout) as unknown;
  // Every output passes the common contract and init's strict data schema (AT01: "JSON出力がスキーマに合格").
  const out = CommandOutputSchema.parse(json) as unknown as InitOutput;
  if (out.data !== undefined) InitDataSchema.parse(out.data);
  return { ...r, out };
}

/** Every regular file under root (POSIX relative paths), without .git and the operation log. */
function files(root: string): string[] {
  const out: string[] = [];
  const walk = (rel: string) => {
    for (const name of readdirSync(rel ? join(root, rel) : root)) {
      const r = rel ? `${rel}/${name}` : name;
      if (r === '.git' || r === OPLOG_DIR) continue;
      const st = lstatSync(join(root, r));
      if (st.isDirectory()) walk(r);
      else out.push(r);
    }
  };
  walk('');
  return out.sort();
}

const hasGit = spawnSync('git', ['--version']).status === 0;

afterEach(() => setInitTestHooks({}));

describe('AT01: kata init --json in an empty directory', () => {
  it('places the starter, records the template version and hashes in .studio/, and the output passes the schema', async () => {
    const dir = join(tempDir('init-at01'), 'my-app');
    mkdirSync(dir);
    const { code, stdout, stderr, out } = await init(dir);
    expect(code).toBe(0);
    expect(stderr).toBe('');
    expect(out).toMatchObject({ status: 'ok', exitCode: 0, dryRun: false, diagnostics: [] });
    expect(out.planDigest).toMatch(/^[0-9a-f]{64}$/);

    // The placed tree is exactly the plan, and every file has its postimage hash.
    const changes = out.changes!;
    expect(files(dir)).toEqual(changes.map((c) => c.path));
    for (const c of changes) {
      expect(c).toMatchObject({ action: 'create', preimageSha256: null });
      expect(sha(readFileSync(join(dir, c.path)))).toBe(c.postimageSha256);
    }
    // Every template file is there; only the name members differ from the template.
    for (const f of core.template.files) {
      const placed = readFileSync(join(dir, f.path), 'utf8');
      if (['package.json', 'package-lock.json', 'wrangler.jsonc'].includes(f.path)) expect(placed).toBe(f.text.split('"name": "kata-starter"').join('"name": "my-app"'));
      else expect(placed).toBe(f.text);
    }
    expect(JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'))).toMatchObject({ name: 'my-app' });

    // Template version and hashes in .studio/.
    const record = CoreRecordSchema.parse(JSON.parse(readFileSync(join(dir, CORE_RECORD_PATH), 'utf8')));
    expect(record).toEqual({
      schemaVersion: 1,
      template: { name: 'core', version: core.template.version, treeSha256: core.template.source.treeSha256, snapshotSha256: CORE_TEMPLATE_SHA256, source: { package: 'kata-starter', path: 'packages/starter' } },
      cliVersion: '0.0.0',
      projectName: 'my-app',
    });
    expect(ModuleLockSchema.parse(JSON.parse(readFileSync(join(dir, LOCK_PATH), 'utf8')))).toEqual({ schemaVersion: 1, coreVersion: core.template.version, modules: [] });
    expect(out.data).toMatchObject({
      template: { name: 'core', version: core.template.version, treeSha256: core.template.source.treeSha256, snapshotSha256: CORE_TEMPLATE_SHA256 },
      project: { name: 'my-app', nameSource: 'directory' },
      target: { state: 'empty', entryCount: 0 },
      fileCount: core.template.files.length + 2,
      studioFiles: [CORE_RECORD_PATH, LOCK_PATH],
    });
    // No staging directory is left, and no absolute path is printed.
    expect(readdirSync(dir).some((n) => n.startsWith(STAGE_PREFIX))).toBe(false);
    expect(stdout).not.toContain(dir);
  });

  it('the new directory is a kata project: list sees the core version, and init itself is the first record of its operation log', async () => {
    const dir = join(tempDir('init-project'), 'fresh');
    mkdirSync(dir);
    const { out } = await init(dir);
    const list = await kata(['list', '--json'], { cwd: dir });
    expect(JSON.parse(list.stdout)).toMatchObject({ status: 'ok', data: { lock: 'present', modules: [{ kind: 'core', name: 'core', version: core.template.version }] } });
    const log = readFileSync(join(dir, OPLOG_DIR, OPLOG_FILE), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Record<string, unknown>);
    expect(log[0]).toMatchObject({ command: 'init', status: 'ok', exitCode: 0, dryRun: false, planDigest: out.planDigest, args: ['init', '--json'] });
    expect(log[1]).toMatchObject({ command: 'list' });
  });

  it.skipIf(!hasGit)('creates a Git repository (no commit, no network); not inside an existing repository; not with --no-git', async () => {
    const base = tempDir('init-git');
    const a = join(base, 'a');
    const { out } = await init(base, ['a']);
    expect(out.data?.git).toEqual({ action: 'init', result: 'initialized' });
    expect(lstatSync(join(a, '.git')).isDirectory()).toBe(true);
    expect(spawnSync('git', ['rev-parse', '--verify', '-q', 'HEAD'], { cwd: a }).status).not.toBe(0);

    const b = await init(base, ['b', '--no-git']);
    expect(b.out.data?.git).toEqual({ action: 'skip-requested', result: 'not-run' });
    expect(existsSync(join(base, 'b', '.git'))).toBe(false);

    const repo = join(base, 'repo');
    mkdirSync(repo);
    expect(spawnSync('git', ['init', '-q'], { cwd: repo }).status).toBe(0);
    const c = await init(repo, ['apps-c']);
    expect(c.out.data?.git).toEqual({ action: 'inside-repository', result: 'not-run' });
    expect(existsSync(join(repo, 'apps-c', '.git'))).toBe(false);
  });

  it('a missing directory is created (its parent must exist); a relative path is resolved from the working directory', async () => {
    const base = tempDir('init-missing');
    const { code, out } = await init(base, ['nested-app', '--no-git']);
    expect(code).toBe(0);
    expect(out.data?.target).toEqual({ state: 'missing', entryCount: 0 });
    expect(files(join(base, 'nested-app'))).toEqual(out.changes!.map((c) => c.path));
    expect(readdirSync(base)).toEqual(['nested-app']);
  });
});

describe('AT02: a directory that has files', () => {
  it.each([
    ['a regular file', (d: string) => writeFileSync(join(d, 'notes.txt'), 'mine\n')],
    ['only a hidden file', (d: string) => writeFileSync(join(d, '.DS_Store'), 'x')],
    ['an empty .git directory', (d: string) => mkdirSync(join(d, '.git'))],
    ['a file the template also has', (d: string) => writeFileSync(join(d, 'package.json'), '{"name":"mine"}\n')],
    ['a symlink', (d: string) => symlinkSync('/nonexistent', join(d, 'link'))],
    // Names that are not portable project paths are still conflicts (exit 3), never invalid-input (exit 2).
    ['only an NFD-named file', (d: string) => writeFileSync(join(d, 'か\u3099.txt'), 'x')],
    ['only a name with ":"', (d: string) => writeFileSync(join(d, 'a:b'), 'x')],
    ['only a name with a trailing space', (d: string) => writeFileSync(join(d, 'note '), 'x')],
    ['only a name with a trailing dot', (d: string) => writeFileSync(join(d, 'note.'), 'x')],
    ['only a Windows-reserved name', (d: string) => writeFileSync(join(d, 'CON'), 'x')],
  ])('with %s: nothing changes and kata init exits 3 (conflict)', async (_label, prepare) => {
    const dir = join(tempDir('init-at02'), 'app');
    mkdirSync(dir);
    prepare(dir);
    const before = treeDigest(dir, { includeOperationLog: true });
    const { code, out, stdout } = await init(dir);
    expect(code).toBe(3);
    expect(out).toMatchObject({ status: 'conflict', exitCode: 3, dryRun: false, diagnostics: [{ ruleId: 'kata/target-not-empty', severity: 'error' }] });
    expect(out.planDigest).toMatch(/^[0-9a-f]{64}$/);
    expect(out.conflicts!.length).toBeGreaterThan(0);
    for (const c of out.conflicts!) expect(c.expectedSha256).toBeNull();
    expect(out.data?.target.state).toBe('not-empty');
    expect(treeDigest(dir, { includeOperationLog: true })).toBe(before);
    expect(stdout).not.toContain(dir);
  });

  it('reports the existing entries with the hash of regular files, and never overwrites one', async () => {
    const dir = tempDir('init-at02-hash');
    writeFileSync(join(dir, 'package.json'), 'mine\n');
    mkdirSync(join(dir, 'apps'));
    const { out } = await init(dir);
    expect(out.conflicts).toEqual([
      { path: 'apps', expectedSha256: null, actualSha256: null },
      { path: 'package.json', expectedSha256: null, actualSha256: sha('mine\n') },
    ]);
    expect(readFileSync(join(dir, 'package.json'), 'utf8')).toBe('mine\n');
  });

  it('does not echo names that are not project paths: "?" stands in when none is listable, listable ones are shown', async () => {
    const only = tempDir('init-at02-unlisted');
    writeFileSync(join(only, 'a:b'), 'x');
    writeFileSync(join(only, 'CON'), 'x');
    const r1 = await init(only);
    expect(r1.code).toBe(3);
    expect(r1.out.conflicts).toEqual([{ path: '?', expectedSha256: null, actualSha256: null }]);
    expect(r1.out.diagnostics[0]!.message).toContain('2 entries have names kata does not show');
    expect(r1.stdout).not.toContain('a:b');

    const mixed = tempDir('init-at02-mixed');
    writeFileSync(join(mixed, 'a:b'), 'x');
    writeFileSync(join(mixed, '写真.png'), 'p');
    const r2 = await init(mixed);
    expect(r2.code).toBe(3);
    expect(r2.out.conflicts).toEqual([{ path: '写真.png', expectedSha256: null, actualSha256: sha('p') }]);
    expect(r2.out.diagnostics[0]!.message).toContain('1 entry has a name kata does not show');
    expect(readdirSync(mixed).sort()).toEqual(['a:b', '写真.png'].sort());
  });

  it('also as a dry-run (exit 3, nothing written)', async () => {
    const dir = tempDir('init-at02-dry');
    writeFileSync(join(dir, 'x'), 'x');
    const before = treeDigest(dir, { includeOperationLog: true });
    const { code, out } = await init(dir, ['--dry-run']);
    expect(code).toBe(3);
    expect(out).toMatchObject({ status: 'conflict', dryRun: true });
    expect(treeDigest(dir, { includeOperationLog: true })).toBe(before);
  });
});

describe('AT03: kata init --dry-run --json', () => {
  it('prints the placement plan and changes nothing (empty and missing targets)', async () => {
    const base = tempDir('init-at03');
    const dir = join(base, 'app');
    mkdirSync(dir);
    const before = treeDigest(base, { includeOperationLog: true });
    const { code, stderr, out } = await init(dir, ['--dry-run']);
    expect(code).toBe(0);
    expect(stderr).toBe('');
    expect(out).toMatchObject({ status: 'planned', exitCode: 0, dryRun: true, diagnostics: [] });
    expect(out.changes!.map((c) => c.path)).toEqual([...core.template.files.map((f) => f.path), CORE_RECORD_PATH, LOCK_PATH].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)));
    expect(out.data?.git.result === 'planned' || out.data?.git.result === 'not-run').toBe(true);
    const missing = await init(base, ['not-yet', '--dry-run']);
    expect(missing.out).toMatchObject({ status: 'planned', data: { target: { state: 'missing' } } });
    expect(treeDigest(base, { includeOperationLog: true })).toBe(before);
    expect(readdirSync(dir)).toEqual([]);
    expect(existsSync(join(base, 'not-yet'))).toBe(false);
  });

  it('the dry-run plan is the plan that is applied: same planDigest and changes; the same input always gives the same plan', async () => {
    const base = tempDir('init-at03-same');
    const dry1 = await init(base, ['app', '--dry-run', '--no-git']);
    const dry2 = await init(base, ['app', '--dry-run', '--no-git']);
    expect(dry2.out.planDigest).toBe(dry1.out.planDigest);
    const applied = await init(base, ['app', '--no-git']);
    expect(applied.out.planDigest).toBe(dry1.out.planDigest);
    expect(applied.out.changes).toEqual(dry1.out.changes);
    const other = await init(base, ['other', '--dry-run', '--no-git']);
    expect(other.out.planDigest).not.toBe(dry1.out.planDigest);
  });
});

describe('edge: project names with Japanese characters, spaces and symbols', () => {
  it.each([
    ['My App! (2)', 'my-app-2', 'option'],
    ['  ＡＢＣ　アプリ  ', 'abc', 'option'],
    ['日本語のアプリ', 'kata-app', 'default'],
    ['--$(rm -rf ~)--', 'rm-rf', 'option'],
    ['a'.repeat(100), 'a'.repeat(63), 'option'],
    ['ok-name', 'ok-name', 'option'],
  ])('--name %j becomes %j', async (raw, expected, source) => {
    const base = tempDir('init-name');
    const { code, out, stdout } = await init(base, ['app', `--name=${raw}`, '--no-git']);
    expect(code).toBe(0);
    expect(out.data?.project).toEqual({ name: expected, nameSource: source });
    expect(normalizeProjectName(raw) || 'kata-app').toBe(expected);
    if (raw !== expected) expect(out.diagnostics).toEqual([expect.objectContaining({ ruleId: 'kata/project-name-normalized', severity: 'info' })]);
    // The value goes into JSON string members only.
    expect(JSON.parse(readFileSync(join(base, 'app', 'package.json'), 'utf8'))).toMatchObject({ name: expected });
    expect(readFileSync(join(base, 'app', 'wrangler.jsonc'), 'utf8')).toContain(`"name": "${expected}"`);
    const lock = JSON.parse(readFileSync(join(base, 'app', 'package-lock.json'), 'utf8')) as { name: string; packages: Record<string, { name?: string }> };
    expect([lock.name, lock.packages['']?.name]).toEqual([expected, expected]);
    if (raw !== expected) expect(stdout).not.toContain(raw);
  });

  it('a directory named with Japanese characters, spaces and symbols is used as is; the name is derived from it', async () => {
    const base = tempDir('init-dirname');
    for (const [name, expected] of [
      ['テスト プロジェクト', 'kata-app'],
      ['Shop & Café 2026', 'shop-caf-2026'],
      ["it's (mine)", 'it-s-mine'],
    ] as const) {
      const { code, out } = await init(base, [name, '--no-git']);
      expect(code).toBe(0);
      expect(out.data?.project.name).toBe(expected);
      expect(existsSync(join(base, name, 'package.json'))).toBe(true);
    }
  });

  it('a --name with a control character or over 214 characters is refused (exit 2)', async () => {
    const base = tempDir('init-badname');
    for (const raw of ['a\nb', 'x\u0000', 'n'.repeat(215)]) {
      const { code, out } = await init(base, ['app', '--name', raw]);
      expect(code).toBe(2);
      expect(out.diagnostics[0]?.ruleId).toBe('kata/invalid-project-name');
    }
    expect(readdirSync(base)).toEqual([]);
  });
});

describe('failure: a failure while placing leaves nothing behind', () => {
  it.each(['missing', 'empty'] as const)('a failure after staging (%s target): target unchanged, staging removed, exit 1', async (state) => {
    const base = tempDir('init-fail-stage');
    if (state === 'empty') mkdirSync(join(base, 'app'));
    const before = treeDigest(base, { includeOperationLog: true });
    setInitTestHooks({
      place: {
        afterStage: () => {
          throw Object.assign(new Error('injected'), { code: 'EIO' });
        },
      },
    });
    const { code, out } = await init(base, ['app', '--no-git']);
    expect(code).toBe(1);
    expect(out).toMatchObject({ status: 'internal-error', diagnostics: [{ ruleId: 'kata/write-failed' }] });
    expect(out.diagnostics[0]?.message).toContain('nothing was left behind');
    if (state === 'missing') expect(treeDigest(base, { includeOperationLog: true })).toBe(before);
    // An empty target held the staging directory, so only its mtime changed; it is empty again.
    else expect(readdirSync(join(base, 'app'))).toEqual([]);
    expect(readdirSync(base)).toEqual(state === 'missing' ? [] : ['app']);
  });

  it.each([0, 1, 5, 20])('a failure before moving top-level entry #%i into an empty target: every moved entry is taken back', async (failAt) => {
    const base = tempDir('init-fail-move');
    const dir = join(base, 'app');
    mkdirSync(dir);
    setInitTestHooks({
      place: {
        beforeMove: (i) => {
          if (i === failAt) throw Object.assign(new Error('injected'), { code: 'EIO' });
        },
      },
    });
    const { code } = await init(dir, ['--no-git']);
    expect(code).toBe(1);
    expect(readdirSync(dir)).toEqual([]);
  });

  it('a file created in the target while staging is kept and is a conflict (exit 3), nothing of the template stays', async () => {
    const dir = tempDir('init-race');
    setInitTestHooks({ place: { afterStage: () => writeFileSync(join(dir, 'package.json'), 'theirs\n') } });
    const { code, out } = await init(dir, ['--no-git']);
    expect(code).toBe(3);
    expect(out.status).toBe('conflict');
    expect(readdirSync(dir)).toEqual(['package.json']);
    expect(readFileSync(join(dir, 'package.json'), 'utf8')).toBe('theirs\n');
  });

  it('a directory created at a missing target while staging is kept and is a conflict', async () => {
    const base = tempDir('init-race-missing');
    setInitTestHooks({
      place: {
        afterStage: () => {
          mkdirSync(join(base, 'app'));
          writeFileSync(join(base, 'app', 'theirs.txt'), 'theirs\n');
        },
      },
    });
    const { code } = await init(base, ['app', '--no-git']);
    expect(code).toBe(3);
    expect(readdirSync(base)).toEqual(['app']);
    expect(readdirSync(join(base, 'app'))).toEqual(['theirs.txt']);
  });

  it.skipIf(process.platform === 'win32' || process.getuid?.() === 0)('a parent that cannot be written: exit 1, nothing created', async () => {
    const base = tempDir('init-readonly');
    chmodSync(base, 0o555);
    try {
      const { code, out } = await init(base, ['app', '--no-git']);
      expect(code).toBe(1);
      expect(out.diagnostics[0]).toMatchObject({ ruleId: 'kata/write-failed' });
      expect(readdirSync(base)).toEqual([]);
    } finally {
      chmodSync(base, 0o755);
    }
  });

  it('a modified core template shipped with kata: exit 1 (kata/core-template-integrity), nothing written', async () => {
    const base = tempDir('init-tampered');
    const copy = join(tempDir('init-tampered-template'), 'core-template.json');
    cpSync(BUNDLED_CORE_TEMPLATE.file, copy);
    writeFileSync(copy, readFileSync(copy, 'utf8').replace('node_modules/', 'node_modulez/'));
    setInitTestHooks({ template: { file: copy, sha256: BUNDLED_CORE_TEMPLATE.sha256 } });
    const { code, out } = await init(base, ['app']);
    expect(code).toBe(1);
    expect(out.diagnostics[0]).toMatchObject({ ruleId: 'kata/core-template-integrity' });
    // Consistently re-pinned but with a file whose content does not match its own SHA-256.
    setInitTestHooks({ template: { file: copy, sha256: sha(readFileSync(copy)) } });
    expect((await init(base, ['app'])).out.diagnostics[0]?.message).toContain('does not have its SHA-256');
    expect(readdirSync(base)).toEqual([]);
  });
});

describe('security: unsafe targets are refused before anything is written', () => {
  it.each([['../escape'], ['a/../../escape'], ['..'], ['a\\..\\b'], ['bad\u0001name']])('directory %j: exit 2 (kata/unsafe-target)', async (arg) => {
    const base = tempDir('init-traversal');
    const work = join(base, 'work');
    mkdirSync(work);
    const { code, out, stdout } = await init(work, [arg]);
    expect(code).toBe(2);
    expect(out.diagnostics[0]?.ruleId).toBe('kata/unsafe-target');
    expect(readdirSync(base)).toEqual(['work']);
    expect(readdirSync(work)).toEqual([]);
    if (arg !== '..') expect(stdout).not.toContain(arg);
  });

  it('a symlink to an empty directory is not followed (exit 2) and its target stays empty', async () => {
    const base = tempDir('init-symlink');
    mkdirSync(join(base, 'real'));
    symlinkSync(join(base, 'real'), join(base, 'link'));
    const { code, out } = await init(base, ['link']);
    expect(code).toBe(2);
    expect(out.diagnostics[0]?.ruleId).toBe('kata/unsafe-target');
    expect(readdirSync(join(base, 'real'))).toEqual([]);
  });

  it('a regular file as the target, a missing parent, and a target inside an existing kata project are refused (exit 2)', async () => {
    const base = tempDir('init-refuse');
    writeFileSync(join(base, 'file'), 'x');
    expect((await init(base, ['file'])).out.diagnostics[0]?.ruleId).toBe('kata/target-not-a-directory');
    expect((await init(base, ['no/such/parent'])).out.diagnostics[0]?.ruleId).toBe('kata/target-parent-missing');
    const project = makeProject(join(base, 'project'));
    mkdirSync(join(project, 'sub'));
    const before = treeDigest(project);
    const nested = await init(join(project, 'sub'));
    expect(nested.code).toBe(2);
    expect(nested.out.diagnostics[0]?.ruleId).toBe('kata/inside-project');
    expect(readdirSync(join(project, 'sub'))).toEqual([]);
    // The refused run is logged in the enclosing project (E37-06); nothing else changed.
    expect(treeDigest(project)).toBe(before);
  });

  it('the output never carries the working directory or the directories above the target (only the normalized project name)', async () => {
    const base = tempDir('init-privacy');
    mkdirSync(join(base, 'private-person-name'));
    const r = await init(base, ['private-person-name/app', '--dry-run']);
    expect(r.out.data?.project.name).toBe('app');
    expect(r.stdout).not.toContain(base);
    expect(r.stdout).not.toContain('private-person-name');
  });
});
