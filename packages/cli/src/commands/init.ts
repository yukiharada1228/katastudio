// kata init [directory] (E32-06, design §22.2, §3.2, ADR-021, ADR-023, ADR-025): place the core template pinned in
// this kata CLI into an empty (or missing) directory, record the template version and hashes in `.studio/`, and
// create a Git repository. Local only: no network, no package install (the user runs `npm ci` next), no Studio
// server, no Claude Code.
//
// - The template is core/core-template.json, a snapshot of packages/starter verified by its pinned SHA-256
//   (src/core/template.ts). There is no option, variable or URL for another template.
// - The plan (every file with its postimage SHA-256, the project name, the Git step) is bound by planDigest, the
//   SHA-256 of its canonical JSON (module-engine's canonicalJson, ADR-024 (1)). `--dry-run` prints it and writes
//   nothing; without it the same plan is staged, verified and committed (src/core/place.ts).
// - A directory with anything in it is a conflict (exit 3) and is not touched: kata init never overwrites, never
//   merges into an existing tree. A symlinked target, a path with `..`, a target inside an existing kata project and
//   a missing parent directory are refused (exit 2).
// - The project name (from --name or the directory name) is normalized to lower-case ASCII kebab-case and is only
//   ever written as a JSON string value into package.json, package-lock.json and wrangler.jsonc; it is never passed
//   to a shell or evaluated. A name with nothing usable (e.g. only Japanese characters) becomes "kata-app".
// - Statuses: planned (0, --dry-run), ok (0), conflict (3), invalid-input (2), internal-error (1: the shipped
//   template does not verify, or the filesystem refused a write; nothing is left behind).
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { canonicalJson, compareStrings, sha256Hex } from '@katastudio/module-engine';
import { z } from 'zod';
import { NpmNameSchema, SemverSchema, Sha256Schema } from '../contracts/common.ts';
import { CORE_RECORD_PATH, CORE_RECORD_SCHEMA_VERSION, CoreRecordSchema, ProjectNameSchema, type CoreRecord } from '../contracts/core.ts';
import { LOCK_PATH, LOCK_SCHEMA_VERSION, ModuleLockSchema, type ModuleLock } from '../contracts/lock.ts';
import type { Diagnostic } from '../contracts/output.ts';
import { ProjectPathSchema, relativePathProblem } from '../contracts/paths.ts';
import { defineCommand, type CommandResult } from '../cli/command.ts';
import { lstatOrNull, sha256, sha256File } from '../cli/fs-safe.ts';
import { findProjectRoot } from '../cli/project.ts';
import { placeTree, type PlacedFile, type PlaceHooks } from '../core/place.ts';
import { BUNDLED_CORE_TEMPLATE } from '../core/pinned.ts';
import { loadCoreTemplate, type CoreTemplateRef, type VerifiedCoreTemplate } from '../core/template.ts';

export const DEFAULT_PROJECT_NAME = 'kata-app';
const MAX_RAW_NAME = 214;
const MAX_DIRECTORY_ARG = 4096;
const MAX_LISTED_CONFLICTS = 100;
const MAX_HASHED_BYTES = 64 * 1024 * 1024;
export const INIT_PLAN_KIND = 'kata-init/1';

/** Files whose `"name": "<template package>"` members carry the project name (count = occurrences expected). */
export const NAME_FILES: readonly { path: string; count: number }[] = [
  { path: 'package.json', count: 1 },
  { path: 'package-lock.json', count: 2 },
  { path: 'wrangler.jsonc', count: 1 },
];

