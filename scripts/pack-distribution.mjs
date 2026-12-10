#!/usr/bin/env node
// Builds and verifies the distribution files of the packages that generated apps depend on (ADR-053, E32-13):
// the kata CLI with its bundled registry, the module engine, the analyzers and graph-contract. The set is the
// "生成アプリが依存するもの" row of LICENSING.md (MIT); a listed path that does not exist yet (the ESLint check plugin) is
// reported, not invented.
//
// Distribution method (ADR-053): npm-pack tarballs placed in the generated app (`vendor/katastudio/*.tgz`) and named
// as `file:` dependencies, so `npm ci` installs them from the app's lockfile (sha512 integrity) without a workspace
// link and without asking a registry for a KataStudio package name. Nothing is published: the packages stay
// `private: true`, and publishing to npm is the owner's decision (E44-02). Package and bin names are the current
// workspace names; the final names are ADR-051's decision (proposed), so this script never renames anything.
//
//   node scripts/pack-distribution.mjs pack [--out <dir>] [--root <repo>] [--no-bundle]
//       Packs every distributed package from its built dist/ (run `npm run build` first). Each package is staged in a
//       directory outside the monorepo (no workspace, nothing hoisted), so that `bundleDependencies` (the analyzers'
//       TypeScript 6 engine `ts6`, ADR-052) really end up inside the tarball: `npm pack --workspace` leaves hoisted
//       bundled dependencies out (E16-01). A bundled dependency is taken from the registry tarball whose sha512 is in
//       the root package-lock.json and is refused if it differs or has dependencies of its own. Writes
//       distribution-manifest.json and SHA256SUMS next to the tarballs. --no-bundle is only for the negative control
//       of the E16-01 measurement (ts6 as a plain dependency).
//   node scripts/pack-distribution.mjs check <dir>
//       sha256 of every listed tarball (a missing or changed file fails), the full MIT License text with its
//       copyright line, license "MIT", no secret-looking string, canary or e-mail address in KataStudio's own files,
//       and every bundled dependency carrying its own license file and a THIRD_PARTY_NOTICES.md entry. No shipped
//       Astryx / StyleX / Figtree material and no PolyForm material in any file, also inside a starter snapshot
//       (ADR-032 DEC (11), ADR-053 DEC (6)): package files under node_modules/@astryxdesign|@stylexjs, Figtree font
//       files, built code with Meta's copyright header or another measured marker, PolyForm license texts, files and
//       manifests of the PolyForm packages (by path, name and content sha256). Naming Astryx / StyleX as a dependency
//       or import, and the word "PolyForm" in a note, are allowed.
//   node scripts/pack-distribution.mjs verify-app <dir> [--runs 3]
//       E32-13-AT04 and the Test Plan's edge / failure items, in a new directory outside the monorepo: an app that
//       names TypeScript 7 `typescript` (typescript@7.0.2 and overrides.typescript) and installs the analyzers from the
//       tarballs. Clean `npm ci` --runs times; each time node_modules/.bin/tsc and a script's bare `tsc` must be 7.0.2
//       and every analyzer must load typescript 6.0.3 from its own bundled copy and analyze a project. Then
//       `npm ci --offline`, a missing tarball and a changed tarball (both must fail).
//   node scripts/pack-distribution.mjs verify-starter <dir>
//       E32-13-AT01 / AT02: a copy of packages/starter outside the monorepo with the CLI from the tarballs; clean
//       `npm ci`, `npm run typecheck`, `kata list --json` from an npm script and `npx --no kata`, while npm's
//       registry is a local recorder (a request for any package fails the check) and a decoy `kata` is first on PATH.
//   node scripts/pack-distribution.mjs check-lock <app> [--dist <dir>]
//       The generated app's guard against a same-named registry package: every KataStudio package (the `@katastudio/`
//       scope, plus every name of the distribution manifest with --dist) that the app's package.json names directly
//       must be a `file:vendor/katastudio/*.tgz` spec, and every such package in package-lock.json (at any depth, also
//       behind an npm alias) must be locked to `file:vendor/katastudio/*.tgz` with an integrity (with --dist: the
//       manifest's sha512) and must be a direct dependency of the app. `overrides: {"<name>": "$<name>"}` is NOT such
//       a guard: without the direct dependency npm resolves the name from the registry (measured, see verify-scope).
//   node scripts/pack-distribution.mjs verify-scope <dir>
//       The measurement behind check-lock: a local registry serves a third-party `@katastudio/module-engine@0.0.0`;
//       an app that names only the CLI (with overrides for both names) and an app that names both are installed.
//       Pass condition: check-lock rejects the first lockfile and accepts the second, and the second asked the
//       registry for no KataStudio name. Whether npm installs the third-party package in the first is recorded.
//
// Options for the verify commands: --keep (keep the work directory), --report <file> (also write the JSON report).
// The report (stdout) holds versions, paths relative to the work directory and outcomes; no environment values.
import { Buffer } from 'node:buffer';
import { spawn, spawnSync } from 'node:child_process';
import console from 'node:console';
import { createHash } from 'node:crypto';
import {
  chmodSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { SECRET_RULES } from './ci/check-secrets.ts';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const MANIFEST_FILE = 'distribution-manifest.json';
export const SUMS_FILE = 'SHA256SUMS';
export const VENDOR_DIR = 'vendor/katastudio';
/** Dependencies shipped inside the tarball instead of being resolved by the app (ADR-052 / ADR-053). */
export const BUNDLED = new Set(['ts6']);
const DIST_ROW = '生成アプリが依存するもの';
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/;
/**
 * ADR-032 DEC (11) / ADR-053 DEC (6): Astryx, StyleX and Figtree are never BUNDLED or REDISTRIBUTED, and nothing under the
 * PolyForm Noncommercial License ships. NAMING them is allowed: the starter snapshot (core/core-template.json, E32-06)
 * declares @astryxdesign/* and @stylexjs/stylex as npm dependencies that the generated app installs from the registry
 * on the user's PC, imports them, and a licensing note may mention "PolyForm" as a word. So the checks look for the
 * shipped material itself: files of those packages, Figtree font files, built code carrying Meta's copyright header,
 * PolyForm license texts and files of the PolyForm packages.
 */
const FORBIDDEN_PATH = [
  { re: /(^|\/)node_modules\/@astryxdesign\//, what: 'an Astryx package file' },
  { re: /(^|\/)node_modules\/@stylexjs\//, what: 'a StyleX package file' },
  { re: /(^|\/)node_modules\/@fontsource(-variable)?\/figtree\//i, what: 'a Figtree font package file' },
];
const FONT_FILE = /\.(woff2?|ttf|otf|eot)$/i;
const FONT_MAGIC = ['wOFF', 'wOF2', 'OTTO', '\0\x01\0\0', 'ttcf'];
/** Content that only the shipped material itself carries (not a dependency declaration, an import or a mention). */
const FORBIDDEN_CONTENT = [
  // Measured on the 0.7.20 / 0.19.2 tarballs (ADR-053 FIND, E39-02): Meta's header ("Copyright (c) Meta Platforms, Inc.
  // and affiliates.", optionally with a year) heads 1544 of 1564 built files of @astryxdesign/core (the other 20 are
  // 10-byte `export {};` stubs) and every file of @astryxdesign/cli; @astryxdesign/theme-neutral's theme.css and
  // neutral.js carry the `astryx theme build` banner; @stylexjs/stylex's 4 runtime files have no header: stylex.mjs /
  // stylex.js carry the runtime error text, inject.mjs / inject.js the injector's `setAttribute('data-stylex', ...)`
  // (kept verbatim by esbuild --minify as `setAttribute("data-stylex","true")`). `stylex.create` calls and
  // `@astryxdesign/*` imports are NOT markers: the generated app's own source has them.
  { re: /Copyright\s*(?:\(c\)|©)\s*(?:\d{4}(?:\s*-\s*\d{4})?,?\s*)?Meta Platforms/i, what: 'Meta\'s copyright header (built or copied Astryx / StyleX code)' },
  { re: /@generated by `astryx theme build`/, what: 'Astryx theme build output' },
  { re: /call at runtime\. Styles must be compiled by/, what: 'the StyleX runtime' },
  { re: /setAttribute\(\s*["'`]data-stylex["'`]/, what: 'the StyleX style injector' },
  { re: /PolyForm [A-Za-z ]{0,40}License \d/i, what: 'a PolyForm license title' },
  { re: /polyformproject\.org\/licenses/i, what: 'a PolyForm license URL' },
  { re: /(?:^|\n|\\n)[ \t#>*-]*Required Notice:/, what: 'a PolyForm "Required Notice:" line' },
  { re: /you must agree to them as both strict obligations and conditions to all your licenses/i, what: 'PolyForm license text' },
];
/** Below this size a PolyForm package file is too generic to fingerprint (`export {};`, a one-line config). */
const FINGERPRINT_MIN_BYTES = 128;

// ---------------------------------------------------------------------------------------------------------- helpers

function fail(message) {
  const e = new Error(message);
  e.name = 'DistributionError';
  throw e;
}

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
export const sriSha512 = (buf) => `sha512-${createHash('sha512').update(buf).digest('base64')}`;

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, ...opts });
  if (r.error) throw r.error;
  return r;
}

function runOk(cmd, args, opts = {}) {
  const r = run(cmd, args, opts);
  if (r.status !== 0) fail(`${cmd} ${args.join(' ')} failed (exit ${r.status}):\n${tail(r.stderr || r.stdout)}`);
  return r;
}

const tail = (s, n = 20) => String(s ?? '').trimEnd().split('\n').slice(-n).join('\n');
const readJson = (p) => JSON.parse(readFileSync(p, 'utf8'));
const writeJson = (p, v) => writeFileSync(p, `${JSON.stringify(v, null, 2)}\n`);
const posixRel = (from, to) => relative(from, to).split(sep).join('/');

function extract(tgz, into) {
  mkdirSync(into, { recursive: true });
  runOk('tar', ['-xzf', tgz, '-C', into, '--strip-components=1']);
}

function walk(dir, base = dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isSymbolicLink()) fail(`${posixRel(base, p)}: symlink in a distribution file`);
    if (e.isDirectory()) out.push(...walk(p, base));
    else out.push(posixRel(base, p));
  }
  return out.sort();
}

function npmPack(cwd, dest) {
  const r = runOk('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', dest], { cwd });
  const info = JSON.parse(r.stdout)[0];
  return { file: join(dest, info.filename), info };
}

// ------------------------------------------------------------------------------------------- what is distributed

/** Package directories of LICENSING.md's "生成アプリが依存するもの" row: { present, missing }. */
export function distributedDirs(root = REPO_ROOT) {
  const md = readFileSync(join(root, 'LICENSING.md'), 'utf8');
  const row = md.split('\n').find((l) => l.startsWith(`| ${DIST_ROW} |`));
  if (!row) fail(`LICENSING.md: row "${DIST_ROW}" not found`);
  const cells = row.split('|').map((c) => c.trim());
  if (cells[2] !== 'MIT') fail(`LICENSING.md: row "${DIST_ROW}" is not MIT`);
  const dirs = [...(cells[3] ?? '').matchAll(/`([^`]+)`/g)].map((m) => m[1].replace(/\/$/, '')).filter((p) => p.startsWith('packages/'));
  const present = dirs.filter((d) => existsSync(join(root, d, 'package.json')));
  return { present, missing: dirs.filter((d) => !present.includes(d)) };
}

/** Names of the PolyForm Noncommercial packages of the repository (none may appear in a distribution file). */
export function polyformPackageNames(root = REPO_ROOT) {
  const out = [];
  for (const base of ['apps', 'packages']) {
    if (!existsSync(join(root, base))) continue;
    for (const d of readdirSync(join(root, base))) {
      const p = join(root, base, d, 'package.json');
      if (!existsSync(p)) continue;
      const m = readJson(p);
      if (String(m.license ?? '').startsWith('PolyForm')) out.push(m.name);
    }
  }
  return out;
}

/**
 * The PolyForm Noncommercial packages of the repository: the `apps/` and `packages/` paths of LICENSING.md's PolyForm
 * rows plus every package whose package.json license is PolyForm. Returns { names, dirs } (dirs relative to root).
 */
export function polyformPackages(root = REPO_ROOT) {
  const dirs = new Set();
  const licensing = join(root, 'LICENSING.md');
  if (existsSync(licensing)) {
    for (const row of readFileSync(licensing, 'utf8').split('\n')) {
      const cells = row.split('|').map((c) => c.trim());
      if (!row.startsWith('|') || !/^PolyForm/i.test(cells[2] ?? '')) continue;
      for (const m of (cells[3] ?? '').matchAll(/`([^`]+)`/g)) {
        const d = m[1].replace(/\/$/, '');
        if (/^(apps|packages)\/[^/]+$/.test(d) && existsSync(join(root, d))) dirs.add(d);
      }
    }
  }
  for (const base of ['apps', 'packages']) {
    if (!existsSync(join(root, base))) continue;
    for (const d of readdirSync(join(root, base))) {
      const p = join(root, base, d, 'package.json');
      if (existsSync(p) && /^PolyForm/i.test(String(readJson(p).license ?? ''))) dirs.add(`${base}/${d}`);
    }
  }
  const names = [];
  for (const d of dirs) {
    const p = join(root, d, 'package.json');
    if (existsSync(p) && readJson(p).name) names.push(readJson(p).name);
  }
  return { names: names.sort(), dirs: [...dirs].sort() };
}

function walkFiles(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.isSymbolicLink() || e.name === 'node_modules' || e.name === '.git') continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walkFiles(p, out);
    else if (e.isFile()) out.push(p);
  }
  return out;
}

