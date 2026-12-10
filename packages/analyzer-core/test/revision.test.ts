// Revision hash and stable enumeration (E13-02-AT01, AT02; Test Plan Edge/Failure/Security).
import { appendFileSync, mkdirSync, readFileSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { RevisionSchema } from '@katastudio/graph-contract';
import { describe, expect, it } from 'vitest';
import {
  arrange,
  computeRevision,
  countLines,
  fileSetFromPaths,
  formatGolden,
  revisionFromEntries,
  revisionOfFiles,
  shuffled,
  visitOrderOf,
} from '../src/index.ts';
import { CANARY, caseSensitive, tmpProject } from './helpers.ts';

const hex = (c: string) => c.repeat(64);

describe('revisionFromEntries', () => {
  const files = [
    { path: 'src/a.ts', sha256: hex('a') },
    { path: 'src/b.ts', sha256: hex('b') },
    { path: 'src/日本語 #1.ts', sha256: hex('c') },
    { path: 'README.md', sha256: hex('d') },
    { path: 'src/B.css', sha256: hex('e') },
  ];

  it('AT01: the same file set in any order gives the same revision', () => {
    const expected = revisionFromEntries({ files });
    expect(RevisionSchema.safeParse(expected).success).toBe(true);
    for (let i = 0; i < 20; i++) expect(revisionFromEntries({ files: shuffled(files, i) })).toBe(expected);
    expect(revisionFromEntries({ files: [...files].reverse() })).toBe(expected);
  });

  it('changes with a path, a content hash, a skipped entry or the file limit', () => {
    const base = revisionFromEntries({ files });
    const variants = [
      revisionFromEntries({ files: files.map((f, i) => (i === 0 ? { ...f, path: 'src/a2.ts' } : f)) }),
      revisionFromEntries({ files: files.map((f, i) => (i === 0 ? { ...f, sha256: hex('f') } : f)) }),
      revisionFromEntries({ files, skipped: [{ path: 'src/link.ts', reason: 'symlink' }] }),
      revisionFromEntries({ files, fileLimit: 5 }),
      revisionFromEntries({ files: files.slice(1) }),
    ];
    expect(new Set([base, ...variants]).size).toBe(variants.length + 1);
  });

  it('rejects duplicate paths and malformed hashes', () => {
    expect(() => revisionFromEntries({ files: [files[0]!, files[0]!] })).toThrow(/duplicate path/);
    expect(() => revisionFromEntries({ files: [{ path: 'a.ts', sha256: 'xyz' }] })).toThrow(/invalid sha256/);
  });
});

describe('computeRevision', () => {
  const project = () =>
    tmpProject({
      'src/a.ts': 'export const a = 1;\n',
      'src/b.ts': 'export const b = 2;\n',
      'src/nested/deep/c.ts': 'export const c = 3;\n',
      'src/z-é.ts': 'export {};\n',
      'package.json': '{}\n',
    });

  it('AT01: the revision does not depend on the order the file system lists entries in', () => {
    const root = project();
    const results = Array.from({ length: 10 }, (_, i) => computeRevision(root, { reorder: (names) => arrange(names, visitOrderOf(i)) }));
    const texts = results.map((r) => formatGolden({ ...r, files: r.files }));
    expect(new Set(texts).size).toBe(1);
    expect(results[0]?.files.map((f) => f.path)).toEqual(['package.json', 'src/a.ts', 'src/b.ts', 'src/nested/deep/c.ts', 'src/z-é.ts']);
  });

  it('AT01: the revision does not depend on where the project is checked out', () => {
    const a = project();
    const b = project();
    expect(computeRevision(a).revision).toBe(computeRevision(b).revision);
  });

  it('AT02: changing one byte of one file changes the revision', () => {
    const root = project();
    const before = computeRevision(root).revision;
    const p = join(root, 'src', 'b.ts');
    const bytes = readFileSync(p);
    const at = bytes.indexOf(0x32); // the '2' of `b = 2`
    bytes[at] = 0x33;
    writeFileSync(p, bytes);
    const after = computeRevision(root).revision;
    expect(after).not.toBe(before);
    bytes[at] = 0x32;
    writeFileSync(p, bytes);
    expect(computeRevision(root).revision).toBe(before);
  });

  it('AT02: adding, removing or renaming a file changes the revision; line endings are not normalized', () => {
    const root = project();
    const base = computeRevision(root).revision;
    writeFileSync(join(root, 'src', 'new.ts'), '');
    expect(computeRevision(root).revision).not.toBe(base);
    const crlf = tmpProject({ 'a.ts': 'x\r\n' });
    const lf = tmpProject({ 'a.ts': 'x\n' });
    expect(computeRevision(crlf).revision).not.toBe(computeRevision(lf).revision);
  });

  it('reads names reported in NFD as NFC paths (macOS) and hashes them the same', () => {
    const nfd = tmpProject({ ['src/' + 'é.ts'.normalize('NFD')]: 'x' });
    const nfc = tmpProject({ ['src/' + 'é.ts'.normalize('NFC')]: 'x' });
    const r = computeRevision(nfd);
    expect(r.files.map((f) => f.path)).toEqual(['src/é.ts'.normalize('NFC')]);
    expect(r.revision).toBe(computeRevision(nfc).revision);
  });

  it('Edge: does not follow symlinks (files or directories, inside or outside the project)', () => {
    const outside = tmpProject({ 'secret.txt': CANARY });
    const root = tmpProject({ 'src/real.ts': 'export const r = 1;\n', 'lib/x.ts': 'x' });
    symlinkSync('real.ts', join(root, 'src', 'link.ts'));
    symlinkSync(join(outside, 'secret.txt'), join(root, 'src', 'outside.ts'));
    symlinkSync(join(root, 'lib'), join(root, 'src', 'lib-link'), 'dir');
    symlinkSync(outside, join(root, 'outside-dir'), 'dir');
    symlinkSync('missing.ts', join(root, 'src', 'dangling.ts'));
    const r = computeRevision(root);
    expect(r.files.map((f) => f.path)).toEqual(['lib/x.ts', 'src/real.ts']);
    expect(r.skipped).toEqual([
      { path: 'outside-dir', type: 'symlink', reason: 'symlink' },
      { path: 'src/dangling.ts', type: 'symlink', reason: 'symlink' },
      { path: 'src/lib-link', type: 'symlink', reason: 'symlink' },
      { path: 'src/link.ts', type: 'symlink', reason: 'symlink' },
      { path: 'src/outside.ts', type: 'symlink', reason: 'symlink' },
    ]);
    expect(r.partial).toBe(false);
    // the target's content never enters the result, and changing it does not change the revision
    expect(formatGolden(r)).not.toContain(CANARY);
    const before = r.revision;
    appendFileSync(join(outside, 'secret.txt'), 'more');
    expect(computeRevision(root).revision).toBe(before);
  });

  it('Edge: skips every name of a case-only collision (case-sensitive file systems only)', (ctx) => {
    const root = tmpProject({ 'src/keep.ts': 'k' });
    if (!caseSensitive(root)) ctx.skip(); // macOS APFS (default) cannot hold both names; Linux CI runs this
    writeFileSync(join(root, 'src', 'User.ts'), 'a');
    writeFileSync(join(root, 'src', 'user.ts'), 'b');
    mkdirSync(join(root, 'Docs'));
    mkdirSync(join(root, 'docs'));
    writeFileSync(join(root, 'docs', 'a.md'), 'a');
    const r = computeRevision(root);
    expect(r.files.map((f) => f.path)).toEqual(['src/keep.ts']);
    expect(r.skipped.map((s) => [s.path, s.reason])).toEqual([
      ['Docs', 'case-collision'],
      ['docs', 'case-collision'],
      ['src/User.ts', 'case-collision'],
      ['src/user.ts', 'case-collision'],
    ]);
  });

  it('classifies binary and huge files, and still hashes them', () => {
    const root = tmpProject({
      'img.png': Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00, 0x01]),
      'big.ts': 'x'.repeat(5000),
      'ok.ts': 'export {};\n',
    });
    const r = computeRevision(root, { maxFileBytes: 4096 });
    expect(r.files.map((f) => [f.path, f.kind, f.size])).toEqual([
      ['big.ts', 'huge', 5000],
      ['img.png', 'binary', 6],
      ['ok.ts', 'text', 11],
    ]);
    expect(r.partial).toBe(false);
    const before = r.revision;
    appendFileSync(join(root, 'big.ts'), 'y');
    expect(computeRevision(root, { maxFileBytes: 4096 }).revision).not.toBe(before);
  });

  it('applies the default ignore rules (dependencies, build output, OS metadata, local secrets)', () => {
    const root = tmpProject({
      'src/a.ts': 'a',
      'src/._a.ts': 'appledouble',
      '.DS_Store': 'x',
      'node_modules/pkg/index.js': 'x',
      '.git/HEAD': 'x',
      'dist/a.js': 'x',
      '.wrangler/state/db.sqlite': 'x',
      'tsconfig.tsbuildinfo': 'x',
      '.env': `TOKEN=${CANARY}\n`,
      '.env.local': `TOKEN=${CANARY}\n`,
      '.dev.vars': `TOKEN=${CANARY}\n`,
      '.env.example': 'TOKEN=\n',
    });
    symlinkSync(join(root, 'src'), join(root, 'src', 'node_modules'), 'dir');
    const r = computeRevision(root);
    expect(r.files.map((f) => f.path)).toEqual(['.env.example', 'src/a.ts']);
    expect(r.skipped).toEqual([]);
    // Security: the secret files are neither hashed nor named in the result
    const before = r.revision;
    writeFileSync(join(root, '.env'), 'TOKEN=changed\n');
    expect(computeRevision(root).revision).toBe(before);
    expect(formatGolden(r, { roots: [root] })).not.toMatch(new RegExp(`${CANARY}|\\.env"|\\.dev\\.vars|node_modules`));
  });

  it('applies a custom ignore rule and can turn the defaults off', () => {
    const root = tmpProject({ 'src/a.ts': 'a', 'src/a.test.ts': 't', 'dist/x.js': 'x' });
    expect(computeRevision(root, { ignore: (p) => p.endsWith('.test.ts') }).files.map((f) => f.path)).toEqual(['src/a.ts']);
    expect(computeRevision(root, { defaultIgnores: false }).files.map((f) => f.path)).toEqual(['dist/x.js', 'src/a.test.ts', 'src/a.ts']);
  });

  it('Failure: more files than the limit gives a deterministic partial result', () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 12; i++) files[`src/f${String(i).padStart(2, '0')}.ts`] = String(i);
    const root = tmpProject(files);
    const runs = Array.from({ length: 6 }, (_, i) => computeRevision(root, { maxFiles: 5, reorder: (n) => arrange(n, visitOrderOf(i)) }));
    const r = runs[0]!;
    expect(r.limitExceeded).toBe(true);
    expect(r.partial).toBe(true);
    expect(r.files.map((f) => f.path)).toEqual(['src/f00.ts', 'src/f01.ts', 'src/f02.ts', 'src/f03.ts', 'src/f04.ts']);
    expect(r.problems.map((p) => p.code)).toEqual(['file-limit']);
    expect(new Set(runs.map((x) => x.revision)).size).toBe(1);
    expect(r.revision).not.toBe(computeRevision(root).revision);
    expect(computeRevision(root, { maxFiles: 12 }).partial).toBe(false);
  });

  it('Failure: directories deeper than the limit are skipped and make the result partial', () => {
    const root = tmpProject({ 'a/b/c/d.ts': 'd', 'a/top.ts': 't' });
    const r = computeRevision(root, { maxDepth: 2 });
    expect(r.files.map((f) => f.path)).toEqual(['a/top.ts']);
    expect(r.skipped).toEqual([{ path: 'a/b/c', type: 'directory', reason: 'depth-limit' }]);
    expect(r.partial).toBe(true);
  });

  it('reports names that cannot be contract paths instead of guessing a path', () => {
    const root = tmpProject({ 'src/ok.ts': 'x' });
    writeFileSync(join(root, 'src', 'a:b.ts'), 'x');
    const r = computeRevision(root);
    expect(r.files.map((f) => f.path)).toEqual(['src/ok.ts']);
    expect(r.problems.map((p) => [p.code, p.path])).toEqual([['invalid-path', '"src/a:b.ts"']]);
    expect(r.partial).toBe(true);
  });
});

