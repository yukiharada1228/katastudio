// kata add <module> --dry-run (E32-02, design §22.3, §22.4, ADR-023, ADR-024, ADR-040): resolve the module and its
// requirements against the bundled registry and the module lock, and print the deterministic add plan with its
// planDigest. The plan is made by @katastudio/module-engine, the same object the apply step (E32-03) will consume,
// so the dry-run is not a second implementation. Nothing is written: the project, its Git index and its local
// database stay byte-for-byte the same, and nothing outside the machine is contacted.
//
// Statuses: planned (0) with the plan; already-applied (0) when the requested version is installed (a no-op plan);
// conflict (3) when a file the module places already exists with other content (the plan is reported with the
// conflicting paths and their hashes); invalid-input (2) for an unknown module or a malformed request; incompatible
// (2) for a cycle, a core version outside coreCompatibility, a capability conflict, an unsafe or colliding target,
// a missing integration point or a dependency version clash; recovery-pending (5) when the module lock cannot be
// read (nothing can be planned against it); internal-error (1) when a registry file does not have its manifest's
// SHA-256. Without --dry-run the command refuses (exit 2): applying a plan is not in this version of kata.
import {
  compareStrings,
  parseAddRequest,
  planAdd,
  type AddPlan,
  type InstalledState,
  type ModuleSpec,
  type Rejection,
} from '@katastudio/module-engine';
import { z } from 'zod';
import { GitCommitSchema, KebabIdSchema, NpmNameSchema, Pep440Schema, PypiNameSchema, SecretNameSchema, SemverSchema, Sha256Schema } from '../contracts/common.ts';
import { LOCK_PATH } from '../contracts/lock.ts';
import { CORE_CAPABILITIES, INTEGRATION_POINT_IDS, INTEGRATION_POINTS, type IntegrationPointId } from '../contracts/manifest.ts';
import type { Diagnostic } from '../contracts/output.ts';
import { ModuleSourcePathSchema, ProjectPathSchema, projectTargetProblem, relativePathProblem } from '../contracts/paths.ts';
import { defineCommand, type CommandResult } from '../cli/command.ts';
import { readLock } from '../cli/project.ts';
import type { VerifiedRegistry } from '../registry/verify.ts';

const ModuleRefSchema = KebabIdSchema.max(39);

export const AddDataSchema = z.strictObject({
  request: z.strictObject({ module: ModuleRefSchema, version: SemverSchema.nullable() }),
  engine: z.string().min(1).max(64).regex(/^[a-z0-9@./-]+$/),
  coreVersion: SemverSchema,
  registryCommit: GitCommitSchema,
  alreadyInstalled: z.boolean(),
  modules: z.array(
    z.strictObject({
      name: ModuleRefSchema,
      version: SemverSchema,
      manifestSha256: Sha256Schema,
      installSeq: z.int().min(0),
      reason: z.enum(['requested', 'dependency']),
      resolvedRequires: z.array(z.strictObject({ capability: KebabIdSchema, providedBy: KebabIdSchema })),
    }),
  ),
  files: z
    .array(z.strictObject({ path: ProjectPathSchema, module: ModuleRefSchema, source: ModuleSourcePathSchema('templates'), state: z.enum(['create', 'unchanged']) }))
    .meta({
      description:
        'every file the modules place, with its module and template, sorted by path: `create` is written (hashes are in `changes`); `unchanged` already exists with the template content, is not written and is recorded in the module lock as a file of that module (its hash is in `reads`)',
    }),
  integrationEdits: z
    .array(
      z.strictObject({
        module: ModuleRefSchema,
        point: z.enum(INTEGRATION_POINT_IDS),
        path: ProjectPathSchema,
        op: z.literal('insert-before-anchor'),
        source: ModuleSourcePathSchema('integration'),
        payloadSha256: Sha256Schema,
      }),
    )
    .meta({ description: 'edits of shared integration point files; their preimage is in `reads`, the edit itself is applied by the engine (E32-03)' }),
  dependencies: z.strictObject({
    npm: z.array(z.strictObject({ name: NpmNameSchema, version: SemverSchema, module: ModuleRefSchema, state: z.enum(['add', 'present']) })),
    pypi: z.array(z.strictObject({ name: PypiNameSchema, version: Pep440Schema, module: ModuleRefSchema })),
  }),
  migrations: z.array(z.strictObject({ module: ModuleRefSchema, engine: z.literal('drizzle-kit') })),
  requiredSecrets: z
    .array(z.strictObject({ module: ModuleRefSchema, name: SecretNameSchema, required: z.boolean() }))
    .meta({ description: 'names only; kata never reads or prints a secret value (ADR-025)' }),
  externalCapabilities: z.array(z.strictObject({ module: ModuleRefSchema, id: KebabIdSchema, required: z.boolean() })),
  reads: z
    .array(z.strictObject({ path: ProjectPathSchema, sha256: Sha256Schema.nullable() }))
    .meta({ description: 'paths the plan depends on without placing them, with the hash it was made against (null: must not exist)' }),
});
export type AddData = z.infer<typeof AddDataSchema>;

