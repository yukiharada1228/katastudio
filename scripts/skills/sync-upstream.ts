// Copies every upstream engineering-video-skills Skill, unmodified, from a pinned commit into
// packages/skills/upstream/, with the upstream LICENSE, the NOTICE.md required by docs/legal/skills-redistribution.md §4,
// and packages/skills/manifest.json (skill IDs, per-file sha256, upstream commit, license, provenance). (E12-01)
//
//   node scripts/skills/sync-upstream.ts                 # sync the commit pinned in scripts/skills/upstream.json
//   node scripts/skills/sync-upstream.ts --check         # verify the committed output matches the pinned commit
//
// The source is always https://github.com/<repository in upstream.json>; no other URL is accepted from the command line.
// Output is deterministic (sorted, no timestamps). On any failure the previous output is left untouched.
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

export interface UpstreamPin { repository: string; commit: string; skillsTree?: string; licenseBlob?: string }
export interface ManifestFile { path: string; sha256: string; bytes: number }
export interface ManifestSkill { skillId: string; path: string; draft: boolean; files: ManifestFile[] }
export interface Manifest {
  schemaVersion: 1;
  upstream: { repository: string; url: string; commit: string; license: string; licenseFile: ManifestFile; notice: ManifestFile; provenance: string };
  counts: { skills: number; files: number; bytes: number };
  skills: ManifestSkill[];
}
export interface SyncResult { manifest: Manifest; diff: { added: string[]; removed: string[]; changed: string[] } }

const SHA_RE = /^[0-9a-f]{40}$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const sha256 = (b: Buffer | string) => createHash('sha256').update(b).digest('hex');

export function noticeText(repository: string, commit: string): string {
  return `# engineering-video-skills について

このディレクトリの上流Skillは ${repository}
（commit ${commit}）を無改変で同梱したものです。
ライセンスは同梱の LICENSE（MIT。参照した動画・字幕・スライド等の第三者資料は対象外）に従います。

references/ の各ファイルは、公開されている講演動画を作者が要約し、独自の補足を加えたもので、
動画・字幕・スライドは含みません。各ファイルに出典（動画のURL・時刻、チャンネル名、登壇者名）を記載しています。
動画・字幕・スライド等の権利は、各権利者に帰属します。
要約は登壇者・主催者とは無関係に作成したもので、登壇者・主催者が関与・推奨したものではありません。
要約の誤りは作者の責任です。

権利者の方から掲載の取りやめ等のご連絡をいただいた場合は、該当する要約を速やかに削除します。
連絡先: https://github.com/${repository}/issues
`;
}

const git = (cwd: string, args: string[], input?: Buffer) =>
  execFileSync('git', args, { cwd, input, maxBuffer: 256 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });

interface Entry { mode: string; type: string; blob: string; path: string }

/** Validates one upstream path; throws on anything that could escape the output directory or is not a plain file. */
export function checkEntry(e: Entry): void {
  if (e.type !== 'blob') throw new Error(`${e.path}: not a file (${e.type})`);
  if (e.mode === '120000') throw new Error(`${e.path}: symlinks are not allowed`);
  if (e.mode !== '100644') throw new Error(`${e.path}: unexpected file mode ${e.mode} (executables and links are not allowed)`);
  if (/\.(mp4|webm|mov|mkv|json3|vtt|srt)$/i.test(e.path)) throw new Error(`${e.path}: video and caption files are not distributed`);
  const parts = e.path.split('/');
  if (e.path.startsWith('/') || e.path.includes('\\') || parts.some((p) => p === '' || p === '.' || p === '..') || [...e.path].some((c) => c.charCodeAt(0) < 0x20))
    throw new Error(`${JSON.stringify(e.path)}: unsafe path`);
}