/** sha256 -> "<dir>/<file>" of every file of a PolyForm package (source and built output), above a minimum size. */
export function polyformFingerprints(root = REPO_ROOT) {
  const out = new Map();
  for (const d of polyformPackages(root).dirs) {
    for (const f of walkFiles(join(root, d))) {
      const buf = readFileSync(f);
      if (buf.length < FINGERPRINT_MIN_BYTES || basename(f) === 'package.json') continue;
      out.set(sha256(buf), posixRel(root, f));
    }
  }
  return out;
}

const FIGTREE_UTF16BE = Buffer.from('\0F\0i\0g\0t\0r\0e\0e', 'latin1');

/** Why a file (by its path in the tarball or inside a starter snapshot, and its bytes) must not be distributed. */
export function forbiddenReasons(path, buf, { polyformNames = [], fingerprints = new Map() } = {}) {
  const reasons = [];
  for (const r of FORBIDDEN_PATH) if (r.re.test(path)) reasons.push(r.what);
  for (const n of polyformNames) if (path.includes(`node_modules/${n}/`)) reasons.push(`a file of the PolyForm Noncommercial package ${n}`);
  const isFont = FONT_FILE.test(path) || FONT_MAGIC.includes(buf.subarray(0, 4).toString('latin1'));
  if (isFont && (/figtree/i.test(path) || buf.includes('Figtree') || buf.includes(FIGTREE_UTF16BE))) reasons.push('a Figtree font file');
  const fp = fingerprints.get(sha256(buf));
  if (fp) reasons.push(`a copy of the PolyForm Noncommercial file ${fp}`);
  const binary = buf.includes(0);
  if (/(^|\/)package\.json$/.test(path) && !binary) {
    let m = null;
    try { m = JSON.parse(buf.toString('utf8')); } catch { /* not a manifest */ }
    if (m && /PolyForm/i.test(String(m.license ?? ''))) reasons.push('a package.json with a PolyForm license');
    if (m && polyformNames.includes(m.name)) reasons.push(`the manifest of the PolyForm Noncommercial package ${m.name}`);
  }
  if (!isFont && !binary) {
    const text = buf.toString('utf8');
    for (const r of FORBIDDEN_CONTENT) if (r.re.test(text)) reasons.push(r.what);
  }
  return reasons;
}