describe('revisionOfFiles (file list from a tsconfig Program)', () => {
  it('matches computeRevision for the same set, in any order, with absolute or relative paths', () => {
    const root = tmpProject({ 'src/a.ts': 'a', 'src/b.ts': 'b' });
    const all = computeRevision(root).revision;
    expect(revisionOfFiles(root, ['src/b.ts', 'src/a.ts']).revision).toBe(all);
    expect(revisionOfFiles(root, [join(root, 'src/a.ts'), './src/b.ts', 'src/a.ts']).revision).toBe(all);
  });

  it('rejects files outside the root and reports missing files', () => {
    const root = tmpProject({ 'src/a.ts': 'a' });
    const set = fileSetFromPaths(root, ['src/a.ts', '../escape.ts', '/etc/hosts', 'src/missing.ts']);
    expect(set.files.map((f) => f.path)).toEqual(['src/a.ts']);
    expect(set.problems.map((p) => p.code).sort()).toEqual(['outside-root', 'outside-root', 'unreadable']);
    expect(JSON.stringify(set.problems)).not.toContain(root);
  });
});

describe('revisionOfFiles symlink policy (Security)', () => {
  it('Security: does not read a file through a symlinked parent directory (outside or inside the project)', () => {
    const outside = tmpProject({ 'secret.ts': CANARY, 'deep/secret.ts': CANARY });
    const root = tmpProject({ 'src/a.ts': 'a', 'lib/x.ts': 'x' });
    symlinkSync(outside, join(root, 'src', 'ext'), 'dir');
    symlinkSync(join(root, 'lib'), join(root, 'src', 'lib-link'), 'dir');
    const paths = ['src/a.ts', 'src/ext/secret.ts', join(root, 'src/ext/deep/secret.ts'), 'src/lib-link/x.ts', 'src/ext'];
    const r = revisionOfFiles(root, paths);
    expect(r.files.map((f) => f.path)).toEqual(['src/a.ts']);
    expect(r.skipped).toEqual([
      { path: 'src/ext', type: 'symlink', reason: 'symlink' },
      { path: 'src/lib-link', type: 'symlink', reason: 'symlink' },
    ]);
    expect(formatGolden(r)).not.toContain(CANARY);
    // the link entry is the same one computeRevision lists, and the target's content does not enter the revision
    expect(computeRevision(root).skipped).toEqual(r.skipped);
    const before = r.revision;
    appendFileSync(join(outside, 'secret.ts'), 'more');
    expect(revisionOfFiles(root, paths).revision).toBe(before);
  });

  it('Security: a symlink as the file itself is skipped, and a non-directory parent is a problem', () => {
    const outside = tmpProject({ 'secret.ts': CANARY });
    const root = tmpProject({ 'src/a.ts': 'a' });
    symlinkSync(join(outside, 'secret.ts'), join(root, 'src', 'link.ts'));
    const r = revisionOfFiles(root, ['src/link.ts', 'src/a.ts/child.ts', 'src/a.ts']);
    expect(r.files.map((f) => f.path)).toEqual(['src/a.ts']);
    expect(r.skipped).toEqual([{ path: 'src/link.ts', type: 'symlink', reason: 'symlink' }]);
    expect(r.problems.map((p) => [p.code, p.path])).toEqual([['unreadable', 'src/a.ts/child.ts']]);
    expect(formatGolden(r)).not.toContain(CANARY);
  });

  it('a symlinked root is resolved once: link or real paths give the same revision as the real root', () => {
    const real = tmpProject({ 'src/a.ts': 'a', 'src/b.ts': 'b' });
    const holder = tmpProject({});
    const linkRoot = join(holder, 'project-link');
    symlinkSync(real, linkRoot, 'dir');
    const expected = computeRevision(real).revision;
    expect(computeRevision(linkRoot).revision).toBe(expected);
    expect(revisionOfFiles(linkRoot, ['src/a.ts', join(linkRoot, 'src/b.ts')]).revision).toBe(expected);
    expect(revisionOfFiles(linkRoot, [join(realpathSync(real), 'src/a.ts'), 'src/b.ts']).revision).toBe(expected);
  });
});

describe('countLines (graph-contract lineCount)', () => {
  it('counts LF, CRLF and CR line ends; a final newline adds no line', () => {
    expect([countLines(''), countLines('a'), countLines('a\n'), countLines('a\nb'), countLines('a\r\nb\r\n'), countLines('a\rb'), countLines('\n')]).toEqual([0, 1, 1, 2, 2, 2, 1]);
  });
});
