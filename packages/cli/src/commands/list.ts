// kata list (design §22.2, §22.3, E32-05): what the module lock says was installed, at which version, and whether
// the files differ from the hashes recorded at install (drift). Read-only: the lock and the files are read, never
// written; drift is reported, not repaired, because the user may edit placed code freely (§22.3).
//
// - No lock: only core is listed (a project without modules).
// - Lock unreadable or not the ADR-023 schema: recovery-required (exit 5); the CLI does not guess what is installed.
// - A locked module the bundled registry does not know (name, version and manifest SHA-256): incompatible (exit 2).
// - Drift is a warning (exit 0). Shared files are compared with the record of the module that touched them last
//   (highest installSeq), since each later module's edit changes them. Integration edits are not compared here:
//   that needs the anchor format, which the engine fixes (E32-03, E32-10).
import { z } from 'zod';
import { GitCommitSchema, KebabIdSchema, SemverSchema, Sha256Schema, UtcTimestampSchema } from '../contracts/common.ts';
import { LOCK_PATH } from '../contracts/lock.ts';
import type { Diagnostic } from '../contracts/output.ts';
import { ProjectPathSchema } from '../contracts/paths.ts';
import { defineCommand } from '../cli/command.ts';
import { locate, sha256File } from '../cli/fs-safe.ts';
import { readLock } from '../cli/project.ts';

const FileDriftSchema = z.strictObject({
  path: ProjectPathSchema,
  ownership: z.enum(['module', 'shared']),
  state: z.enum(['modified', 'missing', 'not-a-regular-file']).meta({ description: 'not-a-regular-file: a directory, a symlink, or under a symlinked directory (not followed)' }),
});

const CoreRowSchema = z.strictObject({
  kind: z.literal('core'),
  name: z.literal('core'),
  version: SemverSchema.nullable().meta({ description: 'coreVersion of the lock; null without a lock (kata init records the template version, E32-06)' }),
});

const ModuleRowSchema = z.strictObject({
  kind: z.literal('module'),
  name: KebabIdSchema,
  version: SemverSchema,
  installSeq: z.int().min(0),
  installedAt: UtcTimestampSchema,
  manifestSha256: Sha256Schema,
  registryCommit: GitCommitSchema,
  recognized: z.boolean().meta({ description: 'the bundled registry has this name, version and manifest SHA-256' }),
  drift: z.strictObject({
    state: z.enum(['clean', 'drifted']),
    checkedFiles: z.int().min(0),
    files: z.array(FileDriftSchema),
    integrationEdits: z.literal('not-checked').meta({ description: 'integration edits are compared by the engine (E32-03, E32-10), not by kata list' }),
  }),
});

export const ListDataSchema = z.strictObject({
  lock: z.enum(['absent', 'present']),
  modules: z.array(z.discriminatedUnion('kind', [CoreRowSchema, ModuleRowSchema])).min(1),
});
export type ListData = z.infer<typeof ListDataSchema>;
type ModuleRow = Extract<ListData['modules'][number], { kind: 'module' }>;

export const command = defineCommand<ListData>({
  name: 'list',
  summary: 'Show the installed modules, their versions and drift from the module lock',
  description: [
    `Reads ${LOCK_PATH} and the files it records, and reports each installed module with its version and whether the files still have the SHA-256 recorded at install (drift). Nothing is written: drift is reported, not repaired.`,
    'Without a module lock only core is listed. An unreadable lock exits 5 (recovery required); a module the bundled registry does not know exits 2.',
  ],
  positionals: [],
  options: {},
  requiresProject: true,
  dataSchema: ListDataSchema,
  run(context) {
    const root = context.projectRoot!;
    const read = readLock(root);
    if (read.kind === 'invalid') return { status: 'recovery-required', diagnostics: read.diagnostics, recovery: [{ path: LOCK_PATH, state: 'foreign' }] };
    if (read.kind === 'absent') return { status: 'ok', diagnostics: [], data: { lock: 'absent', modules: [{ kind: 'core', name: 'core', version: null }] } };

    const lock = read.lock;
    const modules = [...lock.modules].sort((a, b) => a.installSeq - b.installSeq);
    // Shared files: the last module (by installSeq) that recorded a path owns the expected hash.
    const lastRecorder = new Map<string, string>();
    for (const m of modules) for (const f of m.files) lastRecorder.set(f.path, m.name);

    const known = new Set(context.registry.modules.map((m) => `${m.name}@${m.version}@${m.manifestSha256}`));
    const diagnostics: Diagnostic[] = [];
    const rows: ModuleRow[] = modules.map((m) => {
      const recognized = known.has(`${m.name}@${m.version}@${m.manifestSha256}`);
      if (!recognized)
        diagnostics.push({
          ruleId: 'kata/unrecognized-module',
          severity: 'error',
          sourcePath: LOCK_PATH,
          message: `${m.name}@${m.version} is not in the registry bundled with this kata CLI (name, version or manifest SHA-256 differs)`,
        });
      const files: ModuleRow['drift']['files'] = [];
      let checkedFiles = 0;
      for (const f of m.files) {
        if (lastRecorder.get(f.path) !== m.name) continue;
        checkedFiles++;
        const entry = locate(root, f.path);
        const state = entry.kind === 'file' ? (sha256File(entry.absolute) === f.sha256 ? null : 'modified') : entry.kind === 'missing' ? 'missing' : 'not-a-regular-file';
        if (state === null) continue;
        files.push({ path: f.path, ownership: f.ownership, state });
        diagnostics.push({ ruleId: 'kata/drift', severity: 'warning', sourcePath: f.path, message: `${m.name}: ${state === 'modified' ? 'differs from the SHA-256 recorded at install' : state === 'missing' ? 'recorded at install but missing' : 'not a regular file (symlinks are not followed)'}` });
      }
      return {
        kind: 'module',
        name: m.name,
        version: m.version,
        installSeq: m.installSeq,
        installedAt: m.installedAt,
        manifestSha256: m.manifestSha256,
        registryCommit: m.registry.registryCommit,
        recognized,
        drift: { state: files.length === 0 ? 'clean' : 'drifted', checkedFiles, files, integrationEdits: 'not-checked' },
      };
    });
    return {
      status: rows.every((r) => r.recognized) ? 'ok' : 'incompatible',
      diagnostics,
      data: { lock: 'present', modules: [{ kind: 'core', name: 'core', version: lock.coreVersion }, ...rows] },
    };
  },
  render(result) {
    const d = result.data;
    if (!d) return [];
    return d.modules.map((m) =>
      m.kind === 'core'
        ? `core     ${m.version ?? '(version not recorded)'}`
        : `${m.name.padEnd(8)} ${m.version}  installed #${m.installSeq} ${m.installedAt}  ${m.recognized ? '' : 'NOT IN BUNDLED REGISTRY  '}${m.drift.state === 'clean' ? 'no drift' : `drift in ${m.drift.files.length} of ${m.drift.checkedFiles} file(s)`}`,
    );
  },
});