/** The files embedded in a starter snapshot (`{ files: [{ path, text }] }`, core/core-template.json), or null. */
function snapshotFiles(text) {
  if (!text.trimStart().startsWith('{') || !text.includes('"files"')) return null;
  let j;
  try { j = JSON.parse(text); } catch { return null; }
  if (!Array.isArray(j?.files) || j.files.length === 0 || !j.files.every((f) => f && typeof f.path === 'string')) return null;
  return j.files.map((f) => ({
    path: f.path,
    buf: typeof f.text === 'string' ? Buffer.from(f.text, 'utf8') : typeof f.base64 === 'string' ? Buffer.from(f.base64, 'base64') : Buffer.alloc(0),
  }));
}

/** The manifest as packed: no build scripts, no devDependencies, no `source` export condition (src/ is not shipped). */
export function distributionManifest(manifest, bundled) {
  const m = JSON.parse(JSON.stringify(manifest));
  delete m.scripts;
  delete m.devDependencies;
  delete m.kata;
  const strip = (v) => {
    if (v && typeof v === 'object') {
      delete v.source;
      for (const k of Object.keys(v)) strip(v[k]);
    }
  };
  strip(m.exports);
  if (bundled.length) {
    m.bundleDependencies = bundled;
    m.files = [...new Set([...(m.files ?? []), 'THIRD_PARTY_NOTICES.md'])];
  }
  // Publishing is the owner's decision (E44-02): a distribution file can never be `npm publish`ed by accident.
  m.private = true;
  return m;
}

function thirdPartyNotices(entries) {
  const lines = [
    '# Third-party notices',
    '',
    'This package bundles the following third-party packages unchanged (bundleDependencies). Each keeps its own',
    'license; the full text is in the file named below. They are not covered by this package\'s MIT License.',
    '',
  ];
  for (const e of entries) {
    lines.push(`- \`${e.alias}\` = ${e.name}@${e.version} (${e.license}): \`node_modules/${e.alias}/${e.licenseFile}\`${e.noticeFile ? `, notices \`node_modules/${e.alias}/${e.noticeFile}\`` : ''}`);
  }
  return `${lines.join('\n')}\n`;
}

// ------------------------------------------------------------------------------------------------------------ pack

export function pack({ out, bundle = true, root = REPO_ROOT, log = console.error }) {
  const { present, missing } = distributedDirs(root);
  const lockPath = join(root, 'package-lock.json');
  const lock = existsSync(lockPath) ? readJson(lockPath) : { packages: {} };
  const mitText = readFileSync(join(root, 'LICENSE-MIT'), 'utf8');
  mkdirSync(out, { recursive: true });
  // stale tarballs of an earlier pack would otherwise sit next to the new manifest (check rejects unlisted ones)
  for (const f of readdirSync(out)) if (f.endsWith('.tgz')) rmSync(join(out, f));
  const work = mkdtempSync(join(tmpdir(), 'kata-dist-pack-'));
  const fetched = new Map();
  const packages = [];
  try {
    for (const dir of present) {
      const pkgDir = join(root, dir);
      const manifest = readJson(join(pkgDir, 'package.json'));
      if (manifest.license !== 'MIT') fail(`${dir}: license is ${manifest.license}, a distribution file must be MIT`);
      if (readFileSync(join(pkgDir, 'LICENSE'), 'utf8') !== mitText) fail(`${dir}/LICENSE differs from LICENSE-MIT`);
      for (const f of manifest.files ?? []) {
        if (f.startsWith('dist') && !existsSync(join(pkgDir, f))) fail(`${dir}/${f} is missing: run \`npm run build\` first`);
      }
      const raw = npmPack(pkgDir, mkdtempSync(join(work, 'raw-')));
      const stage = join(work, 'stage', basename(dir));
      extract(raw.file, stage);
      const bundled = bundle ? Object.keys(manifest.dependencies ?? {}).filter((d) => BUNDLED.has(d)).sort() : [];
      const notices = [];
      for (const alias of bundled) {
        const entry = lock.packages?.[`node_modules/${alias}`];
        const spec = manifest.dependencies[alias];
        const m = /^npm:((?:@[^/]+\/)?[^@]+)@(\d+\.\d+\.\d+)$/.exec(spec);
        if (!m) fail(`${dir}: bundled dependency ${alias} must be an exact npm: alias (got ${spec})`);
        if (!entry || entry.version !== m[2] || entry.name !== m[1] || !entry.integrity) fail(`${dir}: ${alias} is not locked as ${m[1]}@${m[2]} in package-lock.json`);
        if (entry.dependencies || entry.optionalDependencies) fail(`${dir}: bundled dependency ${alias} has dependencies of its own (not supported)`);
        let tgz = fetched.get(alias);
        if (!tgz) {
          const dest = mkdtempSync(join(work, 'dep-'));
          const r = runOk('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', dest, `${m[1]}@${m[2]}`], { cwd: work });
          tgz = join(dest, JSON.parse(r.stdout)[0].filename);
          fetched.set(alias, tgz);
        }
        const got = sriSha512(readFileSync(tgz));
        if (got !== entry.integrity) fail(`${alias}: registry tarball integrity ${got} differs from package-lock.json ${entry.integrity}`);
        const depDir = join(stage, 'node_modules', alias);
        extract(tgz, depDir);
        const depManifest = readJson(join(depDir, 'package.json'));
        const licenseFile = readdirSync(depDir).find((f) => /^licen[cs]e/i.test(f));
        if (!licenseFile) fail(`${alias}: no license file in the registry tarball`);
        const noticeFile = readdirSync(depDir).find((f) => /notice/i.test(f));
        notices.push({ alias, name: depManifest.name, version: depManifest.version, license: depManifest.license, licenseFile, noticeFile });
      }
      writeJson(join(stage, 'package.json'), distributionManifest(manifest, bundled));
      if (notices.length) writeFileSync(join(stage, 'THIRD_PARTY_NOTICES.md'), thirdPartyNotices(notices));
      const packed = npmPack(stage, out);
      const buf = readFileSync(packed.file);
      const bundledFiles = packed.info.files.filter((f) => f.path.startsWith('node_modules/')).length;
      for (const n of notices) {
        if (!packed.info.files.some((f) => f.path === `node_modules/${n.alias}/package.json`)) fail(`${dir}: ${n.alias} did not end up in the tarball`);
      }
      packages.push({
        dir, name: manifest.name, version: manifest.version, file: basename(packed.file), size: buf.length,
        sha256: sha256(buf), integrity: sriSha512(buf), entryCount: packed.info.entryCount, bundledFiles,
        bundled: notices.map(({ alias, name, version, license }) => ({ alias, name, version, license, integrity: lock.packages[`node_modules/${alias}`].integrity })),
        bin: manifest.bin ?? null,
        dependencies: manifest.dependencies ?? {},
      });
      log(`packed ${manifest.name}@${manifest.version} -> ${basename(packed.file)} (${buf.length} bytes, ${packed.info.entryCount} entries${notices.length ? `, bundled ${notices.map((n) => `${n.alias}=${n.name}@${n.version}`).join(', ')}` : ''})`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  const result = {
    schemaVersion: 1,
    note: 'Not published. Names are provisional until ADR-051; publishing is the owner\'s decision (E44-02).',
    bundling: bundle,
    notYetPresent: missing,
    packages,
  };
  writeJson(join(out, MANIFEST_FILE), result);
  writeFileSync(join(out, SUMS_FILE), packages.map((p) => `${p.sha256}  ${p.file}\n`).join(''));
  return result;
}