/** Fetches the pinned commit and returns the distributable files (LICENSE and skills/**) with their content. */
export function fetchUpstream(source: string, commit: string, allowLocal = false): Map<string, Buffer> {
  if (!SHA_RE.test(commit)) throw new Error(`commit must be a full 40-character SHA: ${commit}`);
  if (source.startsWith('-')) throw new Error(`invalid source: ${source}`);
  // only https is allowed for real runs; tests pass a local repository with allowLocal
  const protocols = allowLocal ? ['-c', 'protocol.allow=never', '-c', 'protocol.file.allow=always'] : ['-c', 'protocol.allow=never', '-c', 'protocol.https.allow=always'];
  const work = mkdtempSync(join(tmpdir(), 'kata-skills-'));
  try {
    git(work, ['init', '-q']);
    git(work, [...protocols, 'fetch', '-q', '--depth', '1', '--no-tags', '--end-of-options', source, commit]);
    const fetched = git(work, ['rev-parse', 'FETCH_HEAD^{commit}']).toString().trim();
    if (fetched !== commit) throw new Error(`fetched ${fetched}, expected ${commit}`);
    const out = new Map<string, Buffer>();
    const listing = git(work, ['ls-tree', '-r', '-z', '--full-tree', commit]).toString();
    for (const rec of listing.split('\0').filter(Boolean)) {
      const m = /^(\d{6}) (\w+) ([0-9a-f]{40})\t(.+)$/s.exec(rec);
      if (!m) throw new Error(`unexpected ls-tree record: ${rec}`);
      const e: Entry = { mode: m[1]!, type: m[2]!, blob: m[3]!, path: m[4]! };
      if (e.path !== 'LICENSE' && !e.path.startsWith('skills/')) continue;
      checkEntry(e);
      out.set(e.path, git(work, ['cat-file', 'blob', e.blob]));
    }
    if (!out.has('LICENSE')) throw new Error('upstream LICENSE is missing');
    return out;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** Structural checks on the distributable files (the parts of the upstream validator that apply to them). */
export function buildManifest(repository: string, commit: string, files: Map<string, Buffer>): Manifest {
  const bySkill = new Map<string, string[]>();
  for (const path of files.keys()) {
    if (path === 'LICENSE') continue;
    const parts = path.split('/');
    if (parts.length < 3) throw new Error(`${path}: files directly under skills/ are not expected`);
    const id = parts[1]!;
    if (!/^[a-z0-9][a-z0-9-]*$/.test(id)) throw new Error(`${path}: unexpected skill directory name`);
    bySkill.set(id, [...(bySkill.get(id) ?? []), path]);
  }
  const skills: ManifestSkill[] = [];
  for (const id of [...bySkill.keys()].sort()) {
    const skillMd = files.get(`skills/${id}/SKILL.md`);
    if (!skillMd) throw new Error(`skills/${id}: SKILL.md is missing`);
    const text = skillMd.toString('utf8');
    const front = text.startsWith('---\n') ? text.split('---', 3)[1] ?? '' : '';
    if (!new RegExp(`^name: ${id}$`, 'm').test(front)) throw new Error(`skills/${id}/SKILL.md: front matter name must be ${id}`);
    if (!/^description: .+/m.test(front)) throw new Error(`skills/${id}/SKILL.md: description is missing`);
    for (const m of text.matchAll(/\]\(([^)]+)\)/g)) {
      const target = (m[1] ?? '').split('#')[0] ?? '';
      if (!target || target.includes('://')) continue;
      const resolved = join(`skills/${id}`, target).split('\\').join('/');
      if (!files.has(resolved)) throw new Error(`skills/${id}/SKILL.md: link target ${target} is not in the distribution`);
    }
    const paths = (bySkill.get(id) ?? []).sort();
    if (!paths.some((p) => p.startsWith(`skills/${id}/references/`) && p.endsWith('.md'))) throw new Error(`skills/${id}: references/*.md is missing`);
    skills.push({
      skillId: id,
      path: `upstream/skills/${id}`,
      draft: text.includes('DRAFT'),
      files: paths.map((p) => ({ path: `upstream/${p}`, sha256: sha256(files.get(p)!), bytes: files.get(p)!.length })),
    });
  }
  if (skills.length === 0) throw new Error('no skills found');
  const license = files.get('LICENSE')!;
  const notice = Buffer.from(noticeText(repository, commit));
  const all = skills.flatMap((s) => s.files);
  return {
    schemaVersion: 1,
    upstream: {
      repository,
      url: `https://github.com/${repository}`,
      commit,
      license: 'MIT (the upstream LICENSE excludes referenced third-party materials such as videos, captions and slides)',
      licenseFile: { path: 'upstream/LICENSE', sha256: sha256(license), bytes: license.length },
      notice: { path: 'upstream/NOTICE.md', sha256: sha256(notice), bytes: notice.length },
      provenance: 'Unmodified copy of LICENSE and skills/** at the pinned commit. Videos, captions, local/raw, sources/ and upstream scripts are not included (docs/legal/skills-redistribution.md).',
    },
    counts: { skills: skills.length, files: all.length, bytes: all.reduce((n, f) => n + f.bytes, 0) },
    skills,
  };
}