/** The verified bundled registry as the engine's input. Integration point paths come from the core contract. */
export function registryView(registry: VerifiedRegistry): { registryCommit: string; modules: ModuleSpec[] } {
  return {
    registryCommit: registry.registryCommit,
    modules: registry.modules.map(({ manifest: m, manifestSha256 }) => ({
      name: m.name,
      version: m.version,
      manifestSha256,
      coreCompatibility: m.coreCompatibility,
      requires: m.requires,
      provides: m.provides,
      conflicts: m.conflicts,
      dependencies: m.dependencies,
      files: m.files.map((f) => ({ source: f.source, target: f.target, sha256: f.sha256 })),
      integrationPoints: m.integrationPoints.map((p) => ({ point: p.point, path: INTEGRATION_POINTS[p.point], source: p.source, sha256: p.sha256 })),
      migration: m.migration.required ? { required: true, engine: m.migration.engine } : { required: false },
      requiredSecrets: m.requiredSecrets.map((s) => ({ name: s.name, required: s.required })),
      externalCapabilities: m.externalCapabilities.map((c) => ({ id: c.id, required: c.required })),
    })),
  };
}

function rejectionResult(r: Rejection): CommandResult<AddData> {
  return {
    status: r.status,
    dryRun: true,
    diagnostics: r.reasons.map((reason): Diagnostic => ({
      ruleId: reason.code === 'source-hash-mismatch' ? 'kata/registry-integrity' : `kata/${reason.code}`,
      severity: 'error',
      ...(reason.path !== undefined && relativePathProblem(reason.path) === null ? { sourcePath: reason.path } : {}),
      message: reason.message,
    })),
  };
}

function planData(plan: AddPlan): AddData {
  return {
    request: plan.request,
    engine: plan.engine,
    coreVersion: plan.coreVersion,
    registryCommit: plan.registryCommit,
    alreadyInstalled: plan.alreadyInstalled,
    modules: plan.modules,
    files: [
      ...plan.changes.map((c) => ({ path: c.path, module: c.module, source: c.source, state: 'create' as const })),
      ...plan.unchanged.map((u) => ({ path: u.path, module: u.module, source: u.source, state: 'unchanged' as const })),
    ].sort((a, b) => compareStrings(a.path, b.path)),
    integrationEdits: plan.integrationEdits.map((e) => ({ ...e, point: e.point as IntegrationPointId })),
    dependencies: plan.dependencies,
    migrations: plan.migrations.map((m) => ({ module: m.module, engine: 'drizzle-kit' as const })),
    requiredSecrets: plan.requiredSecrets,
    externalCapabilities: plan.externalCapabilities,
    reads: plan.reads,
  };
}