// ----------------------------------------------------------------------------------------------------------- check

export function check({ dir, root = REPO_ROOT }) {
  const errors = [];
  const manifestPath = join(dir, MANIFEST_FILE);
  if (!existsSync(manifestPath)) return { ok: false, errors: [`${MANIFEST_FILE} is missing in ${dir}`], packages: [] };
  const manifest = readJson(manifestPath);
  const mitText = readFileSync(join(root, 'LICENSE-MIT'), 'utf8');
  const copyright = mitText.split('\n').find((l) => l.startsWith('Copyright (c)'));
  const polyform = new Set(polyformPackageNames(root));
  const polyformNames = [...new Set([...polyform, ...polyformPackages(root).names])];
  const fingerprints = polyformFingerprints(root);
  const sums = existsSync(join(dir, SUMS_FILE)) ? readFileSync(join(dir, SUMS_FILE), 'utf8') : '';
  const results = [];
  const work = mkdtempSync(join(tmpdir(), 'kata-dist-check-'));
  try {
    for (const p of manifest.packages ?? []) {
      const where = `${p.file}`;
      const tgz = join(dir, p.file);
      if (!existsSync(tgz)) { errors.push(`${where}: missing (listed in ${MANIFEST_FILE})`); continue; }
      const buf = readFileSync(tgz);
      if (sha256(buf) !== p.sha256) { errors.push(`${where}: sha256 differs from ${MANIFEST_FILE}`); continue; }
      if (!sums.includes(`${p.sha256}  ${p.file}\n`)) errors.push(`${where}: not in ${SUMS_FILE}`);
      const x = join(work, p.file);
      extract(tgz, x);
      const files = walk(x);
      const pkg = readJson(join(x, 'package.json'));
      const own = files.filter((f) => !f.startsWith('node_modules/'));
      if (pkg.license !== 'MIT') errors.push(`${where}: package.json license is ${pkg.license}`);
      if (pkg.private !== true) errors.push(`${where}: package.json must stay private (publishing is the owner's decision)`);
      if (!files.includes('LICENSE')) errors.push(`${where}: LICENSE missing`);
      else {
        const text = readFileSync(join(x, 'LICENSE'), 'utf8');
        if (text !== mitText) errors.push(`${where}: LICENSE is not the full MIT License text of LICENSE-MIT`);
        if (!copyright || !text.includes(copyright)) errors.push(`${where}: LICENSE has no copyright line`);
      }
      for (const dep of Object.keys({ ...pkg.dependencies, ...pkg.peerDependencies, ...pkg.optionalDependencies })) {
        if (polyform.has(dep)) errors.push(`${where}: depends on the PolyForm Noncommercial package ${dep}`);
      }
      // Every file, bundled dependencies included, and every file embedded in a starter snapshot (ADR-032 DEC (11),
      // ADR-053 DEC (6)). Messages name the file and the kind of material, never the matched text.
      for (const f of files) {
        const content = readFileSync(join(x, f));
        for (const why of forbiddenReasons(f, content, { polyformNames, fingerprints })) errors.push(`${where}: forbidden file ${f}: ${why} (ADR-032 DEC (11), ADR-053 DEC (6))`);
        const embedded = f.endsWith('.json') && !content.includes(0) ? snapshotFiles(content.toString('utf8')) : null;
        for (const e of embedded ?? []) {
          for (const why of forbiddenReasons(e.path, e.buf, { polyformNames, fingerprints })) errors.push(`${where}: forbidden file ${f} > ${e.path}: ${why} (ADR-032 DEC (11), ADR-053 DEC (6))`);
        }
      }
      for (const f of own) {
        const content = readFileSync(join(x, f));
        if (content.includes(0)) continue;
        const text = content.toString('utf8');
        if (EMAIL.test(text)) errors.push(`${where}: ${f} contains an e-mail address`);
        for (const r of SECRET_RULES) if (r.re.test(text)) errors.push(`${where}: ${f} matches the secret rule "${r.name}" (text not printed)`);
      }
      for (const b of p.bundled ?? []) {
        const base = `node_modules/${b.alias}/`;
        if (!files.includes(`${base}package.json`)) { errors.push(`${where}: bundled ${b.alias} missing`); continue; }
        const dm = readJson(join(x, base, 'package.json'));
        if (dm.name !== b.name || dm.version !== b.version) errors.push(`${where}: bundled ${b.alias} is ${dm.name}@${dm.version}, expected ${b.name}@${b.version}`);
        if (!files.some((f) => f.startsWith(base) && /^licen[cs]e/i.test(f.slice(base.length)))) errors.push(`${where}: bundled ${b.alias} has no license file`);
        const notices = files.includes('THIRD_PARTY_NOTICES.md') ? readFileSync(join(x, 'THIRD_PARTY_NOTICES.md'), 'utf8') : '';
        if (!notices.includes(`\`${b.alias}\` = ${b.name}@${b.version}`)) errors.push(`${where}: THIRD_PARTY_NOTICES.md does not list ${b.alias}`);
        if (!(pkg.bundleDependencies ?? []).includes(b.alias)) errors.push(`${where}: ${b.alias} is not in bundleDependencies`);
      }
      results.push({ file: p.file, name: p.name, sha256: p.sha256, files: files.length, ownFiles: own.length, bundled: (p.bundled ?? []).map((b) => `${b.alias}=${b.name}@${b.version}`) });
    }
    for (const f of readdirSync(dir).filter((f) => f.endsWith('.tgz'))) {
      if (!(manifest.packages ?? []).some((p) => p.file === f)) errors.push(`${f}: tarball not listed in ${MANIFEST_FILE}`);
    }
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  return { ok: errors.length === 0, errors, packages: results };
}


// -------------------------------------------------------------------------------------------------- consumer apps

/**
 * The dependencies an app adds to use the distribution: every KataStudio package as a `file:` dependency of the
 * vendored tarball, and an override `$<name>` for each, so that a package's own dependency on another KataStudio
 * package (e.g. analyzer-ts -> analyzer-core "0.0.0") is the vendored tarball, never a registry lookup of that name.
 */
export function consumerWiring(manifest, vendorDir = VENDOR_DIR) {
  const dependencies = {};
  const overrides = {};
  for (const p of manifest.packages) {
    dependencies[p.name] = `file:${vendorDir}/${p.file}`;
    overrides[p.name] = `$${p.name}`;
  }
  return { dependencies, overrides };
}

/** Scope of the KataStudio package names (provisional, ADR-051). */
export const DIST_SCOPE = '@katastudio/';
const DEP_SECTIONS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'];

/**
 * check-lock: every KataStudio package an app installs must come from its vendored tarball, never from a registry.
 * `overrides` cannot enforce this (npm resolves `$<name>` only when the name is a direct dependency, and otherwise
 * fetches the name from the registry; measured by verify-scope), so the lockfile itself is checked.
 */
export function checkAppLock({ app, manifest = null, vendorDir = VENDOR_DIR }) {
  const errors = [];
  const names = new Set((manifest?.packages ?? []).map((p) => p.name));
  const ours = (name) => typeof name === 'string' && (name.startsWith(DIST_SCOPE) || names.has(name));
  const integrityOf = new Map((manifest?.packages ?? []).map((p) => [p.file, p.integrity]));
  const vendored = (spec) => typeof spec === 'string' && spec.startsWith(`file:${vendorDir}/`) && spec.endsWith('.tgz') && !spec.slice(`file:${vendorDir}/`.length).includes('/');
  const pkgPath = join(app, 'package.json');
  const lockPath = join(app, 'package-lock.json');
  if (!existsSync(pkgPath)) fail(`${pkgPath} not found`);
  if (!existsSync(lockPath)) fail(`${lockPath} not found: the app has no lockfile`);
  const pkg = readJson(pkgPath);
  const lock = readJson(lockPath);
  if (![2, 3].includes(lock.lockfileVersion) || typeof lock.packages !== 'object') fail('package-lock.json: lockfileVersion 2 or 3 with "packages" is required');
  const direct = new Map();
  for (const section of DEP_SECTIONS) {
    for (const [name, spec] of Object.entries(pkg[section] ?? {})) {
      const aliasOf = /^npm:((?:@[^/]+\/)?[^@]+)/.exec(String(spec))?.[1];
      if (ours(name) || ours(aliasOf)) {
        if (!vendored(spec)) errors.push(`package.json ${section}.${name}: "${spec}" is not a file:${vendorDir}/*.tgz dependency`);
        direct.set(name, spec);
      }
    }
  }
  const checked = [];
  for (const [key, entry] of Object.entries(lock.packages)) {
    if (key === '') continue;
    const at = key.lastIndexOf('node_modules/');
    if (at < 0) continue; // a link target or workspace folder; its node_modules/ entry is checked instead
    const installedAs = key.slice(at + 'node_modules/'.length);
    const name = entry.name ?? installedAs;
    if (!ours(name) && !ours(installedAs)) continue;
    checked.push(key);
    if (entry.link) { errors.push(`${key}: a link to ${entry.resolved}, not a vendored tarball`); continue; }
    if (!vendored(entry.resolved)) { errors.push(`${key}: locked to ${entry.resolved ?? '(no resolved)'}, not file:${vendorDir}/*.tgz`); continue; }
    if (!entry.integrity) errors.push(`${key}: no integrity in the lockfile`);
    const file = entry.resolved.slice(`file:${vendorDir}/`.length);
    if (manifest && integrityOf.get(file) !== entry.integrity) errors.push(`${key}: integrity differs from ${MANIFEST_FILE} (${file})`);
    if (!direct.has(installedAs) && !direct.has(name)) errors.push(`${key}: ${name} is not a direct dependency of the app (name it as file:${vendorDir}/${file})`);
  }
  return { app: '.', checked, ok: errors.length === 0, errors };
}

/** The distribution manifest of a pack output directory; a missing one is an explicit error, never an empty set. */
export function readDistribution(distDir) {
  const p = join(distDir, MANIFEST_FILE);
  if (!existsSync(p)) fail(`${MANIFEST_FILE} not found in ${distDir}: run \`node scripts/pack-distribution.mjs pack\` first`);
  const m = readJson(p);
  if (!Array.isArray(m.packages) || m.packages.length === 0) fail(`${MANIFEST_FILE} lists no package`);
  for (const pk of m.packages) if (!existsSync(join(distDir, pk.file))) fail(`${pk.file} is listed in ${MANIFEST_FILE} but missing`);
  return m;
}

function vendor(distDir, app) {
  const manifest = readDistribution(distDir);
  const v = join(app, VENDOR_DIR);
  mkdirSync(v, { recursive: true });
  for (const p of manifest.packages) cpSync(join(distDir, p.file), join(v, p.file));
  return manifest;
}

const npmEnv = (extra = {}) => {
  // A clean, minimal environment: no npm_config_* of the caller (a parent `npm run` would leak its own settings),
  // nothing credential-like. PATH and HOME are needed by npm and node.
  const env = {};
  for (const k of ['PATH', 'HOME', 'TMPDIR', 'TEMP', 'TMP', 'SystemRoot', 'LANG']) if (process.env[k] !== undefined) env[k] = process.env[k];
  return { ...env, npm_config_update_notifier: 'false', npm_config_fund: 'false', npm_config_audit: 'false', ...extra };
};

/**
 * A local registry that records each request (method and path only). It serves one third-party package `kata`
 * (version 9.9.9, bin `kata`, prints THIRD-PARTY) standing in for the unscoped npm package of that name, and answers
 * 404 to everything else.
 */
export async function startRecorder(work) {
  const pkgDir = join(work, 'third-party-kata', 'package');
  mkdirSync(pkgDir, { recursive: true });
  writeJson(join(pkgDir, 'package.json'), { name: 'kata', version: '9.9.9', bin: { kata: 'bin.js' } });
  writeFileSync(join(pkgDir, 'bin.js'), '#!/usr/bin/env node\nconsole.log("THIRD-PARTY kata");\n');
  const tgzPath = join(work, 'third-party-kata', 'kata-9.9.9.tgz');
  runOk('tar', ['-czf', tgzPath, '-C', dirname(pkgDir), 'package']);
  const tgz = readFileSync(tgzPath);
  const requests = [];
  let base = '';
  const server = createServer((req, res) => {
    requests.push(`${req.method} ${req.url}`);
    if (req.url === '/kata') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        name: 'kata', 'dist-tags': { latest: '9.9.9' },
        versions: { '9.9.9': { name: 'kata', version: '9.9.9', bin: { kata: 'bin.js' }, dist: { tarball: `${base}kata/-/kata-9.9.9.tgz`, integrity: sriSha512(tgz), shasum: createHash('sha1').update(tgz).digest('hex') } } },
      }));
    } else if (req.url === '/kata/-/kata-9.9.9.tgz') {
      res.writeHead(200, { 'content-type': 'application/octet-stream' });
      res.end(tgz);
    } else {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end('{"error":"not found"}');
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  base = `http://127.0.0.1:${port}/`;
  return { url: base, requests, close: () => new Promise((r) => server.close(r)) };
}

