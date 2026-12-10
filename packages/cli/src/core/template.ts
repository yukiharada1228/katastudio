// The core template that `kata init` places (E32-06, ADR-021, ADR-023 delegation): a snapshot of the Git-tracked
// files of packages/starter, packed into one JSON file shipped inside the CLI package (`core/core-template.json`).
//
// Why one packed file rather than a copied directory tree:
// - npm pack leaves files out of a directory tree: `npm pack --dry-run` (npm 11.20.0, 2026-12-11, E32-06) of a
//   package whose `files` lists `tpl/` packs `tpl/a.txt` but not `tpl/.gitignore` or `tpl/.npmrc`, and the starter
//   has both. A copied tree would not reach the user unchanged; one JSON file does.
// - The repository's own tooling (ESLint, tsc, Vitest, the starter's dependency checks) would treat a copied tree as
//   a second starter; a JSON file is inert data.
// - Git stores it as text with one line per file, so a starter change is a small, reviewable diff of the snapshot.
//
// Integrity (the same model as the bundled registry, ADR-023 (6)): the SHA-256 of the snapshot file's bytes is pinned
// in src/core/pinned.ts; every file entry carries its own SHA-256; the paths are checked syntactically and for
// duplicates (case-folded). Provenance: `source` names the package and directory it was taken from and `treeSha256`,
// which anyone can recompute from that directory at the same repository commit:
//   cd packages/starter && git ls-files -z | LC_ALL=C sort -z | xargs -0 sha256sum | sha256sum
// (the SHA-256 of the `sha256sum` listing "<sha256>  <path>\n" sorted by path). test/core-template.test.ts checks
// that the snapshot equals packages/starter, so the CLI and the starter of one commit never diverge.
import { z } from 'zod';
import { basename, dirname } from 'node:path';
import { NpmNameSchema, SemverSchema, Sha256Schema } from '../contracts/common.ts';
import { foldPath, ProjectPathSchema, relativePathProblem } from '../contracts/paths.ts';
import { locate, readLocated, sha256 } from '../cli/fs-safe.ts';

export const CORE_TEMPLATE_SCHEMA_VERSION = 1;

/** Byte-order (UTF-16 code unit) comparison, never locale-dependent; the same order as module-engine's compareStrings. */
export const compareStrings = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
export const CORE_TEMPLATE_FILE = 'core-template.json';
const MAX_SNAPSHOT_BYTES = 16 * 1024 * 1024;

/** Directories the template itself may not contain: kata writes `.studio/`, Git creates `.git/`. */
const RESERVED_TOP = new Set(['.studio', '.git', 'node_modules']);

export const CoreTemplateFileSchema = z.strictObject({
  path: ProjectPathSchema,
  sha256: Sha256Schema,
  text: z.string().max(MAX_SNAPSHOT_BYTES),
});

export const CoreTemplateSchema = z
  .strictObject({
    schemaVersion: z.literal(CORE_TEMPLATE_SCHEMA_VERSION),
    name: z.literal('core'),
    version: SemverSchema.meta({ description: 'core version: the version of the starter package it was taken from' }),
    source: z.strictObject({
      package: NpmNameSchema,
      path: ProjectPathSchema.meta({ description: 'directory of the KataStudio repository the snapshot was taken from' }),
      treeSha256: Sha256Schema.meta({ description: 'SHA-256 of the sha256sum listing of the files, sorted by path' }),
    }),
    files: z.array(CoreTemplateFileSchema).min(1).max(10_000),
  })
  .superRefine((t, ctx) => {
    const seen = new Set<string>();
    for (const [i, f] of t.files.entries()) {
      const key = foldPath(f.path);
      if (seen.has(key)) ctx.addIssue({ code: 'custom', path: ['files', i, 'path'], message: 'duplicate path (case-insensitive)' });
      seen.add(key);
      if (RESERVED_TOP.has(key.split('/')[0]!)) ctx.addIssue({ code: 'custom', path: ['files', i, 'path'], message: 'reserved directory' });
      if (i > 0 && compareStrings(t.files[i - 1]!.path, f.path) >= 0) ctx.addIssue({ code: 'custom', path: ['files', i, 'path'], message: 'files are not sorted by path' });
    }
  });
