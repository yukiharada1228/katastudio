// Tests for packages/skills/bin/verify.mjs (E12-03), run as a CLI exactly as CI and generated apps run it.
// Negative cases start from tests/skills/fixtures/valid (or a copy of the real packages/skills) in a temporary
// directory and apply one mutation each; fixtures with fake secrets are built at runtime so that the repository's
// own secret scan does not see them.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const BIN = join(ROOT, 'packages/skills/bin/verify.mjs');
const FIXTURE = join(ROOT, 'tests/skills/fixtures/valid');

interface VerifyError { code: string; message: string; skillId?: string; path?: string }
interface Run { status: number | null; stdout: string; stderr: string; json: { ok: boolean; errors: VerifyError[]; summary: Record<string, unknown> | null } | null }
interface ManifestFile { path: string; sha256: string; bytes: number }
interface Manifest { upstream: { commit: string }; counts: { skills: number; files: number; bytes: number }; skills: { skillId: string; path: string; files: ManifestFile[] }[] }

function run(dir: string, ...extra: string[]): Run {
  const r = spawnSync(process.execPath, [BIN, '--dir', dir, ...extra], { encoding: 'utf8' });
  let json = null;
  if (extra.includes('--json')) json = JSON.parse(r.stdout) as Run['json'];
  return { status: r.status, stdout: r.stdout, stderr: r.stderr, json };
}
const codes = (r: Run) => (r.json?.errors ?? []).map((e) => e.code);
function copy(src: string): string {
  const d = mkdtempSync(join(tmpdir(), 'kata-skills-verify-'));
  cpSync(src, d, { recursive: true, filter: (p) => !p.includes('node_modules') });
  return d;
}
const readManifest = (d: string) => JSON.parse(readFileSync(join(d, 'manifest.json'), 'utf8')) as Manifest;
const writeManifest = (d: string, m: Manifest) => writeFileSync(join(d, 'manifest.json'), JSON.stringify(m, null, 2) + '\n');
/** Adds a file to the distribution and lists it in the manifest with a correct hash (so only the content check can fail). */
function addListed(d: string, skillId: string, rel: string, body: string): void {
  const path = `upstream/skills/${skillId}/${rel}`;
  writeFileSync(join(d, path), body);
  const m = readManifest(d);
  const s = m.skills.find((x) => x.skillId === skillId)!;
  const b = Buffer.from(body);
  s.files.push({ path, sha256: createHash('sha256').update(b).digest('hex'), bytes: b.length });
  m.counts.files += 1;
  m.counts.bytes += b.length;
  writeManifest(d, m);
}
/** Replaces a listed file and updates its manifest entry (simulates a consistent but bad upstream). */
function replaceListed(d: string, path: string, body: string): void {
  writeFileSync(join(d, path), body);
  const m = readManifest(d);
  const b = Buffer.from(body);
  for (const s of m.skills) for (const f of s.files) if (f.path === path) {
    m.counts.bytes += b.length - f.bytes;
    f.sha256 = createHash('sha256').update(b).digest('hex');
    f.bytes = b.length;
  }
  writeManifest(d, m);
}