function runAsync(cmd, args, opts) {
  return new Promise((res) => {
    const child = spawn(cmd, args, { ...opts, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('close', (status) => res({ status, stdout, stderr }));
  });
}

function binTarget(app, name) {
  const link = join(app, 'node_modules', '.bin', name);
  if (!existsSync(link)) return null;
  const real = realpathSync(link);
  const top = realpathSync(app);
  // node_modules/<pkg>/bin/tsc -> the nearest package.json above it
  let d = dirname(real);
  while (d.startsWith(top) && d !== top && !existsSync(join(d, 'package.json'))) d = dirname(d);
  const m = readJson(join(d, 'package.json'));
  return { link: posixRel(top, real), package: m.name, version: m.version };
}

const PROBE = `// Loads every analyzer from the distribution, reports which typescript each one gets, and analyzes a project.
import { createRequire } from 'node:module';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { relative } from 'node:path';
const out = { engines: {}, analysis: null };
for (const name of ['@katastudio/analyzer-ts', '@katastudio/analyzer-db', '@katastudio/analyzer-python']) {
  const entry = fileURLToPath(import.meta.resolve(name));
  const req = createRequire(entry);
  const ts = req('ts6');
  out.engines[name] = { version: ts.version, from: relative(process.cwd(), realpathSync(req.resolve('ts6'))).split('\\\\').join('/') };
}
const { extractImports, ENGINE_VERSION } = await import('@katastudio/analyzer-ts');
const r = extractImports('fixture');
out.analysis = { engineVersion: ENGINE_VERSION, files: r.files.length, edges: r.edges.length };
console.log(JSON.stringify(out));
`;

function writeFixtureProject(dir) {
  mkdirSync(join(dir, 'src'), { recursive: true });
  writeJson(join(dir, 'tsconfig.json'), { compilerOptions: { strict: true, module: 'nodenext', moduleResolution: 'nodenext', target: 'es2024', noEmit: true }, include: ['src'] });
  writeFileSync(join(dir, 'src', 'a.ts'), "import { b } from './b.js';\nexport const a = b + 1;\n");
  writeFileSync(join(dir, 'src', 'b.ts'), 'export const b = 1;\n');
}

function lockExcerpt(path, re) {
  const lock = readJson(path);
  return Object.fromEntries(Object.entries(lock.packages).filter(([k]) => re.test(k))
    .map(([k, v]) => [k, { version: v.version, resolved: v.resolved ?? null, inBundle: v.inBundle ?? false, integrity: v.integrity ?? null }]));
}

function cleanCi(app, env, extraArgs = []) {
  rmSync(join(app, 'node_modules'), { recursive: true, force: true });
  return run('npm', ['ci', '--ignore-scripts', '--no-audit', '--no-fund', ...extraArgs], { cwd: app, env });
}

export function verifyApp({ dir, runs = 3, keep = false }) {
  const manifest = readDistribution(dir);
  const work = mkdtempSync(join(tmpdir(), 'kata-dist-app-'));
  const app = join(work, 'app');
  const cache = join(work, 'npm-cache');
  const env = npmEnv({ npm_config_cache: cache });
  const report = { scenario: 'ts7-app (E32-13-AT04)', workDir: keep ? work : '(removed)', runs: [], offline: null, negative: {}, ok: false, errors: [] };
  try {
    mkdirSync(app, { recursive: true });
    vendor(dir, app);
    const analyzers = manifest.packages.filter((p) => /analyzer|graph-contract/.test(p.name));
    const wiring = consumerWiring({ packages: analyzers });
    writeJson(join(app, 'package.json'), {
      name: 'kata-dist-ts7-app', version: '0.0.0', private: true, type: 'module',
      scripts: { 'tsc-version': 'tsc --version', probe: 'node probe.mjs' },
      dependencies: wiring.dependencies,
      devDependencies: { typescript: '7.0.2' },
      overrides: { typescript: '$typescript', ...wiring.overrides },
    });
    writeFileSync(join(app, 'probe.mjs'), PROBE);
    writeFixtureProject(join(app, 'fixture'));
    const lockRun = run('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: app, env });
    if (lockRun.status !== 0) fail(`lockfile generation failed:\n${tail(lockRun.stderr)}`);
    report.lockfile = lockExcerpt(join(app, 'package-lock.json'), /node_modules\/(@katastudio\/[^/]+|typescript|ts6)$/);
    report.checkLock = checkAppLock({ app, manifest });
    for (const e of report.checkLock.errors) report.errors.push(`check-lock: ${e}`);
    for (let i = 1; i <= runs; i++) {
      const ci = cleanCi(app, env);
      const entry = { run: i, npmCi: ci.status };
      if (ci.status !== 0) { report.errors.push(`run ${i}: npm ci failed:\n${tail(ci.stderr)}`); report.runs.push(entry); continue; }
      entry.binTsc = binTarget(app, 'tsc');
      entry.scriptTsc = run('npm', ['run', '-s', 'tsc-version'], { cwd: app, env }).stdout.trim();
      const probe = run('npm', ['run', '-s', 'probe'], { cwd: app, env });
      entry.probe = probe.status === 0 ? JSON.parse(probe.stdout.trim().split('\n').pop()) : { error: tail(probe.stderr) };
      entry.hoistedTs6 = existsSync(join(app, 'node_modules', 'ts6'));
      if (entry.binTsc?.package !== 'typescript' || entry.binTsc?.version !== '7.0.2') report.errors.push(`run ${i}: node_modules/.bin/tsc is ${JSON.stringify(entry.binTsc)}, expected typescript 7.0.2`);
      if (!/\b7\.0\.2\b/.test(entry.scriptTsc)) report.errors.push(`run ${i}: a script's bare tsc printed ${JSON.stringify(entry.scriptTsc)}`);
      if (entry.hoistedTs6) report.errors.push(`run ${i}: ts6 was hoisted to node_modules/ts6 (not bundled)`);
      for (const [name, e] of Object.entries(entry.probe.engines ?? {})) {
        if (e.version !== '6.0.3') report.errors.push(`run ${i}: ${name} loads typescript ${e.version}`);
        if (!e.from.startsWith(`node_modules/${name}/node_modules/ts6/`)) report.errors.push(`run ${i}: ${name} loads ts6 from ${e.from}, not its bundled copy`);
      }
      if (!entry.probe.engines) report.errors.push(`run ${i}: probe failed: ${entry.probe.error}`);
      else if (!entry.probe.analysis || !(entry.probe.analysis.edges >= 1)) report.errors.push(`run ${i}: the analyzer found no edge in the fixture (${JSON.stringify(entry.probe.analysis)})`);
      report.runs.push(entry);
    }
    // Edge: offline install from the populated cache; the KataStudio packages come from vendor/ only.
    const off = cleanCi(app, env, ['--offline']);
    report.offline = { npmCi: off.status, binTsc: off.status === 0 ? binTarget(app, 'tsc') : null };
    if (off.status !== 0) report.errors.push(`npm ci --offline failed:\n${tail(off.stderr)}`);
    // Failure: a missing tarball and a changed tarball must stop the install with an explicit error. Measured with a
    // fresh npm cache: npm's cache is content-addressed by the lockfile's integrity, so with a warm cache npm ci
    // installs the locked bytes from the cache without reading vendor/ (recorded below as an observation).
    const victim = join(app, VENDOR_DIR, analyzers.find((p) => p.name === '@katastudio/analyzer-ts').file);
    const original = readFileSync(victim);
    const fresh = (n) => npmEnv({ npm_config_cache: join(work, `npm-cache-${n}`) });
    rmSync(victim);
    const missingWarm = cleanCi(app, env, ['--offline']);
    report.negative.missingTarballWarmCache = { npmCi: missingWarm.status, message: firstNpmError(missingWarm.stderr), note: 'observation, not a pass condition: npm ci did not fail (npm\'s cache is keyed by the locked integrity)' };
    const missing = cleanCi(app, fresh('missing'));
    report.negative.missingTarball = { npmCi: missing.status, message: firstNpmError(missing.stderr) };
    if (missing.status === 0) report.errors.push('npm ci succeeded with a missing tarball (fresh cache)');
    else if (!/ENOENT|no such file/i.test(missing.stderr)) report.errors.push('a missing tarball failed without naming the missing file');
    writeFileSync(victim, Buffer.concat([original, Buffer.from('x')]));
    const changedWarm = cleanCi(app, env, ['--offline']);
    report.negative.changedTarballWarmCache = { npmCi: changedWarm.status, message: firstNpmError(changedWarm.stderr), note: 'observation, not a pass condition: npm ci did not fail (npm\'s cache is keyed by the locked integrity)' };
    const changed = cleanCi(app, fresh('changed'));
    report.negative.changedTarball = { npmCi: changed.status, message: firstNpmError(changed.stderr) };
    if (changed.status === 0) report.errors.push('npm ci succeeded with a changed tarball (fresh cache)');
    else if (!/EINTEGRITY|integrity/i.test(changed.stderr)) report.errors.push('a changed tarball failed without an integrity error');
    writeFileSync(victim, original);
  } catch (e) {
    report.errors.push(String(e.message ?? e));
  } finally {
    if (!keep) rmSync(work, { recursive: true, force: true });
  }
  report.ok = report.errors.length === 0;
  return report;
}

function firstNpmError(stderr) {
  return String(stderr ?? '').split('\n').filter((l) => /npm (error|ERR!)/.test(l)).slice(0, 3).map((l) => l.replace(/\/\S*kata-dist-[^/\s]+/g, '<work>')).join(' | ');
}

function trackedStarterFiles(root) {
  const r = runOk('git', ['ls-files', '-z', 'packages/starter'], { cwd: root });
  return r.stdout.split('\0').filter(Boolean);
}

export async function verifyStarter({ dir, keep = false, root = REPO_ROOT }) {
  const work = mkdtempSync(join(tmpdir(), 'kata-dist-starter-'));
  const app = join(work, 'app');
  const env = npmEnv({ npm_config_cache: join(work, 'npm-cache') });
  const report = { scenario: 'starter (E32-13-AT01, AT02)', workDir: keep ? work : '(removed)', ok: false, errors: [] };
  let recorder;
  try {
    for (const f of trackedStarterFiles(root)) {
      const to = join(app, relative('packages/starter', f));
      mkdirSync(dirname(to), { recursive: true });
      cpSync(join(root, f), to);
    }
    const manifest = vendor(dir, app);
    const cliPkgs = manifest.packages.filter((p) => ['@katastudio/cli', '@katastudio/module-engine'].includes(p.name));
    const wiring = consumerWiring({ packages: cliPkgs });
    const pkg = readJson(join(app, 'package.json'));
    pkg.devDependencies = { ...pkg.devDependencies, ...wiring.dependencies };
    pkg.overrides = { ...pkg.overrides, ...wiring.overrides };
    pkg.scripts = { ...pkg.scripts, kata: 'kata' };
    writeJson(join(app, 'package.json'), pkg);
    const lockRun = run('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: app, env });
    if (lockRun.status !== 0) fail(`lockfile update failed:\n${tail(lockRun.stderr)}`);
    report.lockfile = lockExcerpt(join(app, 'package-lock.json'), /node_modules\/@katastudio\/[^/]+$/);
    report.checkLock = checkAppLock({ app, manifest });
    for (const e of report.checkLock.errors) report.errors.push(`check-lock: ${e}`);
    const ci = cleanCi(app, env);
    report.npmCi = ci.status;
    if (ci.status !== 0) fail(`npm ci failed:\n${tail(ci.stderr)}`);
    const links = [];
    for (const name of ['cli', 'module-engine']) {
      const p = join(app, 'node_modules', '@katastudio', name);
      links.push({ path: `node_modules/@katastudio/${name}`, symlink: statSyncL(p) });
    }
    report.katastudioPackages = links;
    if (links.some((l) => l.symlink !== false)) report.errors.push('a KataStudio package is a symlink (workspace link), not an installed tarball');
    const tc = run('npm', ['run', 'typecheck'], { cwd: app, env });
    report.typecheck = tc.status;
    if (tc.status !== 0) report.errors.push(`npm run typecheck failed:\n${tail(tc.stdout + tc.stderr)}`);

    // AT02: npm's registry is a recorder that answers 404, and a decoy `kata` comes first on PATH.
    recorder = await startRecorder(work);
    const decoyDir = join(work, 'decoy-bin');
    mkdirSync(decoyDir);
    const decoy = join(decoyDir, 'kata');
    writeFileSync(decoy, '#!/bin/sh\necho "DECOY third-party kata"\nexit 42\n');
    chmodSync(decoy, 0o755);
    const trapEnv = npmEnv({ npm_config_cache: join(work, 'npm-cache-trap'), npm_config_registry: recorder.url, PATH: `${decoyDir}${process.platform === 'win32' ? ';' : ':'}${process.env.PATH}` });
    const viaScript = await runAsync('npm', ['run', '-s', 'kata', '--', 'list', '--json'], { cwd: app, env: trapEnv });
    const viaNpx = await runAsync('npx', ['--no', 'kata', 'list', '--json'], { cwd: app, env: trapEnv });
    report.kataListViaScript = summarizeList(viaScript);
    report.kataListViaNpxNo = summarizeList(viaNpx);
    report.kataBin = binTarget(app, 'kata');
    report.registryRequestsDuringLocalRuns = [...recorder.requests];
    for (const [k, r] of [['npm run kata', viaScript], ['npx --no kata', viaNpx]]) {
      const s = summarizeList(r);
      if (r.status !== 0 || s.command !== 'list' || s.status !== 'ok' || !s.modules?.length) report.errors.push(`${k} -- list --json failed (exit ${r.status}, status ${s.status}): ${tail(r.stderr, 5)}`);
      if (/DECOY/.test(r.stdout + r.stderr)) report.errors.push(`${k} ran the decoy kata from PATH`);
      if (/THIRD-PARTY/.test(r.stdout + r.stderr)) report.errors.push(`${k} ran the third-party kata from the registry`);
    }
    if (report.kataBin?.package !== '@katastudio/cli') report.errors.push(`node_modules/.bin/kata is ${JSON.stringify(report.kataBin)}`);
    if (recorder.requests.length) report.errors.push(`the registry was asked during local runs: ${recorder.requests.join(', ')}`);
    // Negative control: where no local kata is installed, `npx --no` refuses and `npx --yes` would ask the registry.
    const empty = join(work, 'empty');
    mkdirSync(empty);
    writeJson(join(empty, 'package.json'), { name: 'empty', version: '0.0.0', private: true });
    const before = recorder.requests.length;
    // `list --json`, not `--version`: npx reads a trailing --version as its own option and prints npm's version.
    const noLocalNo = await runAsync('npx', ['--no', 'kata', 'list', '--json'], { cwd: empty, env: trapEnv });
    const afterNo = recorder.requests.slice(before);
    const noLocalYes = await runAsync('npx', ['--yes', 'kata', 'list', '--json'], { cwd: empty, env: trapEnv });
    const afterYes = recorder.requests.slice(before + afterNo.length);
    report.negativeControl = {
      npxNoWithoutLocal: { exit: noLocalNo.status, decoyRan: /DECOY/.test(noLocalNo.stdout), thirdPartyRan: /THIRD-PARTY/.test(noLocalNo.stdout), registryRequests: afterNo, message: firstNpmError(noLocalNo.stderr) },
      npxYesWithoutLocal: { exit: noLocalYes.status, decoyRan: /DECOY/.test(noLocalYes.stdout), thirdPartyRan: /THIRD-PARTY/.test(noLocalYes.stdout), registryRequests: afterYes, message: firstNpmError(noLocalYes.stderr) },
    };
  } catch (e) {
    report.errors.push(String(e.message ?? e));
  } finally {
    if (recorder) await recorder.close();
    if (!keep) rmSync(work, { recursive: true, force: true });
  }
  report.ok = report.errors.length === 0;
  return report;
}

/**
 * A local registry that serves a third-party package under a KataStudio name (`@katastudio/module-engine@0.0.0`,
 * marked THIRD-PARTY), standing in for someone registering the unclaimed scope (ADR-051 FIND). Records each request.
 */
const UPSTREAM_REGISTRY = 'https://registry.npmjs.org';

async function startSameNameRegistry(work, name = '@katastudio/module-engine', version = '0.0.0') {
  const pkgDir = join(work, 'same-name', 'package');
  mkdirSync(pkgDir, { recursive: true });
  writeJson(join(pkgDir, 'package.json'), { name, version, description: 'THIRD-PARTY same-name package', main: 'index.js' });
  writeFileSync(join(pkgDir, 'index.js'), 'export const thirdParty = true;\n');
  const tgzPath = join(work, 'same-name', 'same-name.tgz');
  runOk('tar', ['-czf', tgzPath, '-C', dirname(pkgDir), 'package']);
  const tgz = readFileSync(tgzPath);
  const requests = [];
  let base = '';
  const server = createServer((req, res) => {
    const path = decodeURIComponent(req.url ?? '');
    requests.push(`${req.method} ${path}`);
    if (path === `/${name}`) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        name, 'dist-tags': { latest: version },
        versions: { [version]: { name, version, main: 'index.js', dist: { tarball: `${base}same-name.tgz`, integrity: sriSha512(tgz), shasum: createHash('sha1').update(tgz).digest('hex') } } },
      }));
    } else if (path === '/same-name.tgz') {
      res.writeHead(200, { 'content-type': 'application/octet-stream' });
      res.end(tgz);
    } else if (req.method === 'GET' && !path.startsWith(`/${DIST_SCOPE}`)) {
      // third-party dependencies of the CLI (zod, ...) come from the public registry, as in a real app; npm sends
      // their tarball requests here too (replace-registry-host). Read-only GETs, no credentials.
      globalThis.fetch(`${UPSTREAM_REGISTRY}${req.url}`, { headers: { accept: req.headers.accept ?? '*/*' } }).then(async (up) => {
        const body = Buffer.from(await up.arrayBuffer());
        res.writeHead(up.status, { 'content-type': up.headers.get('content-type') ?? 'application/octet-stream' });
        res.end(body);
      }, () => { res.writeHead(502); res.end(); });
    } else {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end('{"error":"not found"}');
    }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  return { url: base, requests, close: () => new Promise((r) => server.close(r)) };
}

/** verify-scope: does `overrides` keep a same-named registry package out, and does check-lock catch it? */
export async function verifyScope({ dir, keep = false }) {
  const manifest = readDistribution(dir);
  const work = mkdtempSync(join(tmpdir(), 'kata-dist-scope-'));
  const report = { scenario: 'same-name registry package (ADR-053 (3))', workDir: keep ? work : '(removed)', cases: {}, ok: false, errors: [] };
  let registry;
  try {
    const cli = manifest.packages.filter((p) => ['@katastudio/cli', '@katastudio/module-engine'].includes(p.name));
    if (cli.length !== 2) fail(`${MANIFEST_FILE} must list @katastudio/cli and @katastudio/module-engine`);
    registry = await startSameNameRegistry(work);
    const wiring = consumerWiring({ packages: cli });
    const apps = {
      // only the CLI is a direct dependency; overrides name both (what ADR-053 (3) first called a safety net)
      overridesWithoutDirect: { devDependencies: { '@katastudio/cli': wiring.dependencies['@katastudio/cli'] }, overrides: wiring.overrides },
      // every KataStudio package is a direct file: dependency (the documented wiring)
      directDependencies: { devDependencies: wiring.dependencies, overrides: wiring.overrides },
    };
    for (const [key, deps] of Object.entries(apps)) {
      const app = join(work, key);
      mkdirSync(app, { recursive: true });
      vendor(dir, app);
      writeJson(join(app, 'package.json'), { name: `kata-dist-scope-${key.toLowerCase()}`, version: '0.0.0', private: true, ...deps });
      const before = registry.requests.length;
      const env = npmEnv({ npm_config_cache: join(work, `npm-cache-${key}`), npm_config_registry: registry.url });
      const inst = await runAsync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: app, env });
      const installed = join(app, 'node_modules', '@katastudio', 'module-engine', 'package.json');
      const c = { npmInstall: inst.status, message: firstNpmError(inst.stderr), katastudioRegistryRequests: registry.requests.slice(before).filter((r) => r.includes(DIST_SCOPE)) };
      if (existsSync(join(app, 'package-lock.json'))) {
        const ex = lockExcerpt(join(app, 'package-lock.json'), /node_modules\/@katastudio\/module-engine$/);
        c.moduleEngineLocked = Object.fromEntries(Object.entries(ex).map(([k, v]) => [k, { ...v, resolved: v.resolved?.replace(registry.url, '<registry>/') ?? null }]));
        c.checkLock = checkAppLock({ app, manifest });
      }
      c.thirdPartyInstalled = existsSync(installed) && /THIRD-PARTY/.test(readFileSync(installed, 'utf8'));
      report.cases[key] = c;
    }
    const a = report.cases.overridesWithoutDirect;
    const b = report.cases.directDependencies;
    if (a.npmInstall === 0 && a.checkLock?.ok !== false) report.errors.push('check-lock accepted a lockfile that takes @katastudio/module-engine from the registry');
    if (a.npmInstall === 0 && !a.checkLock?.errors.some((e) => e.includes('@katastudio/module-engine'))) report.errors.push('check-lock did not name @katastudio/module-engine');
    if (b.npmInstall !== 0) report.errors.push(`npm install with direct file: dependencies failed: ${b.message}`);
    if (b.checkLock?.ok !== true) report.errors.push(`check-lock rejected the documented wiring: ${JSON.stringify(b.checkLock?.errors)}`);
    if (b.thirdPartyInstalled) report.errors.push('the third-party package was installed although every KataStudio package is a direct dependency');
    if (b.katastudioRegistryRequests.length) report.errors.push(`the registry was asked for a KataStudio name: ${b.katastudioRegistryRequests.join(', ')}`);
  } catch (e) {
    report.errors.push(String(e.message ?? e));
  } finally {
    if (registry) await registry.close();
    if (!keep) rmSync(work, { recursive: true, force: true });
  }
  report.ok = report.errors.length === 0;
  return report;
}

