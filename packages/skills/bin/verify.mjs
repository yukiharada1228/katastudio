#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Verifies a @katastudio/skills distribution against its manifest.json (E12-03). Plain Node (no build step, no
// dependencies) so that generated apps can run it in their own CI; it must not import anything outside this package.
//
//   node bin/verify.mjs [--dir <skills package dir>] [--expect-commit <40-hex sha>] [--json]
//
// Checks (each failure is reported with a code and the Skill ID or file path; secret matches are never printed):
//   - manifest.json exists, parses and has the expected shape
//   - the Skill ID set on disk equals the ID set in the manifest (missing / unexpected Skills), no duplicate IDs
//   - every listed file exists with the recorded sha256 and size; no unlisted files; LICENSE and NOTICE present
//   - SKILL.md front matter: name (Agent Skills naming rules, equal to the directory) and description (1-1024 chars)
//   - relative links in SKILL.md point to files in the same Skill; every references/*.md cites a source URL
//   - no symlinks, special files, executable files or unsafe paths (traversal, absolute, backslash, control chars)
//   - no file contains something that looks like a credential
// Exit status: 0 ok, 1 verification failed, 2 usage error.
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SHA1_RE = /^[0-9a-f]{40}$/;
const SHA256_RE = /^[0-9a-f]{64}$/;
// https://agentskills.io/specification (retrieved 2026-12-09): name is 1-64 chars of a-z, 0-9 and hyphens, does not
// start or end with a hyphen, has no consecutive hyphens and matches the directory; description is 1-1024 chars.
const NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const NAME_MAX = 64;
const DESCRIPTION_MAX = 1024;
const SECRET_RULES = [
  { name: 'private key', re: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |ENCRYPTED )?PRIVATE KEY-----/ },
  { name: 'AWS access key id', re: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/ },
  { name: 'GitHub token', re: /\b(?:gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})\b/ },
  { name: 'Anthropic API key', re: /\bsk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: 'OpenAI API key', re: /\bsk-(?:proj-)?[A-Za-z0-9_-]{40,}/ },
  { name: 'Slack token', re: /\bxox[abposr]-[A-Za-z0-9-]{10,}/ },
  { name: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: 'npm token', re: /\bnpm_[A-Za-z0-9]{36}\b/ },
  { name: 'Stripe secret key', re: /\b[rs]k_live_[A-Za-z0-9]{20,}/ },
];
// directories at the top level of the package that are not part of the distribution and are not walked; the same
// names deeper in the tree (e.g. upstream/skills/x/node_modules) are walked and checked like any other directory
const SKIP_DIRS = new Set(['node_modules', '.git']);

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const nfc = (s) => s.normalize('NFC');
const isObj = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/** A manifest path is relative, forward-slashed, without empty, "." or ".." segments and without control characters. */
export function unsafePath(p) {
  if (typeof p !== 'string' || p === '') return 'empty path';
  if (p.startsWith('/') || /^[A-Za-z]:/.test(p)) return 'absolute path';
  if (p.includes('\\')) return 'backslash in path';
  if ([...p].some((c) => c.charCodeAt(0) < 0x20 || c.charCodeAt(0) === 0x7f)) return 'control character in path';
  if (p.split('/').some((s) => s === '' || s === '.' || s === '..')) return 'path traversal or empty segment';
  return null;
}