describe('skills verify: acceptance tests (E12-03)', () => {
  it('AT01: fails and reports the Skill ID when one Skill is deleted (real distribution and fixture)', () => {
    const real = copy(join(ROOT, 'packages/skills'));
    const victim = readManifest(real).skills[5]!.skillId;
    rmSync(join(real, 'upstream/skills', victim), { recursive: true });
    const r = run(real, '--json');
    expect(r.status).toBe(1);
    expect(r.json!.errors).toEqual([expect.objectContaining({ code: 'SKILL_MISSING', skillId: victim })]);
    const text = run(real);
    expect(text.stderr).toContain(`Skill ${victim} is in the manifest`);

    const fx = copy(FIXTURE);
    rmSync(join(fx, 'upstream/skills/beta-minimal'), { recursive: true });
    expect(run(fx, '--json').json!.errors).toEqual([expect.objectContaining({ code: 'SKILL_MISSING', skillId: 'beta-minimal' })]);
  });

  it('AT02: fails and reports the file when an upstream file is changed by one byte', () => {
    const real = copy(join(ROOT, 'packages/skills'));
    const target = readManifest(real).skills[0]!.files.at(-1)!.path;
    const buf = readFileSync(join(real, target));
    buf[buf.length - 1] = buf[buf.length - 1]! ^ 0x01; // same size, one byte different
    writeFileSync(join(real, target), buf);
    const r = run(real, '--json');
    expect(r.status).toBe(1);
    expect(r.json!.errors).toEqual([expect.objectContaining({ code: 'FILE_MODIFIED', path: target })]);

    const fx = copy(FIXTURE);
    appendFileSync(join(fx, 'upstream/skills/alpha-check/SKILL.md'), 'x');
    expect(run(fx, '--json').json!.errors).toEqual([expect.objectContaining({ code: 'FILE_MODIFIED', path: 'upstream/skills/alpha-check/SKILL.md' })]);
  });

  it('AT03: succeeds on the committed distribution and states that the count matches the upstream manifest', () => {
    const m = readManifest(join(ROOT, 'packages/skills'));
    const r = run(join(ROOT, 'packages/skills'));
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(`${m.counts.skills} Skills on disk = ${m.counts.skills} in the upstream manifest`);
    expect(r.stdout).toContain(m.upstream.commit);
    const j = run(join(ROOT, 'packages/skills'), '--json', '--expect-commit', m.upstream.commit).json!;
    expect(j).toMatchObject({ ok: true, errors: [], summary: { skillsOnDisk: m.counts.skills, skillsInManifest: m.counts.skills } });
  });

  it('runs from the package directory with no arguments (how `npm test --workspace packages/skills` runs it)', () => {
    const r = spawnSync(process.execPath, ['bin/verify.mjs'], { cwd: join(ROOT, 'packages/skills'), encoding: 'utf8' });
    expect(r.status).toBe(0);
  });
});

describe('skills verify: edge cases', () => {
  it('accepts a Skill with no attached files, a folded description and a Japanese reference file name', () => {
    const r = run(FIXTURE, '--json');
    expect(r.json).toMatchObject({ ok: true, summary: { skillsOnDisk: 2, files: 3 } });
  });
});