function statSyncL(p) {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return 'missing';
  }
}

function summarizeList(r) {
  let json = null;
  try { json = JSON.parse(r.stdout); } catch { /* not JSON */ }
  const modules = json?.data?.modules ?? null;
  return { exit: r.status, json: json !== null, command: json?.command ?? null, status: json?.status ?? null, lock: json?.data?.lock ?? null, modules: Array.isArray(modules) ? modules.map((m) => m.name) : null, stdoutBytes: r.stdout.length };
}

// ------------------------------------------------------------------------------------------------------------- CLI

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const opts = { command, positional: [], out: join(REPO_ROOT, 'dist-pack'), root: REPO_ROOT, bundle: true, runs: 3, keep: false, report: null, dist: null };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === '--out') opts.out = resolve(rest[++i] ?? fail('--out needs a directory'));
    else if (a === '--no-bundle') opts.bundle = false;
    else if (a === '--root') opts.root = resolve(rest[++i] ?? fail('--root needs a directory'));
    else if (a === '--runs') opts.runs = Number(rest[++i]);
    else if (a === '--keep') opts.keep = true;
    else if (a === '--dist') opts.dist = resolve(rest[++i] ?? fail('--dist needs a directory'));
    else if (a === '--report') opts.report = resolve(rest[++i] ?? fail('--report needs a file'));
    else if (a.startsWith('--')) fail(`unknown option ${a}`);
    else opts.positional.push(resolve(a));
  }
  if (!Number.isInteger(opts.runs) || opts.runs < 1) fail('--runs must be a positive integer');
  return opts;
}