/** Minimal front matter reader: the block between the leading "---" lines, top-level "key: value" (plain, quoted or folded). */
export function frontMatter(text) {
  const t = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (!t.startsWith('---\n')) return null;
  const end = t.indexOf('\n---', 3);
  if (end < 0) return null;
  const lines = t.slice(4, end + 1).split('\n');
  const out = {};
  for (let i = 0; i < lines.length; i++) {
    const m = /^([A-Za-z0-9_-]+):(?:\s+(.*))?$/.exec(lines[i]);
    if (!m) continue;
    let v = (m[2] ?? '').trim();
    if (/^[>|][+-]?$/.test(v)) {
      const block = [];
      while (i + 1 < lines.length && (/^\s/.test(lines[i + 1]) || lines[i + 1] === '')) block.push(lines[++i].trim());
      v = block.join(v.startsWith('>') ? ' ' : '\n').trim();
    } else if (/^(["']).*\1$/.test(v) && v.length >= 2) {
      v = v.slice(1, -1);
    }
    if (!(m[1] in out)) out[m[1]] = v;
  }
  return out;
}

function validateManifestShape(m) {
  const errs = [];
  const file = (f, where) => {
    if (!isObj(f) || typeof f.path !== 'string' || typeof f.sha256 !== 'string' || !SHA256_RE.test(f.sha256) || !Number.isInteger(f.bytes) || f.bytes < 0)
      errs.push(`${where}: expected { path, sha256 (64 hex), bytes }`);
  };
  if (!isObj(m)) return ['manifest is not a JSON object'];
  if (m.schemaVersion !== 1) errs.push(`unsupported schemaVersion ${JSON.stringify(m.schemaVersion)} (expected 1)`);
  if (!isObj(m.upstream)) errs.push('upstream: missing');
  else {
    if (typeof m.upstream.repository !== 'string' || !m.upstream.repository) errs.push('upstream.repository: missing');
    if (typeof m.upstream.commit !== 'string' || !SHA1_RE.test(m.upstream.commit)) errs.push('upstream.commit: expected a 40-hex commit SHA');
    file(m.upstream.licenseFile, 'upstream.licenseFile');
    file(m.upstream.notice, 'upstream.notice');
  }
  if (!isObj(m.counts) || !['skills', 'files', 'bytes'].every((k) => Number.isInteger(m.counts[k]))) errs.push('counts: expected { skills, files, bytes }');
  if (!Array.isArray(m.skills)) errs.push('skills: expected an array');
  else
    m.skills.forEach((s, i) => {
      if (!isObj(s) || typeof s.skillId !== 'string' || typeof s.path !== 'string' || !Array.isArray(s.files)) errs.push(`skills[${i}]: expected { skillId, path, files[] }`);
      else s.files.forEach((f, j) => file(f, `skills[${i}].files[${j}]`));
    });
  return errs;
}

/** Walks dir with lstat; returns regular files (relative, "/"-separated) and reports symlinks / special files. */
function walk(root, rel, add, files) {
  for (const ent of readdirSync(join(root, rel), { withFileTypes: true })) {
    const r = rel ? `${rel}/${ent.name}` : ent.name;
    if (ent.isSymbolicLink()) add('SYMLINK', `${r}: symbolic links are not allowed`, { path: r });
    else if (ent.isDirectory()) {
      if (rel !== '' || !SKIP_DIRS.has(ent.name)) walk(root, r, add, files);
    } else if (ent.isFile()) files.push(r);
    else add('SPECIAL_FILE', `${r}: not a regular file`, { path: r });
  }
  return files;
}

/**
 * Verifies the skills package at `dir`. Returns { ok, errors: [{ code, message, skillId?, path? }], summary }.
 * Never throws for problems in the distribution; they are reported as errors.
 */
export function verify(dir, opts = {}) {
  const errors = [];
  const add = (code, message, extra = {}) => errors.push({ code, message, ...extra });
  const result = (summary) => ({ ok: errors.length === 0, errors, summary });

  const manifestPath = join(dir, 'manifest.json');
  if (!existsSync(manifestPath)) {
    add('MANIFEST_MISSING', 'manifest.json is missing');
    return result(null);
  }
  let m;
  try {
    m = JSON.parse(readFileSync(manifestPath, 'utf8'));
  } catch (e) {
    add('MANIFEST_INVALID', `manifest.json is not valid JSON (${e instanceof Error ? e.message : String(e)})`);
    return result(null);
  }
  const shape = validateManifestShape(m);
  if (shape.length) {
    for (const s of shape) add('MANIFEST_INVALID', `manifest.json: ${s}`);
    return result(null);
  }
  if (opts.expectCommit && m.upstream.commit !== opts.expectCommit)
    add('COMMIT_MISMATCH', `manifest is for upstream commit ${m.upstream.commit}, expected ${opts.expectCommit}`);

  // --- manifest-internal consistency: paths, duplicates, counts
  const listed = new Map(); // NFC path -> manifest file entry
  const listedFolded = new Map();
  const listFile = (f, owner) => {
    const bad = unsafePath(f.path);
    if (bad) return add('UNSAFE_PATH', `${JSON.stringify(f.path)}: ${bad}`, { path: f.path });
    if (owner && !f.path.startsWith(`${owner}/`)) return add('UNSAFE_PATH', `${f.path}: outside its Skill directory ${owner}`, { path: f.path });
    const key = nfc(f.path);
    if (listed.has(key)) return add('DUPLICATE_PATH', `${f.path}: listed more than once in the manifest`, { path: f.path });
    const folded = key.toLowerCase();
    if (listedFolded.has(folded)) add('DUPLICATE_PATH', `${f.path}: differs only in case from ${listedFolded.get(folded)} (collides on case-insensitive file systems)`, { path: f.path });
    listed.set(key, f);
    listedFolded.set(folded, f.path);
  };
  if (m.upstream.licenseFile.path !== 'upstream/LICENSE') add('MANIFEST_INVALID', `upstream.licenseFile.path must be upstream/LICENSE, got ${m.upstream.licenseFile.path}`);
  if (m.upstream.notice.path !== 'upstream/NOTICE.md') add('MANIFEST_INVALID', `upstream.notice.path must be upstream/NOTICE.md, got ${m.upstream.notice.path}`);
  listFile(m.upstream.licenseFile, null);
  listFile(m.upstream.notice, null);

  const ids = new Set();
  const idsFolded = new Set();
  for (const s of m.skills) {
    if (ids.has(s.skillId)) add('DUPLICATE_ID', `Skill ID ${s.skillId} is listed more than once in the manifest`, { skillId: s.skillId });
    else if (idsFolded.has(s.skillId.toLowerCase())) add('DUPLICATE_ID', `Skill ID ${s.skillId} differs only in case from another Skill`, { skillId: s.skillId });
    ids.add(s.skillId);
    idsFolded.add(s.skillId.toLowerCase());
    if (!NAME_RE.test(s.skillId) || s.skillId.length > NAME_MAX) add('INVALID_NAME', `Skill ID ${JSON.stringify(s.skillId)} does not follow the Agent Skills naming rules`, { skillId: s.skillId });
    if (s.path !== `upstream/skills/${s.skillId}`) add('UNSAFE_PATH', `${s.skillId}: path must be upstream/skills/${s.skillId}, got ${JSON.stringify(s.path)}`, { skillId: s.skillId });
    for (const f of s.files) listFile(f, `upstream/skills/${s.skillId}`);
  }
  const skillFiles = m.skills.flatMap((s) => s.files);
  const countFiles = skillFiles.length;
  const countBytes = skillFiles.reduce((n, f) => n + f.bytes, 0);
  if (m.counts.skills !== m.skills.length) add('COUNT_MISMATCH', `counts.skills is ${m.counts.skills} but ${m.skills.length} Skills are listed`);
  if (m.counts.files !== countFiles) add('COUNT_MISMATCH', `counts.files is ${m.counts.files} but ${countFiles} files are listed`);
  if (m.counts.bytes !== countBytes) add('COUNT_MISMATCH', `counts.bytes is ${m.counts.bytes} but the listed files total ${countBytes}`);

  // --- what is on disk (lstat walk of the whole package: symlinks and special files fail anywhere)
  const onDisk = walk(dir, '', add, []);
  const diskSet = new Set(onDisk.map(nfc));
  const skillsRoot = join(dir, 'upstream', 'skills');
  const dirIds = new Set();
  if (existsSync(skillsRoot) && lstatSync(skillsRoot).isDirectory())
    for (const ent of readdirSync(skillsRoot, { withFileTypes: true })) if (ent.isDirectory()) dirIds.add(nfc(ent.name));
  for (const id of ids) if (!dirIds.has(nfc(id))) add('SKILL_MISSING', `Skill ${id} is in the manifest but upstream/skills/${id}/ is missing`, { skillId: id });
  for (const id of [...dirIds].sort()) if (!ids.has(id)) add('SKILL_UNEXPECTED', `upstream/skills/${id}/ is not in the manifest`, { skillId: id });

  const missingDirs = new Set(errors.filter((e) => e.code === 'SKILL_MISSING').map((e) => `upstream/skills/${e.skillId}/`));
  const contents = new Map();
  for (const [key, f] of listed) {
    if (!diskSet.has(key)) {
      if ([...missingDirs].some((d) => key.startsWith(d))) continue; // already reported as SKILL_MISSING
      const code = f === m.upstream.licenseFile ? 'LICENSE_MISSING' : f === m.upstream.notice ? 'NOTICE_MISSING' : 'FILE_MISSING';
      add(code, `${f.path}: missing`, { path: f.path });
      continue;
    }
    const buf = readFileSync(join(dir, f.path));
    contents.set(key, buf);
    if (buf.length !== f.bytes || sha256(buf) !== f.sha256)
      add('FILE_MODIFIED', `${f.path}: content differs from the manifest (sha256 or size; distributed files must not be edited)`, { path: f.path });
    if (process.platform !== 'win32' && (lstatSync(join(dir, f.path)).mode & 0o111) !== 0) add('EXECUTABLE', `${f.path}: executable files are not distributed`, { path: f.path });
  }
  for (const p of onDisk) if (p.startsWith('upstream/') && !listed.has(nfc(p))) add('FILE_UNEXPECTED', `${p}: not in the manifest (files must not be added by hand)`, { path: p });

  // --- per-Skill content: front matter, links, sources
  for (const s of m.skills) {
    if (missingDirs.has(`upstream/skills/${s.skillId}/`)) continue;
    const base = `upstream/skills/${s.skillId}`;
    const skillMd = contents.get(nfc(`${base}/SKILL.md`));
    if (!skillMd) {
      if (!s.files.some((f) => f.path === `${base}/SKILL.md`)) add('SKILL_MD_MISSING', `${s.skillId}: SKILL.md is not listed in the manifest`, { skillId: s.skillId });
      continue;
    }
    const text = skillMd.toString('utf8');
    const fm = frontMatter(text);
    if (!fm) add('FRONTMATTER_INVALID', `${base}/SKILL.md: YAML front matter is missing`, { skillId: s.skillId });
    else {
      if (fm.name !== s.skillId) add('FRONTMATTER_INVALID', `${base}/SKILL.md: name is ${JSON.stringify(fm.name ?? null)}, expected ${s.skillId}`, { skillId: s.skillId });
      const d = fm.description ?? '';
      if ([...d].length < 1 || [...d].length > DESCRIPTION_MAX) add('FRONTMATTER_INVALID', `${base}/SKILL.md: description must be 1-${DESCRIPTION_MAX} characters`, { skillId: s.skillId });
    }
    for (const mt of text.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
      const raw = mt[1].split('#')[0];
      if (!raw || /^[a-z][a-z0-9+.-]*:/i.test(raw)) continue; // anchors and URLs (https:, mailto:, ...)
      let target;
      try {
        target = decodeURIComponent(raw);
      } catch {
        target = raw;
      }
      const resolved = posix.normalize(posix.join(base, target));
      if (target.startsWith('/') || !resolved.startsWith(`${base}/`)) add('UNSAFE_PATH', `${base}/SKILL.md: link ${raw} leaves the Skill directory`, { skillId: s.skillId });
      else if (!listed.has(nfc(resolved))) add('REFERENCE_MISSING', `${base}/SKILL.md: linked file ${raw} is not in the distribution`, { skillId: s.skillId, path: resolved });
    }
    for (const f of s.files) {
      if (!f.path.startsWith(`${base}/references/`) || !f.path.endsWith('.md')) continue;
      const buf = contents.get(nfc(f.path));
      if (buf && !/https?:\/\/\S+/.test(buf.toString('utf8'))) add('SOURCE_MISSING', `${f.path}: no source URL (出典) found`, { skillId: s.skillId, path: f.path });
    }
  }

  // --- secrets in every distributed file (matched text is never reported)
  for (const [key, buf] of contents) {
    if (buf.includes(0)) continue;
    buf.toString('utf8').split('\n').forEach((line, i) => {
      for (const r of SECRET_RULES) if (r.re.test(line)) add('SECRET', `${key}:${i + 1}: looks like a ${r.name} (matched text not shown)`, { path: key });
    });
  }

  return result({
    repository: m.upstream.repository,
    commit: m.upstream.commit,
    skillsInManifest: m.counts.skills,
    skillsOnDisk: dirIds.size,
    files: countFiles,
    bytes: countBytes,
  });
}

function main(argv) {
  let dir = join(dirname(fileURLToPath(import.meta.url)), '..');
  let expectCommit;
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--json') json = true;
    else if (a === '--dir' && argv[i + 1] !== undefined) dir = argv[++i];
    else if (a === '--expect-commit' && argv[i + 1] !== undefined && SHA1_RE.test(argv[i + 1])) expectCommit = argv[++i];
    else {
      process.stderr.write('usage: node bin/verify.mjs [--dir <skills package dir>] [--expect-commit <40-hex sha>] [--json]\n');
      return 2;
    }
  }
  const r = verify(dir, expectCommit ? { expectCommit } : {});
  if (json) process.stdout.write(JSON.stringify(r, null, 2) + '\n');
  else if (r.ok) {
    const s = r.summary;
    process.stdout.write(
      `skills verify: OK: ${s.skillsOnDisk} Skills on disk = ${s.skillsInManifest} in the upstream manifest (${s.repository}@${s.commit}); ` +
        `${s.files} files match their sha256\n`,
    );
  } else {
    process.stderr.write(`skills verify: FAILED (${r.errors.length})\n`);
    for (const e of r.errors) process.stderr.write(`  - [${e.code}] ${e.message}\n`);
  }
  return r.ok ? 0 : 1;
}

/**
 * True when this file is the process entry point. Does not use import.meta.main (only on newer Node versions, and
 * undefined elsewhere, which would silently skip every check); compares real paths so npm bin symlinks also count.
 */
function isEntryPoint() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) process.exitCode = main(process.argv.slice(2));