describe('skills verify: failure cases', () => {
  it('fails when manifest.json is missing', () => {
    const fx = copy(FIXTURE);
    rmSync(join(fx, 'manifest.json'));
    const r = run(fx, '--json');
    expect(r.status).toBe(1);
    expect(codes(r)).toEqual(['MANIFEST_MISSING']);
  });

  it('fails when manifest.json is broken or has the wrong shape', () => {
    const fx = copy(FIXTURE);
    writeFileSync(join(fx, 'manifest.json'), '{"schemaVersion": 1, "skills": [');
    expect(codes(run(fx, '--json'))).toEqual(['MANIFEST_INVALID']);
    writeFileSync(join(fx, 'manifest.json'), JSON.stringify({ schemaVersion: 2, skills: {} }));
    const r = run(fx, '--json');
    expect(r.status).toBe(1);
    expect(new Set(codes(r))).toEqual(new Set(['MANIFEST_INVALID']));
  });

  it('fails when the upstream LICENSE is deleted', () => {
    const fx = copy(FIXTURE);
    rmSync(join(fx, 'upstream/LICENSE'));
    expect(run(fx, '--json').json!.errors).toEqual([expect.objectContaining({ code: 'LICENSE_MISSING', path: 'upstream/LICENSE' })]);
  });

  it('fails on a duplicate Skill ID in the manifest', () => {
    const fx = copy(FIXTURE);
    const m = readManifest(fx);
    m.skills.push(structuredClone(m.skills[1]!));
    m.counts.skills += 1;
    writeManifest(fx, m);
    expect(codes(run(fx, '--json'))).toContain('DUPLICATE_ID');
  });

  it('fails on an unlisted Skill directory or file', () => {
    const fx = copy(FIXTURE);
    cpSync(join(fx, 'upstream/skills/beta-minimal'), join(fx, 'upstream/skills/gamma-extra'), { recursive: true });
    writeFileSync(join(fx, 'upstream/skills/alpha-check/references/extra.md'), 'https://example.com\n');
    const r = run(fx, '--json');
    expect(codes(r)).toEqual(expect.arrayContaining(['SKILL_UNEXPECTED', 'FILE_UNEXPECTED']));
    expect(r.json!.errors.find((e) => e.code === 'SKILL_UNEXPECTED')!.skillId).toBe('gamma-extra');
  });

  it('fails when counts disagree with the listed Skills', () => {
    const fx = copy(FIXTURE);
    const m = readManifest(fx);
    m.counts.skills = 3;
    writeManifest(fx, m);
    expect(codes(run(fx, '--json'))).toEqual(['COUNT_MISMATCH']);
  });

  it('fails when front matter name does not match the directory or breaks the naming rules', () => {
    const fx = copy(FIXTURE);
    replaceListed(fx, 'upstream/skills/beta-minimal/SKILL.md', '---\nname: beta-other\ndescription: x\n---\n');
    expect(codes(run(fx, '--json'))).toEqual(['FRONTMATTER_INVALID']);
    replaceListed(fx, 'upstream/skills/beta-minimal/SKILL.md', '---\nname: beta-minimal\n---\n');
    expect(codes(run(fx, '--json'))).toEqual(['FRONTMATTER_INVALID']); // description missing
    const m = readManifest(fx);
    m.skills[1]!.skillId = 'Beta--minimal';
    writeManifest(fx, m);
    expect(codes(run(fx, '--json'))).toEqual(expect.arrayContaining(['INVALID_NAME']));
  });

  it('fails when a file linked from SKILL.md is not in the distribution, or a reference has no source URL', () => {
    const fx = copy(FIXTURE);
    replaceListed(fx, 'upstream/skills/beta-minimal/SKILL.md', '---\nname: beta-minimal\ndescription: x\n---\n\n[ref](references/missing.md)\n');
    expect(run(fx, '--json').json!.errors).toEqual([expect.objectContaining({ code: 'REFERENCE_MISSING', path: 'upstream/skills/beta-minimal/references/missing.md' })]);
    const fx2 = copy(FIXTURE);
    replaceListed(fx2, 'upstream/skills/alpha-check/references/出典メモ.md', '# 出典なし\n');
    expect(codes(run(fx2, '--json'))).toEqual(['SOURCE_MISSING']);
  });

  it('fails when the manifest is for a different commit than --expect-commit', () => {
    const r = run(FIXTURE, '--json', '--expect-commit', 'b'.repeat(40));
    expect(codes(r)).toEqual(['COMMIT_MISMATCH']);
    expect(run(FIXTURE, '--expect-commit', 'abc').status).toBe(2); // short SHA is a usage error
  });
});