export const InitDataSchema = z.strictObject({
  template: z.strictObject({
    name: z.literal('core'),
    version: SemverSchema,
    treeSha256: Sha256Schema,
    snapshotSha256: Sha256Schema,
    source: z.strictObject({ package: NpmNameSchema, path: ProjectPathSchema }),
  }),
  project: z.strictObject({
    name: ProjectNameSchema,
    nameSource: z.enum(['option', 'directory', 'default']).meta({ description: 'option: --name; directory: the target directory name; default: neither had a usable character' }),
  }),
  target: z.strictObject({
    state: z.enum(['missing', 'empty', 'not-empty']),
    entryCount: z.int().min(0).meta({ description: 'entries found in the target directory (0 unless not-empty)' }),
  }),
  git: z.strictObject({
    action: z.enum(['init', 'skip-requested', 'inside-repository']),
    result: z.enum(['planned', 'initialized', 'failed', 'not-run']),
  }),
  fileCount: z.int().min(1),
  studioFiles: z.array(ProjectPathSchema).meta({ description: 'the records kata init writes under .studio/ (also listed in `changes`)' }),
});
export type InitData = z.infer<typeof InitDataSchema>;

/** Lower-case ASCII kebab-case (NFKC first, so full-width letters and digits count), at most 63 characters. */
export function normalizeProjectName(raw: string): string {
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+/, '')
    .slice(0, 63)
    .replace(/-+$/, '');
}

/** Problems of the directory argument as typed. The value itself is never echoed (it may contain the user's name). */
export function directoryProblem(raw: string): string | null {
  if (raw.length === 0) return 'is empty';
  if (raw.length > MAX_DIRECTORY_ARG) return `is longer than ${MAX_DIRECTORY_ARG} characters`;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(raw)) return 'contains a control character';
  if (raw.split(/[\\/]/).includes('..')) return 'contains a ".." segment (path traversal)';
  return null;
}

function insideGitRepository(dir: string): boolean {
  let d = dir;
  for (;;) {
    if (lstatOrNull(`${d}/.git`) !== null) return true;
    const parent = dirname(d);
    if (parent === d) return false;
    d = parent;
  }
}

function cliVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as { version?: unknown };
    const parsed = SemverSchema.safeParse(pkg.version);
    return parsed.success ? parsed.data : '0.0.0';
  } catch {
    return '0.0.0';
  }
}

/** Replaces the template's package name with the project name in the `"name": ...` members of `NAME_FILES`. */
function applyProjectName(path: string, bytes: Buffer, from: string, to: string, expected: number): Buffer | null {
  const text = bytes.toString('utf8');
  const needle = `"name": ${JSON.stringify(from)}`;
  const count = text.split(needle).length - 1;
  if (count !== expected) return null;
  return Buffer.from(text.split(needle).join(`"name": ${JSON.stringify(to)}`), 'utf8');
}

interface Plan {
  files: PlacedFile[];
  planDigest: string;
}

/** The plan: the template files with the project name applied, plus the `.studio/` records. Deterministic. */
export function buildInitPlan(core: VerifiedCoreTemplate, projectName: string, gitAction: InitData['git']['action'], version = cliVersion()): Plan | null {
  const { template } = core;
  const files: PlacedFile[] = [];
  for (const f of template.files) {
    let bytes = core.bytes.get(f.path)!;
    const edit = NAME_FILES.find((n) => n.path === f.path);
    if (edit) {
      const edited = applyProjectName(f.path, bytes, template.source.package, projectName, edit.count);
      if (edited === null) return null;
      bytes = edited;
    }
    files.push({ path: f.path, bytes, sha256: sha256(bytes) });
  }
  if (NAME_FILES.some((n) => !template.files.some((f) => f.path === n.path))) return null;
  const record: CoreRecord = CoreRecordSchema.parse({
    schemaVersion: CORE_RECORD_SCHEMA_VERSION,
    template: { name: 'core', version: template.version, treeSha256: template.source.treeSha256, snapshotSha256: core.snapshotSha256, source: { package: template.source.package, path: template.source.path } },
    cliVersion: version,
    projectName,
  } satisfies CoreRecord);
  const lock: ModuleLock = ModuleLockSchema.parse({ schemaVersion: LOCK_SCHEMA_VERSION, coreVersion: template.version, modules: [] } satisfies ModuleLock);
  for (const [path, value] of [[CORE_RECORD_PATH, record], [LOCK_PATH, lock]] as const) {
    const bytes = Buffer.from(`${JSON.stringify(value, null, 2)}\n`, 'utf8');
    files.push({ path, bytes, sha256: sha256(bytes) });
  }
  files.sort((a, b) => compareStrings(a.path, b.path));
  const planDigest = sha256Hex(
    canonicalJson({
      kind: INIT_PLAN_KIND,
      template: { version: template.version, treeSha256: template.source.treeSha256, snapshotSha256: core.snapshotSha256 },
      projectName,
      git: gitAction,
      files: files.map((f) => [f.path, f.sha256]),
    }),
  );
  return { files, planDigest };
}