export const manifestJson = (m: Manifest) => JSON.stringify(m, null, 2) + '\n';

function readManifest(path: string): Manifest | null {
  return existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as Manifest) : null;
}

export function diffManifests(prev: Manifest | null, next: Manifest): SyncResult['diff'] {
  const p = new Map((prev?.skills ?? []).map((s) => [s.skillId, JSON.stringify(s.files)]));
  const n = new Map(next.skills.map((s) => [s.skillId, JSON.stringify(s.files)]));
  return {
    added: [...n.keys()].filter((k) => !p.has(k)),
    removed: [...p.keys()].filter((k) => !n.has(k)),
    changed: [...n.keys()].filter((k) => p.has(k) && p.get(k) !== n.get(k)),
  };
}

/** Writes packages/skills/{upstream/,manifest.json}. Everything is written to a staging directory first and swapped in. */
export function syncUpstream(opts: { repository: string; commit: string; source?: string; skillsDir: string }): SyncResult {
  if (!REPO_RE.test(opts.repository)) throw new Error(`invalid repository: ${opts.repository}`);
  const files = fetchUpstream(opts.source ?? `https://github.com/${opts.repository}`, opts.commit, opts.source !== undefined);
  const manifest = buildManifest(opts.repository, opts.commit, files);
  const manifestPath = join(opts.skillsDir, 'manifest.json');
  const diff = diffManifests(readManifest(manifestPath), manifest);
  mkdirSync(opts.skillsDir, { recursive: true });
  const tag = randomBytes(6).toString('hex');
  const staging = join(opts.skillsDir, `.upstream.staging-${tag}`);
  const old = join(opts.skillsDir, `.upstream.old-${tag}`);
  const target = join(opts.skillsDir, 'upstream');
  try {
    for (const [path, body] of files) {
      const p = join(staging, path);
      mkdirSync(dirname(p), { recursive: true });
      writeFileSync(p, body);
    }
    writeFileSync(join(staging, 'NOTICE.md'), noticeText(opts.repository, opts.commit));
    writeFileSync(`${manifestPath}.tmp-${tag}`, manifestJson(manifest));
    if (existsSync(target)) renameSync(target, old);
    renameSync(staging, target);
    renameSync(`${manifestPath}.tmp-${tag}`, manifestPath);
  } catch (e) {
    rmSync(staging, { recursive: true, force: true });
    rmSync(`${manifestPath}.tmp-${tag}`, { force: true });
    if (existsSync(old)) {
      // the new upstream/ may already be in place with the old manifest: put the previous tree back
      if (existsSync(target) && readManifest(manifestPath)?.upstream.commit !== opts.commit) rmSync(target, { recursive: true, force: true });
      if (!existsSync(target)) renameSync(old, target);
      else rmSync(old, { recursive: true, force: true });
    }
    throw e;
  }
  rmSync(old, { recursive: true, force: true });
  return { manifest, diff };
}