describe('skills verify: security cases', () => {
  it('fails on a file that contains a secret pattern, without printing the secret', () => {
    const fx = copy(FIXTURE);
    const fake = ['AKIA', 'Z'.repeat(16)].join(''); // built at runtime: not a real key, not in the repository
    addListed(fx, 'alpha-check', 'references/leak.md', `https://example.com\nkey = ${fake}\n`);
    const r = run(fx);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('[SECRET] upstream/skills/alpha-check/references/leak.md:2');
    expect(r.stderr + r.stdout).not.toContain(fake);
  });

  it('fails on a symlink anywhere in the package, even when its target is listed', () => {
    const fx = copy(FIXTURE);
    const p = join(fx, 'upstream/skills/alpha-check/references/出典メモ.md');
    renameSync(p, join(fx, 'outside.md'));
    symlinkSync(join(fx, 'outside.md'), p);
    expect(codes(run(fx, '--json'))).toContain('SYMLINK');
  });

  it('checks node_modules and .git directories below the package root (only the top-level ones are skipped)', () => {
    const fx = copy(FIXTURE);
    const fake = ['AKIA', 'Z'.repeat(16)].join(''); // built at runtime: not a real key, not in the repository
    const nm = join(fx, 'upstream/skills/alpha-check/node_modules');
    mkdirSync(nm);
    writeFileSync(join(nm, 'run.sh'), `#!/bin/sh\nkey=${fake}\n`);
    chmodSync(join(nm, 'run.sh'), 0o755);
    const git = join(fx, 'upstream/skills/alpha-check/.git');
    mkdirSync(git);
    symlinkSync(join(fx, 'manifest.json'), join(git, 'x'));
    const r = run(fx, '--json');
    expect(r.status).toBe(1);
    expect(r.json!.errors).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'FILE_UNEXPECTED', path: 'upstream/skills/alpha-check/node_modules/run.sh' }),
      expect.objectContaining({ code: 'SYMLINK', path: 'upstream/skills/alpha-check/.git/x' }),
    ]));
    expect(r.stdout + r.stderr).not.toContain(fake);

    const top = copy(FIXTURE); // top-level node_modules / .git of the package are not part of the distribution
    mkdirSync(join(top, 'node_modules'));
    writeFileSync(join(top, 'node_modules/x.js'), 'x');
    mkdirSync(join(top, '.git'));
    writeFileSync(join(top, '.git/HEAD'), 'ref: refs/heads/main\n');
    expect(run(top).status).toBe(0);
  });

  it('fails on path traversal in the manifest and in SKILL.md links', () => {
    const fx = copy(FIXTURE);
    const m = readManifest(fx);
    m.skills[0]!.files[0]!.path = 'upstream/skills/alpha-check/../../../package.json';
    writeManifest(fx, m);
    expect(codes(run(fx, '--json'))).toContain('UNSAFE_PATH');

    const fx2 = copy(FIXTURE);
    replaceListed(fx2, 'upstream/skills/beta-minimal/SKILL.md', '---\nname: beta-minimal\ndescription: x\n---\n\n[x](../alpha-check/SKILL.md)\n');
    expect(codes(run(fx2, '--json'))).toEqual(['UNSAFE_PATH']);
  });

  it.skipIf(process.platform === 'win32')('fails on an executable file', () => {
    const fx = copy(FIXTURE);
    chmodSync(join(fx, 'upstream/skills/beta-minimal/SKILL.md'), 0o755);
    expect(codes(run(fx, '--json'))).toEqual(['EXECUTABLE']);
  });

  it('runs its checks when started through a symlinked bin path, and does nothing when imported', () => {
    const d = mkdtempSync(join(tmpdir(), 'kata-skills-verify-bin-'));
    const link = join(d, 'kata-skills-verify');
    symlinkSync(BIN, link);
    const fx = copy(FIXTURE);
    rmSync(join(fx, 'upstream/skills/beta-minimal'), { recursive: true });
    const viaLink = spawnSync(process.execPath, [link, '--dir', fx], { encoding: 'utf8' });
    expect(viaLink.status).toBe(1);
    expect(viaLink.stderr).toContain('[SKILL_MISSING]');
    const imported = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(new URL(`file://${BIN}`).href)}); console.log('imported');`], { encoding: 'utf8' });
    expect(imported.status).toBe(0);
    expect(imported.stdout).toBe('imported\n');
    expect(imported.stderr).toBe('');
  });

  it('imports only Node built-ins (MIT bin/ must not depend on scripts/ or any package)', () => {
    const src = readFileSync(BIN, 'utf8');
    const specs = [...src.matchAll(/(?:^|\s)(?:import|from)\s*\(?\s*['"]([^'"]+)['"]/gm)].map((x) => x[1]);
    expect(specs.length).toBeGreaterThan(0);
    for (const s of specs) expect(s).toMatch(/^node:/);
  });
});
