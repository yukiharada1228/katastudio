// Packs the Git-tracked files of packages/starter into core/core-template.json and pins its SHA-256 in
// src/core/pinned.ts (E32-06: the core template kata init places). Run after changing the starter:
//   npm run pin:core -w @katastudio/cli            rewrite the snapshot and the pinned digest
//   npm run pin:core -w @katastudio/cli -- --check  exit 1 when either is stale
// Only files tracked by Git are taken (node_modules, build output and local state are not), so `git add` a new
// starter file first. The script refuses executable files, non-UTF-8 files and symlinks: the template is written
// as regular 0644 text files.
import { spawnSync } from 'node:child_process';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { sha256 } from '../src/cli/fs-safe.ts';
import { CORE_TEMPLATE_PATH } from '../src/core/pinned.ts';
import { compareStrings, CoreTemplateSchema, serializeCoreTemplate, treeSha256, type CoreTemplate } from '../src/core/template.ts';

const REPO = fileURLToPath(new URL('../../../', import.meta.url));
export const STARTER_DIR = 'packages/starter';

/** The snapshot packages/starter would give now. Throws with the offending path on an unusable file. */
export function snapshotStarter(repo = REPO): CoreTemplate {
  const ls = spawnSync('git', ['ls-files', '-z', '--', STARTER_DIR], { cwd: repo, encoding: 'utf8' });
  if (ls.status !== 0) throw new Error(`git ls-files failed: ${ls.stderr}`);
  const paths = ls.stdout
    .split('\0')
    .filter((p) => p !== '')
    .map((p) => p.slice(STARTER_DIR.length + 1))
    .sort(compareStrings);
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const files = paths.map((path) => {
    const abs = join(repo, STARTER_DIR, ...path.split('/'));
    const st = lstatSync(abs);
    if (!st.isFile()) throw new Error(`${STARTER_DIR}/${path} is not a regular file`);
    if ((st.mode & 0o111) !== 0) throw new Error(`${STARTER_DIR}/${path} is executable; the core template places 0644 files only`);
    const bytes = readFileSync(abs);
    let text: string;
    try {
      text = decoder.decode(bytes);
    } catch {
      throw new Error(`${STARTER_DIR}/${path} is not UTF-8 text`);
    }
    if (!Buffer.from(text, 'utf8').equals(bytes)) throw new Error(`${STARTER_DIR}/${path} does not round-trip as UTF-8 (byte order mark?)`);
    return { path, sha256: sha256(bytes), text };
  });
  const pkg = JSON.parse(readFileSync(join(repo, STARTER_DIR, 'package.json'), 'utf8')) as { name: string; version: string };
  return CoreTemplateSchema.parse({
    schemaVersion: 1,
    name: 'core',
    version: pkg.version,
    source: { package: pkg.name, path: STARTER_DIR, treeSha256: treeSha256(files) },
    files,
  });
}

if (import.meta.main) {
  const snapshot = serializeCoreTemplate(snapshotStarter());
  const digest = sha256(snapshot);
  const pinnedFile = new URL('../src/core/pinned.ts', import.meta.url);
  const source = readFileSync(pinnedFile, 'utf8');
  const pattern = /(export const CORE_TEMPLATE_SHA256 = ')([0-9a-f]{64})(';)/;
  const current = pattern.exec(source)?.[2];
  if (current === undefined) {
    console.error('pin-core: CORE_TEMPLATE_SHA256 not found in src/core/pinned.ts');
    process.exit(1);
  }
  let onDisk: string | null;
  try {
    onDisk = readFileSync(CORE_TEMPLATE_PATH, 'utf8');
  } catch {
    onDisk = null;
  }
  if (process.argv.includes('--check')) {
    if (onDisk !== snapshot || current !== digest) {
      console.error('pin-core: core/core-template.json or its pinned SHA-256 is stale; run npm run pin:core -w @katastudio/cli');
      process.exit(1);
    }
    console.log(`pin-core: ok (${digest})`);
  } else {
    if (onDisk !== snapshot) writeFileSync(CORE_TEMPLATE_PATH, snapshot);
    if (current !== digest) writeFileSync(pinnedFile, source.replace(pattern, `$1${digest}$3`));
    console.log(`pin-core: ${onDisk === snapshot && current === digest ? 'already pinned' : 'pinned'} (${digest})`);
  }
}