/** Verifies that the committed files match the manifest and the manifest matches the pin (no network). */
/** git object id of a directory tree, computed offline (same as `git rev-parse <commit>:<dir>` upstream). */
export function treeId(dir: string): string {
  const gitDir = mkdtempSync(join(tmpdir(), 'kata-tree-'));
  try {
    execFileSync('git', ['init', '-q', '--bare', gitDir]);
    const walk = (d: string): string => {
      const lines: string[] = [];
      for (const ent of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, ent.name);
        if (ent.isSymbolicLink()) throw new Error(`${p}: symlink`);
        if (ent.isDirectory()) lines.push(`040000 tree ${walk(p)}\t${ent.name}`);
        else lines.push(`100644 blob ${execFileSync('git', ['--git-dir', gitDir, 'hash-object', '-w', '--', p], { encoding: 'utf8' }).trim()}\t${ent.name}`);
      }
      return execFileSync('git', ['--git-dir', gitDir, 'mktree'], { input: lines.join('\n') + '\n', encoding: 'utf8' }).trim();
    };
    return walk(dir);
  } finally {
    rmSync(gitDir, { recursive: true, force: true });
  }
}

/** Verifies the committed copy against the pin (git object IDs of skills/ and LICENSE) and the manifest. No network. */
export function checkCommitted(skillsDir: string, pin: UpstreamPin): string[] {
  const errors: string[] = [];
  const m = readManifest(join(skillsDir, 'manifest.json'));
  if (!m) return ['packages/skills/manifest.json is missing'];
  if (m.upstream.repository !== pin.repository || m.upstream.commit !== pin.commit) errors.push(`manifest is for ${m.upstream.repository}@${m.upstream.commit}, pinned ${pin.repository}@${pin.commit}`);
  const up = join(skillsDir, 'upstream');
  if (pin.skillsTree) {
    const got = existsSync(join(up, 'skills')) ? treeId(join(up, 'skills')) : 'missing';
    if (got !== pin.skillsTree) errors.push(`upstream/skills does not match the pinned upstream tree (${got} != ${pin.skillsTree}): files were added, removed or edited`);
  }
  if (pin.licenseBlob) {
    const got = existsSync(join(up, 'LICENSE')) ? execFileSync('git', ['hash-object', '--', join(up, 'LICENSE')], { encoding: 'utf8' }).trim() : 'missing';
    if (got !== pin.licenseBlob) errors.push('upstream/LICENSE differs from the pinned upstream LICENSE');
  }
  for (const f of [m.upstream.licenseFile, m.upstream.notice, ...m.skills.flatMap((s) => s.files)]) {
    const p = join(skillsDir, f.path);
    if (!existsSync(p)) errors.push(`${f.path}: missing`);
    else if (sha256(readFileSync(p)) !== f.sha256) errors.push(`${f.path}: sha256 differs from the manifest`);
  }
  if (sha256(noticeText(pin.repository, pin.commit)) !== m.upstream.notice.sha256) errors.push('NOTICE.md differs from the notice template');
  const listed = new Set([m.upstream.licenseFile.path, m.upstream.notice.path, ...m.skills.flatMap((s) => s.files.map((f) => f.path))]);
  const walk = (d: string, rel: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name), `${rel}/${e.name}`) : [`${rel}/${e.name}`]));
  if (existsSync(up)) for (const p of walk(up, 'upstream')) if (!listed.has(p)) errors.push(`${p}: not in the manifest (upstream files must not be added or edited by hand)`);
  return errors;
}

if (import.meta.main) {
  const root = process.cwd();
  const pin = JSON.parse(readFileSync(join(root, 'scripts/skills/upstream.json'), 'utf8')) as UpstreamPin;
  const skillsDir = join(root, 'packages/skills');
  const args = process.argv.slice(2);
  if (args.length && !(args.length === 1 && args[0] === '--check')) {
    console.error('usage: node scripts/skills/sync-upstream.ts [--check]   (the commit is pinned in scripts/skills/upstream.json)');
    process.exit(2);
  }
  if (args[0] === '--check') {
    const errors = checkCommitted(skillsDir, pin);
    if (errors.length) {
      for (const e of errors) console.error(`skills check: ${e}`);
      process.exit(1);
    }
    console.log(`skills check passed (${pin.repository}@${pin.commit})`);
  } else {
    const { manifest, diff } = syncUpstream({ repository: pin.repository, commit: pin.commit, skillsDir });
    console.log(JSON.stringify({ commit: manifest.upstream.commit, counts: manifest.counts, drafts: manifest.skills.filter((s) => s.draft).length, diff }, null, 2));
  }
}
