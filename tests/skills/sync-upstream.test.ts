import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildManifest, checkEntry, manifestJson, noticeText, syncUpstream } from '../../scripts/skills/sync-upstream.ts';
import { tmpRepo } from '../helpers/tmp-repo.ts';

const REPO = 'example/skills';
const skill = (id: string, extra = '') => `---\nname: ${id}\ndescription: test skill ${id}\n---\n\nDRAFT: test. [出典](references/a.md)${extra}\n`;

/** A local git repository standing in for the upstream; returns its path and commit. */
function upstream(files: Record<string, string>): { dir: string; commit: string } {
  const dir = tmpRepo(files);
  const g = (...a: string[]) => execFileSync('git', a, { cwd: dir, encoding: 'utf8' }).trim();
  g('init', '-q'); g('add', '-A');
  g('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'x');
  return { dir, commit: g('rev-parse', 'HEAD') };
}
const base = {
  LICENSE: 'MIT\n', 'README.md': 'not distributed', 'sources/notes/x.md': 'not distributed', 'scripts/validate.py': 'not distributed',
  'skills/alpha/SKILL.md': skill('alpha'), 'skills/alpha/references/a.md': 'ref a',
  'skills/beta/SKILL.md': skill('beta'), 'skills/beta/references/a.md': 'ref b',
};

describe('skills upstream sync (E12-01)', () => {
  it('copies all skills and LICENSE unmodified, adds NOTICE.md, and records sha256 per file (AT01, AT03, AT04)', () => {
    const up = upstream(base);
    const out = tmpRepo({});
    const { manifest, diff } = syncUpstream({ repository: REPO, commit: up.commit, source: up.dir, skillsDir: out });
    expect(manifest.skills.map((s) => s.skillId)).toEqual(['alpha', 'beta']);
    expect(diff.added).toEqual(['alpha', 'beta']);
    for (const f of manifest.skills.flatMap((s) => s.files)) {
      expect(readFileSync(join(out, f.path), 'utf8')).toBe(readFileSync(join(up.dir, f.path.replace(/^upstream\//, '')), 'utf8'));
    }
    expect(readFileSync(join(out, 'upstream/LICENSE'), 'utf8')).toBe('MIT\n');
    expect(readFileSync(join(out, 'upstream/NOTICE.md'), 'utf8')).toBe(noticeText(REPO, up.commit));
    expect(existsSync(join(out, 'upstream/sources'))).toBe(false);
    expect(existsSync(join(out, 'upstream/README.md'))).toBe(false);
  });

  it('is byte-for-byte deterministic for the same commit (AT02)', () => {
    const up = upstream(base);
    const a = tmpRepo({}), b = tmpRepo({});
    syncUpstream({ repository: REPO, commit: up.commit, source: up.dir, skillsDir: a });
    syncUpstream({ repository: REPO, commit: up.commit, source: up.dir, skillsDir: b });
    syncUpstream({ repository: REPO, commit: up.commit, source: up.dir, skillsDir: b }); // re-sync over existing output
    expect(readFileSync(join(a, 'manifest.json'))).toEqual(readFileSync(join(b, 'manifest.json')));
    const list = (d: string) => execFileSync('find', ['.', '-type', 'f'], { cwd: d, encoding: 'utf8' }).split('\n').sort();
    expect(list(a)).toEqual(list(b));
    expect(readdirSync(b).sort()).toEqual(['manifest.json', 'upstream']); // no staging leftovers
  });

  it('reports added, removed and changed skills when switching commits (edge)', () => {
    const up1 = upstream(base);
    const out = tmpRepo({});
    syncUpstream({ repository: REPO, commit: up1.commit, source: up1.dir, skillsDir: out });
    const files2: Record<string, string> = { ...base, 'skills/gamma/SKILL.md': skill('gamma'), 'skills/gamma/references/a.md': 'g', 'skills/alpha/references/a.md': 'ref a v2' };
    delete files2['skills/beta/SKILL.md']; delete files2['skills/beta/references/a.md'];
    const up2 = upstream(files2);
    const { diff } = syncUpstream({ repository: REPO, commit: up2.commit, source: up2.dir, skillsDir: out });
    expect(diff).toEqual({ added: ['gamma'], removed: ['beta'], changed: ['alpha'] });
    expect(existsSync(join(out, 'upstream/skills/beta'))).toBe(false);
  });

  it('leaves the previous output untouched when the commit does not exist (failure)', () => {
    const up = upstream(base);
    const out = tmpRepo({});
    syncUpstream({ repository: REPO, commit: up.commit, source: up.dir, skillsDir: out });
    const before = readFileSync(join(out, 'manifest.json'));
    expect(() => syncUpstream({ repository: REPO, commit: 'f'.repeat(40), source: up.dir, skillsDir: out })).toThrow();
    expect(readFileSync(join(out, 'manifest.json'))).toEqual(before);
    expect(readdirSync(out).sort()).toEqual(['manifest.json', 'upstream']);
  });

  it('rejects short SHAs and repository names that are not owner/name (security)', () => {
    const out = tmpRepo({});
    expect(() => syncUpstream({ repository: REPO, commit: 'abc123', skillsDir: out })).toThrow(/40-character/);
    expect(() => syncUpstream({ repository: 'https://evil.example/x', commit: 'a'.repeat(40), skillsDir: out })).toThrow(/invalid repository/);
  });

  it('rejects symlinks, executables and unsafe paths', () => {
    const e = { type: 'blob', blob: 'a'.repeat(40) };
    expect(() => checkEntry({ ...e, mode: '120000', path: 'skills/x/link' })).toThrow(/symlinks/);
    expect(() => checkEntry({ ...e, mode: '100755', path: 'skills/x/run.sh' })).toThrow(/mode/);
    expect(() => checkEntry({ ...e, mode: '100644', path: 'skills/../x' })).toThrow(/unsafe/);
    expect(() => checkEntry({ ...e, mode: '160000', type: 'commit', path: 'skills/sub' })).toThrow(/not a file/);
  });

  it('rejects a skill whose SKILL.md name or link target is wrong', () => {
    const files = (o: Record<string, string>) => new Map(Object.entries({ LICENSE: 'MIT', ...o }).map(([k, v]) => [k, Buffer.from(v)]));
    expect(() => buildManifest(REPO, 'a'.repeat(40), files({ 'skills/x/SKILL.md': skill('y'), 'skills/x/references/a.md': '' }))).toThrow(/name must be x/);
    expect(() => buildManifest(REPO, 'a'.repeat(40), files({ 'skills/x/SKILL.md': skill('x') }))).toThrow(/link target/);
  });

  it('the committed package matches its manifest (npm run check:skills)', () => {
    const m = JSON.parse(readFileSync('packages/skills/manifest.json', 'utf8')) as { counts: { skills: number }; upstream: { commit: string } };
    const pin = JSON.parse(readFileSync('scripts/skills/upstream.json', 'utf8')) as { commit: string };
    expect(m.upstream.commit).toBe(pin.commit);
    expect(m.counts.skills).toBe(118);
    expect(manifestJson(m as never)).toBe(readFileSync('packages/skills/manifest.json', 'utf8')); // stable serialisation
  });
});
