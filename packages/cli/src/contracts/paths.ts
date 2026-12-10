// Path rules of the kata contracts (ADR-023, ADR-025). The syntactic part is what docs/spikes/E32-12.md §2
// measured (validateTarget): a project-relative, NFC, POSIX path with no traversal, no Windows reserved names and
// no trailing dots/spaces, compared case-folded because the default macOS volume (APFS) and Windows are
// case-insensitive. The filesystem part (symlink ancestors, on-disk case collisions, regular files) needs the disk
// and is the engine's job (E32-03); a schema can only refuse what is visible in the string.
import { z } from 'zod';

/** Case- and Unicode-normalization-insensitive key of a path or segment. */
export const foldPath = (s: string): string => s.normalize('NFC').toLowerCase();

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)(\..*)?$/i;
const SECRET_FILE = /^(\.env(\..*)?|\.dev\.vars(\..*)?)$/;

/**
 * Structural pattern (also exported to JSON Schema): 1..1024 characters, no leading `/`, no backslash, no NUL or
 * other control characters, no `:` (drive letters, NTFS streams). The finer rules are in {@link pathProblem}.
 */
// eslint-disable-next-line no-control-regex
export const RELATIVE_PATH_PATTERN = /^(?!\/)[^\\:\u0000-\u001f\u007f]{1,1024}$/;

/**
 * Directories a module may never write into, at any depth (compared per case-folded segment, so
 * `apps/web/.claude/settings.json` is refused like `.claude/settings.json`). Rationale:
 * - `.git`, `.studio`: Git internals (a nested `.git` is a nested repository) and the engine's own state (journal,
 *   staging; the module lock is written by the engine from the plan, never declared as a module file).
 * - `.claude`: Claude Code configuration and Skills; Claude Code also discovers nested `.claude/` directories (e.g.
 *   nested skills). Module Skills ship in the starter from the start; `kata add` does not write `.claude/` anywhere
 *   (a sandboxed Claude Code session cannot write it, E32-12 §8, ADR-040).
 * - `.vscode`, `.idea`: editor configuration (tasks, run configurations) that runs code on the user's machine and is
 *   a protected path of the Claude Code sandbox.
 * - `.github`: CI workflows run with repository credentials; a module adding one is a supply-chain decision for a
 *   later ADR, not something `kata add` does.
 * - `.husky`, `.lefthook`: Git hook managers; P0 accepts no shell hook from a module (§22.3).
 * - `node_modules`: installed by the package manager, not placed.
 */
export const FORBIDDEN_DIRECTORIES: ReadonlySet<string> = new Set([
  '.git',
  '.studio',
  '.claude',
  '.vscode',
  '.idea',
  '.github',
  '.husky',
  '.lefthook',
  'node_modules',
]);

/**
 * File names a module may never write, at any depth: Claude Code's MCP configuration, Git and shell configuration
 * that runs code or changes how Git behaves, and package-manager configuration (`.npmrc` can run scripts and
 * redirect the registry). Compared on the case-folded last segment.
 */
export const FORBIDDEN_FILE_NAMES: ReadonlySet<string> = new Set([
  '.mcp.json',
  '.gitconfig',
  '.gitmodules',
  '.bashrc',
  '.bash_profile',
  '.zshrc',
  '.zprofile',
  '.profile',
  '.npmrc',
  '.yarnrc',
  '.yarnrc.yml',
  '.pnpmfile.cjs',
  '.pnpmfile.mjs',
]);

/**
 * Package manifests and lockfiles, at any depth. A module's packages are declared in `dependencies` (exact
 * versions, ADR-031 allowlist) and the engine edits the manifest from that declaration; placing a whole
 * `package.json` or `pyproject.toml` would bypass the pinned-version contract and could add lifecycle scripts
 * (§22.3: no arbitrary shell hook). ADR-041's module layout has no per-module package manifest.
 */
const PACKAGE_MANIFEST =
  /^(package\.json|package-lock\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|pnpm-workspace\.yaml|bun\.lockb?|deno\.jsonc?|deno\.lock|pyproject\.toml|uv\.lock|poetry\.lock|pdm\.lock|pipfile(\.lock)?|setup\.py|setup\.cfg|requirements[^/]*\.(txt|in)|constraints[^/]*\.txt)$/;