export const command = defineCommand<AddData>({
  name: 'add',
  summary: 'Plan adding an official module (--dry-run): resolution, files, conflicts and planDigest',
  description: [
    'Resolves <module> (or <module>@<version>) and the modules it requires against the registry bundled with kata and the module lock, and prints the add plan: the modules in install order, every file with its preimage and postimage SHA-256, the integration points, dependencies, migrations and secret names, and the planDigest that binds them. The same project state always gives the same plan and planDigest.',
    'A dependency cycle, a core version outside the module\'s coreCompatibility, an unknown module, a capability conflict or an unsafe target (a symlink, a path outside the project) is refused with the reason (exit 2). A file the module would place that already exists with other content is a conflict (exit 3); nothing is overwritten.',
    'Only --dry-run is available in this version: nothing is written to the project, its Git index or its database.',
  ],
  positionals: [{ name: 'module', required: true, description: 'module name, optionally with @<version>' }],
  options: {
    'dry-run': { type: 'boolean', description: 'plan only and print the plan; write nothing (required in this version)' },
  },
  requiresProject: true,
  dataSchema: AddDataSchema,
  run(context, args) {
    if (args.options['dry-run'] !== true)
      return {
        status: 'invalid-input',
        diagnostics: [{ ruleId: 'kata/apply-not-available', severity: 'error', message: 'applying a plan is not available in this version of kata; run kata add <module> --dry-run to see the plan' }],
      };
    const request = parseAddRequest(args.positionals[0] ?? '');
    if ('kind' in request) return rejectionResult(request);

    const root = context.projectRoot!;
    const lock = readLock(root);
    if (lock.kind === 'invalid') return { status: 'recovery-pending', dryRun: true, diagnostics: lock.diagnostics };
    const installed: InstalledState =
      lock.kind === 'absent'
        ? { coreVersion: null, modules: [] }
        : {
            coreVersion: lock.lock.coreVersion,
            modules: lock.lock.modules.map((m) => ({ name: m.name, version: m.version, manifestSha256: m.manifestSha256, installSeq: m.installSeq, files: m.files.map((f) => ({ path: f.path })) })),
          };

    const result = planAdd({
      registry: registryView(context.registry),
      registryRoot: context.registryRoot,
      installed,
      request,
      projectRoot: root,
      baseRevision: context.revision.base,
      lockPath: LOCK_PATH,
      targetProblem: projectTargetProblem,
      coreCapabilities: CORE_CAPABILITIES,
    });
    if (result.kind === 'rejected') return rejectionResult(result);

    const plan = result;
    const common = {
      dryRun: true,
      planDigest: plan.planDigest,
      changes: plan.changes.map((c) => ({ path: c.path, action: c.action, preimageSha256: c.preimageSha256, postimageSha256: c.postimageSha256 })),
      data: planData(plan),
    };
    if (plan.conflicts.length > 0)
      return {
        ...common,
        status: 'conflict',
        conflicts: plan.conflicts.map((c) => ({ path: c.path, expectedSha256: c.expectedSha256, actualSha256: c.actualSha256 })),
        diagnostics: plan.conflicts.map((c) => ({
          ruleId: 'kata/target-exists',
          severity: 'error',
          sourcePath: c.path,
          message: `${c.module} places ${c.path}, which already exists with other content. Nothing was changed; move or rename your file, then plan again.`,
        })),
      };
    if (plan.alreadyInstalled)
      return {
        ...common,
        status: 'already-applied',
        diagnostics: [{ ruleId: 'kata/already-installed', severity: 'info', message: `${plan.request.module}${plan.request.version ? `@${plan.request.version}` : ''} is already installed; the plan is a no-op` }],
      };
    return { ...common, status: 'planned', diagnostics: [] };
  },
  render(result) {
    const d = result.data;
    if (!d) return [];
    const lines = [`plan ${result.planDigest ?? ''}`, `core ${d.coreVersion}, registry ${d.registryCommit.slice(0, 12)}`];
    for (const m of d.modules) lines.push(`module ${m.name}@${m.version} (${m.reason}, install #${m.installSeq})`);
    for (const c of result.changes ?? []) lines.push(`  ${c.action} ${c.path}`);
    for (const f of d.files) if (f.state === 'unchanged') lines.push(`  unchanged ${f.path} (already in place, ${f.module})`);
    for (const c of result.conflicts ?? []) lines.push(`  CONFLICT ${c.path}`);
    for (const e of d.integrationEdits) lines.push(`  edit ${e.path} (${e.point}, ${e.module})`);
    for (const n of d.dependencies.npm) lines.push(`  npm ${n.name}@${n.version}${n.state === 'present' ? ' (already declared)' : ''}`);
    for (const p of d.dependencies.pypi) lines.push(`  pypi ${p.name}==${p.version}`);
    for (const m of d.migrations) lines.push(`  migration (${m.engine}) for ${m.module}`);
    for (const s of d.requiredSecrets) lines.push(`  secret ${s.name}${s.required ? '' : ' (optional)'} for ${s.module}; set it yourself, kata never reads it`);
    if (d.alreadyInstalled) lines.push('already installed: nothing to do');
    lines.push('dry-run: nothing was written');
    return lines;
  },
});