const error = (ruleId: string, message: string): Diagnostic => ({ ruleId, severity: 'error', message });

/** Tests only (in-process): another template ref and placement hooks. The bin always uses the shipped template. */
export interface InitTestHooks {
  template?: CoreTemplateRef;
  place?: PlaceHooks;
}
let testHooks: InitTestHooks = {};
export function setInitTestHooks(hooks: InitTestHooks): void {
  testHooks = hooks;
}

/** Stands for entries whose names are not listable project paths, when no entry is listable (see conflict()). */
const UNLISTED_PLACEHOLDER = '?';

function listConflicts(target: string, names: string[]): { path: string; expectedSha256: null; actualSha256: string | null }[] {
  return names
    .filter((n) => relativePathProblem(n) === null)
    .sort(compareStrings)
    .slice(0, MAX_LISTED_CONFLICTS)
    .map((n) => {
      const st = lstatOrNull(`${target}/${n}`);
      const hashable = st !== null && st.isFile() && st.size <= MAX_HASHED_BYTES;
      let actual: string | null = null;
      if (hashable) {
        try {
          actual = sha256File(`${target}/${n}`);
        } catch {
          actual = null;
        }
      }
      return { path: n, expectedSha256: null, actualSha256: actual };
    });
}

export const command = defineCommand<InitData>({
  name: 'init',
  summary: 'Create a project: place the core template pinned in kata into an empty directory (--dry-run to plan)',
  description: [
    'Places the core template shipped inside this kata CLI (a verified snapshot of the KataStudio starter) into [directory] (default: the current directory), which must be empty or not exist yet (its parent must exist). Records the template version and hashes in .studio/core.json and .studio/modules.lock.json, and creates a Git repository unless the directory is already inside one or --no-git is given.',
    'A directory that contains anything is a conflict (exit 3): nothing is changed, nothing is overwritten. A symlinked directory, a path with "..", a directory inside an existing kata project or a missing parent is refused (exit 2). A failure while writing leaves nothing behind.',
    'The project name (--name, otherwise the directory name) is normalized to lower-case ASCII kebab-case for package.json and wrangler.jsonc. Nothing is downloaded or installed: run npm ci in the new project next.',
  ],
  positionals: [{ name: 'directory', required: false, description: 'where to create the project (default: the current directory)' }],
  options: {
    'dry-run': { type: 'boolean', description: 'print the plan (files, hashes, planDigest) and write nothing' },
    name: { type: 'string', valueName: '<name>', description: 'project name (default: the directory name), normalized to lower-case ASCII kebab-case' },
    'no-git': { type: 'boolean', description: 'do not create a Git repository' },
  },
  requiresProject: false,
  dataSchema: InitDataSchema,
  run(context, args): CommandResult<InitData> {
    const dryRun = args.options['dry-run'] === true;
    const invalid = (ruleId: string, message: string): CommandResult<InitData> => ({ status: 'invalid-input', dryRun, diagnostics: [error(ruleId, message)] });

    const rawDir = args.positionals[0] ?? '.';
    const dirProblem = directoryProblem(rawDir);
    if (dirProblem) return invalid('kata/unsafe-target', `the directory argument ${dirProblem}; nothing was changed`);
    const rawName = args.options.name;
    if (typeof rawName === 'string') {
      // eslint-disable-next-line no-control-regex
      if (rawName.length > MAX_RAW_NAME || /[\u0000-\u001f\u007f]/.test(rawName))
        return invalid('kata/invalid-project-name', `--name must be at most ${MAX_RAW_NAME} characters without control characters`);
    }

    const target = resolve(context.cwd, rawDir);
    const targetStat = lstatOrNull(target);
    if (targetStat?.isSymbolicLink()) return invalid('kata/unsafe-target', 'the directory is a symbolic link; kata init does not follow it. Nothing was changed.');
    if (targetStat !== null && !targetStat.isDirectory()) return invalid('kata/target-not-a-directory', 'the target exists and is not a directory. Nothing was changed.');
    if (targetStat === null) {
      let parentIsDir: boolean;
      try {
        parentIsDir = statSync(dirname(target)).isDirectory();
      } catch {
        parentIsDir = false;
      }
      if (!parentIsDir) return invalid('kata/target-parent-missing', 'the parent of the target directory does not exist; kata init creates only the last directory. Nothing was changed.');
    }
    const anchor = targetStat === null ? dirname(target) : target;
    if (findProjectRoot(anchor) !== null) return invalid('kata/inside-project', 'the target is inside an existing kata project; create the new project outside it. Nothing was changed.');

    const loaded = loadCoreTemplate(testHooks.template ?? BUNDLED_CORE_TEMPLATE);
    if (!loaded.ok) return { status: 'internal-error', dryRun, diagnostics: [error('kata/core-template-integrity', `the core template shipped with kata failed its self-check: ${loaded.problem}. Reinstall kata.`)] };

    const diagnostics: Diagnostic[] = [];
    let projectName: string;
    let nameSource: InitData['project']['nameSource'];
    const fromOption = typeof rawName === 'string' ? normalizeProjectName(rawName) : null;
    const fromDirectory = normalizeProjectName(basename(target));
    if (fromOption) [projectName, nameSource] = [fromOption, 'option'];
    else if (fromOption === null && fromDirectory) [projectName, nameSource] = [fromDirectory, 'directory'];
    else [projectName, nameSource] = [DEFAULT_PROJECT_NAME, 'default'];
    const raw = typeof rawName === 'string' ? rawName : basename(target);
    if (projectName !== raw)
      diagnostics.push({
        ruleId: 'kata/project-name-normalized',
        severity: 'info',
        message:
          nameSource === 'default'
            ? `the ${typeof rawName === 'string' ? '--name value' : 'directory name'} has no ASCII letter or digit; the project is named "${projectName}" (change it in package.json and wrangler.jsonc if you like)`
            : `the project name was normalized to "${projectName}" (lower-case ASCII letters, digits and "-")`,
      });

    const gitAction: InitData['git']['action'] = args.options['no-git'] === true ? 'skip-requested' : insideGitRepository(anchor) ? 'inside-repository' : 'init';
    const plan = buildInitPlan(loaded.value, projectName, gitAction);
    if (plan === null) return { status: 'internal-error', dryRun, diagnostics: [error('kata/core-template-integrity', 'the core template shipped with kata does not have the package name members kata init edits. Reinstall kata.')] };

    const t = loaded.value.template;
    let entries: string[] = [];
    if (targetStat !== null) {
      try {
        entries = readdirSync(target);
      } catch {
        return invalid('kata/target-unreadable', 'the target directory cannot be read. Nothing was changed.');
      }
    }
    const state: InitData['target']['state'] = targetStat === null ? 'missing' : entries.length === 0 ? 'empty' : 'not-empty';
    const data = (gitResult: InitData['git']['result'], entryCount = 0): InitData => ({
      template: { name: 'core', version: t.version, treeSha256: t.source.treeSha256, snapshotSha256: loaded.value.snapshotSha256, source: { package: t.source.package, path: t.source.path } },
      project: { name: projectName, nameSource },
      target: { state: entryCount > 0 ? 'not-empty' : state, entryCount },
      git: { action: gitAction, result: gitResult },
      fileCount: plan.files.length,
      studioFiles: [CORE_RECORD_PATH, LOCK_PATH].sort(compareStrings),
    });
    const changes = plan.files.map((f) => ({ path: f.path, action: 'create' as const, preimageSha256: null, postimageSha256: f.sha256 }));
    const common = { dryRun, planDigest: plan.planDigest, changes };

    const conflict = (names: string[]): CommandResult<InitData> => {
      const listed = listConflicts(target, names);
      const unlisted = names.filter((n) => relativePathProblem(n) !== null).length;
      // Any entry is a conflict (AT02), also one whose name is not a portable project path (NFD, ":", a trailing dot
      // or space, CON...). Such names are not echoed; when nothing else is listable, the placeholder "?" (not a name
      // that a listable entry can have been dropped for: it is only used when no entry is listable) stands in.
      const conflicts = listed.length > 0 ? listed : [{ path: UNLISTED_PLACEHOLDER, expectedSha256: null, actualSha256: null }];
      const unlistedNote =
        unlisted > 0 ? ` ${unlisted} entr${unlisted === 1 ? 'y has a name' : 'ies have names'} kata does not show (not NFC, ":", a trailing dot or space, a reserved name...)${listed.length === 0 ? `; "${UNLISTED_PLACEHOLDER}" stands for ${unlisted === 1 ? 'it' : 'them'} in conflicts` : ''}.` : '';
      return {
        ...common,
        status: 'conflict',
        conflicts,
        data: data('not-run', names.length),
        diagnostics: [
          error(
            'kata/target-not-empty',
            `the target directory is not empty (${names.length} entr${names.length === 1 ? 'y' : 'ies'}). kata init only creates a project in an empty or new directory; nothing was changed or overwritten.${unlistedNote}`,
          ),
        ],
      };
    };
    if (state === 'not-empty') return conflict(entries);
    if (dryRun) return { ...common, status: 'planned', data: data(gitAction === 'init' ? 'planned' : 'not-run'), diagnostics };

    const placed = placeTree(target, state, plan.files, testHooks.place);
    if (!placed.ok) {
      if (placed.reason === 'target-not-empty') {
        let now: string[];
        try {
          now = readdirSync(target);
        } catch {
          now = [];
        }
        return conflict(now.length > 0 ? now : ['.']);
      }
      return {
        status: 'internal-error',
        dryRun,
        diagnostics: [
          error(
            'kata/write-failed',
            placed.leftovers
              ? `writing the project failed (${placed.code}) and kata could not remove everything it had written; remove the target directory's .kata-init-* entry and the files it moved, then run kata init again`
              : `writing the project failed (${placed.code}); nothing was left behind`,
          ),
        ],
      };
    }

    let gitResult: InitData['git']['result'] = 'not-run';
    if (gitAction === 'init') {
      const r = spawnSync('git', ['init', '-q'], {
        cwd: target,
        stdio: 'ignore',
        timeout: 10_000,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      });
      gitResult = r.status === 0 ? 'initialized' : 'failed';
      if (gitResult === 'failed')
        diagnostics.push({ ruleId: 'kata/git-init-failed', severity: 'warning', message: 'the project was created, but git init failed (is Git installed?); run git init yourself' });
    }
    return { ...common, status: 'ok', data: data(gitResult), diagnostics, createdProjectRoot: target };
  },
  render(result) {
    const d = result.data;
    if (!d) return [];
    const lines = [`plan ${result.planDigest ?? ''}`, `core ${d.template.version} (template ${d.template.treeSha256.slice(0, 12)}, ${d.fileCount} files)`, `project name ${d.project.name}`];
    if (result.status === 'conflict') {
      for (const c of result.conflicts ?? []) lines.push(`  EXISTS ${c.path}`);
      lines.push('the directory is not empty: nothing was changed');
      return lines;
    }
    lines.push(`git: ${d.git.action === 'init' ? (d.git.result === 'initialized' ? 'repository created' : d.git.result === 'failed' ? 'git init failed' : 'git init') : d.git.action === 'inside-repository' ? 'already inside a Git repository; not created' : 'skipped (--no-git)'}`);
    if (result.dryRun) {
      for (const c of result.changes ?? []) lines.push(`  create ${c.path}`);
      lines.push('dry-run: nothing was written');
    } else lines.push('created. Next: npm ci, then npm run dev');
    return lines;
  },
});