/** Git hook manager and pre-commit runner configuration, at any depth (§22.3: no shell hook in P0). */
const HOOK_CONFIG =
  /^(\.pre-commit-config\.ya?ml|\.pre-commit-hooks\.ya?ml|\.?lefthook(-local)?\.(ya?ml|json|jsonc|toml)|\.?simple-git-hooks(\.c?js|\.mjs|\.json)?|\.lintstagedrc(\.[a-z]+)?|lint-staged\.config\.[a-z]+|\.huskyrc(\.[a-z]+)?)$/;

export type PathProblem =
  | 'empty'
  | 'too-long'
  | 'control-character'
  | 'backslash'
  | 'absolute'
  | 'colon'
  | 'not-nfc'
  | 'empty-or-dot-segment'
  | 'traversal'
  | 'reserved-name'
  | 'trailing-dot-or-space'
  | 'secret-file'
  | 'forbidden-location'
  | 'package-manifest'
  | 'hook-config';

/** Syntactic problems of a relative path, independent of where it is used. */
export function relativePathProblem(p: string): PathProblem | null {
  if (p.length === 0) return 'empty';
  if (p.length > 1024) return 'too-long';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(p)) return 'control-character';
  if (p.includes('\\')) return 'backslash';
  if (p.startsWith('/')) return 'absolute';
  if (p.includes(':')) return 'colon';
  if (p.normalize('NFC') !== p) return 'not-nfc';
  for (const s of p.split('/')) {
    if (s === '..') return 'traversal';
    if (s === '' || s === '.') return 'empty-or-dot-segment';
    if (WINDOWS_RESERVED.test(s)) return 'reserved-name';
    if (/[. ]$/.test(s)) return 'trailing-dot-or-space';
  }
  return null;
}

/** Problems of a path a module writes into the user's project. */
export function projectTargetProblem(p: string): PathProblem | null {
  const syntactic = relativePathProblem(p);
  if (syntactic) return syntactic;
  const folded = foldPath(p);
  const segments = folded.split('/');
  if (segments.some((s) => SECRET_FILE.test(s))) return 'secret-file';
  // Every segment, including the last: a file named `.git` is a gitfile that points Git elsewhere.
  if (segments.some((s) => FORBIDDEN_DIRECTORIES.has(s))) return 'forbidden-location';
  const name = segments[segments.length - 1]!;
  if (FORBIDDEN_FILE_NAMES.has(name)) return 'forbidden-location';
  if (PACKAGE_MANIFEST.test(name)) return 'package-manifest';
  if (HOOK_CONFIG.test(name)) return 'hook-config';
  return null;
}

function pathSchema(check: (p: string) => PathProblem | null, description: string) {
  return z
    .string()
    .regex(RELATIVE_PATH_PATTERN)
    .superRefine((p, ctx) => {
      const problem = check(p);
      if (problem) ctx.addIssue({ code: 'custom', message: `invalid path: ${problem}`, params: { reason: problem } });
    })
    .meta({ description });
}

/** A project-relative path that a module places or edits. */
export const ProjectTargetPathSchema = pathSchema(
  projectTargetProblem,
  'project-relative POSIX path (NFC, no traversal); at any depth never inside .git/.studio/.claude/.vscode/.idea/.github/.husky/.lefthook/node_modules, never a .env/.dev.vars file, a package manifest or lockfile, a Git hook manager config, .mcp.json, .npmrc or shell/Git config',
);

/** A project-relative path in a diagnostic or lock (any project file, but syntactically safe). */
export const ProjectPathSchema = pathSchema(relativePathProblem, 'project-relative POSIX path (NFC, no traversal)');

/** A path inside one module's registry directory. Templates live under `templates/`, integration payloads under `integration/`. */
export const ModuleSourcePathSchema = (dir: 'templates' | 'integration') =>
  pathSchema(
    (p) => relativePathProblem(p) ?? (p.startsWith(`${dir}/`) && p.length > dir.length + 1 ? null : 'forbidden-location'),
    `path inside the module directory, under ${dir}/`,
  );