async function main(argv) {
  const o = parseArgs(argv);
  let result;
  if (o.command === 'pack') result = pack({ out: o.out, bundle: o.bundle, root: o.root });
  else if (o.command === 'check') result = check({ dir: o.positional[0] ?? o.out, root: o.root });
  else if (o.command === 'verify-app') result = verifyApp({ dir: o.positional[0] ?? o.out, runs: o.runs, keep: o.keep });
  else if (o.command === 'verify-starter') result = await verifyStarter({ dir: o.positional[0] ?? o.out, keep: o.keep, root: o.root });
  else if (o.command === 'verify-scope') result = await verifyScope({ dir: o.positional[0] ?? o.out, keep: o.keep });
  else if (o.command === 'check-lock') {
    if (!o.positional[0]) fail('check-lock needs the app directory');
    result = checkAppLock({ app: o.positional[0], manifest: o.dist ? readDistribution(o.dist) : null });
  }
  else {
    console.error('usage: node scripts/pack-distribution.mjs <pack|check|verify-app|verify-starter|verify-scope|check-lock> [dir] [--out <dir>] [--dist <dir>] [--root <repo>] [--no-bundle] [--runs N] [--keep] [--report <file>]');
    return 2;
  }
  const text = `${JSON.stringify(result, null, 2)}\n`;
  process.stdout.write(text);
  if (o.report) { mkdirSync(dirname(o.report), { recursive: true }); writeFileSync(o.report, text); }
  if (result.ok === false) {
    for (const e of result.errors) console.error(`pack-distribution: ${e}`);
    return 1;
  }
  return 0;
}

if (import.meta.main) {
  main(process.argv.slice(2)).then((code) => { process.exitCode = code; }, (e) => {
    console.error(`pack-distribution: ${e.message ?? e}`);
    process.exitCode = e.name === 'DistributionError' ? 1 : 2;
  });
}