export type CoreTemplate = z.infer<typeof CoreTemplateSchema>;

export interface CoreTemplateRef {
  /** Absolute path of the snapshot file. */
  file: string;
  /** SHA-256 of the snapshot file's bytes, pinned in src/core/pinned.ts. */
  sha256: string;
}

export interface VerifiedCoreTemplate {
  template: CoreTemplate;
  snapshotSha256: string;
  /** The bytes of each file, by path (already checked against its SHA-256). */
  bytes: Map<string, Buffer>;
}

/** The provenance digest: SHA-256 of "<sha256>  <path>\n" lines sorted by path (as `sha256sum` prints them). */
export function treeSha256(files: readonly { path: string; sha256: string }[]): string {
  const sorted = [...files].sort((a, b) => compareStrings(a.path, b.path));
  return sha256(sorted.map((f) => `${f.sha256}  ${f.path}\n`).join(''));
}

/**
 * Serializes a template with one file per line (valid JSON; Git diffs stay per file). The output is deterministic
 * for the same template.
 */
export function serializeCoreTemplate(t: CoreTemplate): string {
  const head = JSON.stringify({ schemaVersion: t.schemaVersion, name: t.name, version: t.version, source: t.source });
  return `${head.slice(0, -1)},"files":[\n${t.files.map((f) => JSON.stringify({ path: f.path, sha256: f.sha256, text: f.text })).join(',\n')}\n]}\n`;
}

/**
 * Reads and verifies the shipped snapshot. Any failure is a damaged kata installation (internal error, the same as a
 * failed registry self-check); the messages name the problem, never file contents.
 */
export function loadCoreTemplate(ref: CoreTemplateRef): { ok: true; value: VerifiedCoreTemplate } | { ok: false; problem: string } {
  const entry = locate(dirname(ref.file), basename(ref.file));
  if (entry.kind !== 'file') return { ok: false, problem: `${CORE_TEMPLATE_FILE} is ${entry.kind}` };
  const raw = readLocated(entry, MAX_SNAPSHOT_BYTES);
  if (raw === 'too-large') return { ok: false, problem: `${CORE_TEMPLATE_FILE} is larger than ${MAX_SNAPSHOT_BYTES} bytes` };
  const snapshotSha256 = sha256(raw);
  if (snapshotSha256 !== ref.sha256) return { ok: false, problem: `${CORE_TEMPLATE_FILE} does not have the SHA-256 pinned in this kata CLI` };
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
  } catch {
    return { ok: false, problem: `${CORE_TEMPLATE_FILE} is not valid UTF-8 JSON` };
  }
  const parsed = CoreTemplateSchema.safeParse(json);
  if (!parsed.success) return { ok: false, problem: `${CORE_TEMPLATE_FILE} does not match its schema at ${parsed.error.issues[0]?.path.join('.') || '(root)'}` };
  const template = parsed.data;
  const bytes = new Map<string, Buffer>();
  for (const f of template.files) {
    if (relativePathProblem(f.path) !== null) return { ok: false, problem: `${CORE_TEMPLATE_FILE} has an unsafe path` };
    const b = Buffer.from(f.text, 'utf8');
    if (sha256(b) !== f.sha256) return { ok: false, problem: `${CORE_TEMPLATE_FILE}: ${f.path} does not have its SHA-256` };
    bytes.set(f.path, b);
  }
  if (treeSha256(template.files) !== template.source.treeSha256) return { ok: false, problem: `${CORE_TEMPLATE_FILE}: treeSha256 does not match the files` };
  return { ok: true, value: { template, snapshotSha256, bytes } };
}
