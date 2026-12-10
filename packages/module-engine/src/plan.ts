// The add plan (E32-02, ADR-024 (1), ADR-040 (1)): a pure function of the resolution and a read-only snapshot of the
// project and the registry. The plan records, for every path it writes, the preimage (null: must not exist) and the
// postimage hash, and for every path it only reads the hash it was planned against; apply (E32-03) checks them
// again outside and inside the cooperative lock. planDigest is the SHA-256 of the plan as canonical JSON (fixed key
// order). Dry-run is only a view of this object; apply consumes the same object and never re-plans, so there is one
// implementation of what `kata add` does (no second code path for the dry-run).
//
// Scope of this version (E32-02): files a module places (create), the hashes of the integration point files, the
// project's package.json and the module lock as read inputs, the dependency, migration, secret-name and external
// capability declarations. The postimages of the shared files (the integration edit with its anchor, the package.json
// edit, the new module lock) are computed by the apply engine (E32-03, which fixes the anchor format, ADR-023 RISK);
// their preimages are bound here, so the plan cannot be applied to a project that changed after planning.
//
// Conflicts (exit 3): a file a module places already exists with other content. The same content is no change: the
// file is listed in `unchanged` with its module and template (apply records it in the module lock as a file of that
// module) and its hash is a read, so it must still be the same at apply. Refusals (exit 2): unsafe targets (a symlink
// anywhere on the path, a non-regular file, a name that differs from the one on disk only by case or Unicode
// normalization), two modules placing the same path, one placed path being an ancestor directory of another (a file
// and a directory cannot share a name; also against the files the module lock records, which may have been deleted
// from disk), a target recorded by an installed module, a missing integration point file, a dependency version that
// differs from the project's. A registry file whose bytes do not have its manifest's SHA-256 is a damaged kata
// installation (exit 1).
import { canonicalJson, compareStrings, sha256Hex } from './canonical.ts';
import { baselineTargetProblem, foldPath } from './paths.ts';
import type { Resolution, ResolvedRequirement } from './resolver.ts';
import type { AddRequest, InstalledState, PathState, ProjectSnapshot, Reason, RegistryView, Rejection } from './types.ts';

export const PLAN_SCHEMA_VERSION = 1;
/** Engine identifier recorded in the plan and the lock (`generator.engine`). Changing what a plan contains changes it. */
export const ENGINE_ID = '@katastudio/module-engine@0.0.0';
export const PACKAGE_JSON_PATH = 'package.json';

export interface PlannedFile {
  path: string;
  action: 'create';
  preimageSha256: null;
  postimageSha256: string;
  module: string;
  source: string;
}

/** A file a module places that is already in the project with exactly the template's content: no write, but it is the module's. */
export interface UnchangedFile {
  path: string;
  sha256: string;
  module: string;
  source: string;
}

export interface PlanConflict {
  path: string;
  /** null: the plan expects the path not to exist. */
  expectedSha256: string | null;
  actualSha256: string | null;
  module: string;
}

export interface AddPlan {
  schemaVersion: typeof PLAN_SCHEMA_VERSION;
  kind: 'kata.add-plan';
  engine: string;
  request: AddRequest;
  coreVersion: string;
  registryCommit: string;
  baseRevision: string | null;
  alreadyInstalled: boolean;
  modules: {
    name: string;
    version: string;
    manifestSha256: string;
    installSeq: number;
    reason: 'requested' | 'dependency';
    resolvedRequires: ResolvedRequirement[];
  }[];
  /** Sorted by path. */
  changes: PlannedFile[];
  /**
   * Sorted by path. Files of the modules that already exist with the template's content: not written, but recorded in
   * the module lock as files of `module` at apply. Their hash is also in `reads` (they must not change before apply).
   */
  unchanged: UnchangedFile[];
  /** Sorted by path. A plan with conflicts is reported and never applied. */
  conflicts: PlanConflict[];
  /** In install order, then manifest order. The postimage is computed at apply (E32-03). */
  integrationEdits: { module: string; point: string; path: string; op: 'insert-before-anchor'; source: string; payloadSha256: string }[];
  dependencies: {
    /** state `add`: package.json does not declare it yet; `present`: it declares exactly this version. */
    npm: { name: string; version: string; module: string; state: 'add' | 'present' }[];
    pypi: { name: string; version: string; module: string }[];
  };
  migrations: { module: string; engine: string }[];
  requiredSecrets: { module: string; name: string; required: boolean }[];
  externalCapabilities: { module: string; id: string; required: boolean }[];
  /** Paths the plan depends on without placing them; null: must not exist. Sorted by path. */
  reads: { path: string; sha256: string | null }[];
  planDigest: string;
}

export interface PlanOptions {
  /** Project-relative path of the module lock (`.studio/modules.lock.json`); read, never written by the plan. */
  lockPath: string;
  /** Additional rule for paths a module writes (the CLI passes the ADR-023 `projectTargetProblem`). */
  targetProblem?: (path: string) => string | null;
}

export const sourceKey = (module: string, version: string, source: string): string => `${module}@${version}/${source}`;

/** Every project path the plan needs a state for, and every registry source it needs a digest of. */
export function snapshotRequest(resolution: Resolution, options: Pick<PlanOptions, 'lockPath'>): {
  paths: string[];
  sources: { key: string; module: string; version: string; source: string }[];
} {
  const paths = new Set<string>([PACKAGE_JSON_PATH, options.lockPath]);
  const sources = new Map<string, { key: string; module: string; version: string; source: string }>();
  for (const { spec } of resolution.modules) {
    for (const f of spec.files) paths.add(f.target);
    for (const p of spec.integrationPoints) paths.add(p.path);
    for (const s of [...spec.files.map((f) => f.source), ...spec.integrationPoints.map((p) => p.source)]) {
      const key = sourceKey(spec.name, spec.version, s);
      sources.set(key, { key, module: spec.name, version: spec.version, source: s });
    }
  }
  return { paths: [...paths].sort(compareStrings), sources: [...sources.values()].sort((a, b) => compareStrings(a.key, b.key)) };
}

export function computePlanDigest(plan: Omit<AddPlan, 'planDigest'> | AddPlan): string {
  const rest: Partial<AddPlan> = { ...plan };
  delete rest.planDigest;
  return sha256Hex(canonicalJson(rest));
}

/** True when the plan's planDigest is the digest of its content (a plan read back from a file, ADR-024). */
export function verifyPlanDigest(plan: AddPlan): boolean {
  return /^[0-9a-f]{64}$/.test(plan.planDigest) && computePlanDigest(plan) === plan.planDigest;
}

const unsafeMessage: Record<string, string> = {
  'invalid-path': 'is not a safe project-relative path',
  symlink: 'is or is under a symbolic link (symlinks are never followed)',
  'ancestor-not-directory': 'has an ancestor that is not a directory',
  'not-regular-file': 'exists and is not a regular file',
  'case-collision-on-disk': 'differs from an existing name on disk only by case or Unicode normalization',
  unreadable: 'could not be read',
};

/** Builds the add plan, or the reasons it cannot be built. Pure: everything it reads is in its arguments. */
export function buildAddPlan(registry: RegistryView, installed: InstalledState, resolution: Resolution, snapshot: ProjectSnapshot, options: PlanOptions): AddPlan | Rejection {
  const integrity: Reason[] = [];
  const refusals: Reason[] = [];
  const state = (path: string): PathState => snapshot.paths[path] ?? { kind: 'unsafe', reason: 'unreadable' };
  const reads = new Map<string, string | null>();
  const unsafe = (path: string, s: PathState): s is Extract<PathState, { kind: 'unsafe' }> => {
    if (s.kind !== 'unsafe') return false;
    refusals.push({ code: 'unsafe-target', path, message: `${path} ${unsafeMessage[s.reason] ?? 'is unsafe'}` });
    return true;
  };
  const recordRead = (path: string): void => {
    const s = state(path);
    if (unsafe(path, s)) return;
    reads.set(path, s.kind === 'file' ? s.sha256 : null);
  };

  // Paths installed modules recorded in the lock, case-folded: a new module may not take them over.
  const lockedTargets = new Map<string, { module: string; path: string }>();
  for (const m of installed.modules) for (const f of m.files) lockedTargets.set(foldPath(f.path), { module: m.name, path: f.path });

  const changes: PlannedFile[] = [];
  const unchanged: UnchangedFile[] = [];
  const conflicts: PlanConflict[] = [];
  const integrationEdits: AddPlan['integrationEdits'] = [];
  const planned = new Map<string, { module: string; path: string }>(); // folded target -> module, spelling
  const npm = new Map<string, { version: string; module: string }>();
  const pypi = new Map<string, { version: string; module: string }>();
  const migrations: AddPlan['migrations'] = [];
  const requiredSecrets: AddPlan['requiredSecrets'] = [];
  const externalCapabilities: AddPlan['externalCapabilities'] = [];

  const checkSource = (module: string, version: string, source: string, expected: string): void => {
    const actual = snapshot.sources[sourceKey(module, version, source)];
    if (actual !== expected)
      integrity.push({ code: 'source-hash-mismatch', message: `registry file ${sourceKey(module, version, source)} ${actual === null || actual === undefined ? 'is missing or not a regular file' : 'does not have the SHA-256 its manifest lists'}` });
  };

  for (const { spec } of resolution.modules) {
    for (const f of spec.files) {
      checkSource(spec.name, spec.version, f.source, f.sha256);
      const problem = baselineTargetProblem(f.target) ?? options.targetProblem?.(f.target) ?? null;
      if (problem) {
        refusals.push({ code: 'unsafe-target', path: f.target, message: `${spec.name} places a file at a path kata never writes (${problem})` });
        continue;
      }
      const folded = foldPath(f.target);
      const other = planned.get(folded);
      if (other !== undefined) {
        refusals.push({ code: 'target-collision', path: f.target, message: `${spec.name} and ${other.module} both place ${f.target} (compared case-insensitively)` });
        continue;
      }
      planned.set(folded, { module: spec.name, path: f.target });
      const owner = lockedTargets.get(folded);
      if (owner !== undefined) {
        refusals.push({ code: 'target-collision', path: f.target, message: `${f.target} is recorded in the module lock as a file of ${owner.module}` });
        continue;
      }
      const s = state(f.target);
      if (unsafe(f.target, s)) continue;
      if (s.kind === 'missing') changes.push({ path: f.target, action: 'create', preimageSha256: null, postimageSha256: f.sha256, module: spec.name, source: f.source });
      else if (s.sha256 === f.sha256) {
        // Already in place: no write, but it is this module's file (lock) and it must stay so until apply (read).
        unchanged.push({ path: f.target, sha256: s.sha256, module: spec.name, source: f.source });
        reads.set(f.target, s.sha256);
      }
      else conflicts.push({ path: f.target, expectedSha256: null, actualSha256: s.sha256, module: spec.name });
    }
    for (const p of spec.integrationPoints) {
      checkSource(spec.name, spec.version, p.source, p.sha256);
      const s = state(p.path);
      if (unsafe(p.path, s)) continue;
      if (s.kind === 'missing') {
        refusals.push({ code: 'integration-point-missing', path: p.path, message: `${spec.name} edits integration point ${p.point}, but ${p.path} does not exist in this project` });
        continue;
      }
      reads.set(p.path, s.sha256);
      integrationEdits.push({ module: spec.name, point: p.point, path: p.path, op: 'insert-before-anchor', source: p.source, payloadSha256: p.sha256 });
    }
    for (const [name, version] of Object.entries(spec.dependencies.npm)) {
      const other = npm.get(name);
      if (other && other.version !== version)
        refusals.push({ code: 'dependency-version-conflict', message: `${spec.name} needs npm ${name}@${version}, ${other.module} needs ${name}@${other.version}` });
      else if (!other) npm.set(name, { version, module: spec.name });
    }
    for (const [name, version] of Object.entries(spec.dependencies.pypi)) {
      const other = pypi.get(name);
      if (other && other.version !== version)
        refusals.push({ code: 'dependency-version-conflict', message: `${spec.name} needs PyPI ${name}==${version}, ${other.module} needs ${name}==${other.version}` });
      else if (!other) pypi.set(name, { version, module: spec.name });
    }
    if (spec.migration.required) migrations.push({ module: spec.name, engine: spec.migration.engine ?? 'unspecified' });
    for (const s of spec.requiredSecrets) requiredSecrets.push({ module: spec.name, name: s.name, required: s.required });
    for (const c of spec.externalCapabilities) externalCapabilities.push({ module: spec.name, id: c.id, required: c.required });
  }

  // File/directory collisions: a placed path may not be a proper ancestor of another placed path, nor of a path the
  // module lock records, nor lie under one (compared folded). The snapshot only sees what is on disk now, so a plan
  // that creates both `lib/x` and `lib/x/y` (or creates `lib/x/y` where the lock records a since-deleted file `lib/x`)
  // would pass every per-path check and could never be applied.
  const ancestorsOf = (folded: string): string[] => {
    const segments = folded.split('/');
    return segments.slice(1).map((_, i) => segments.slice(0, i + 1).join('/'));
  };
  for (const [folded, { module, path }] of planned) {
    for (const a of ancestorsOf(folded)) {
      const other = planned.get(a);
      if (other !== undefined)
        refusals.push({ code: 'target-collision', path, message: `${other.module} places a file at ${other.path} and ${module} places ${path} under it (a path cannot be both a file and a directory)` });
      const owner = lockedTargets.get(a);
      if (owner !== undefined)
        refusals.push({ code: 'target-collision', path, message: `${module} places ${path} under ${owner.path}, which the module lock records as a file of ${owner.module}` });
    }
  }
  for (const [folded, owner] of lockedTargets)
    for (const a of ancestorsOf(folded)) {
      const other = planned.get(a);
      if (other !== undefined)
        refusals.push({ code: 'target-collision', path: other.path, message: `${other.module} places a file at ${other.path}, but the module lock records ${owner.path} under it as a file of ${owner.module}` });
    }

  // package.json: the npm dependencies are compared with what the project declares. A version string that differs in
  // any way (a range, another version) is refused rather than interpreted. The project's own version is not echoed.
  const npmRows: AddPlan['dependencies']['npm'] = [];
  const declared = snapshot.npmDependencies;
  if (npm.size > 0 && typeof declared === 'string')
    refusals.push({ code: 'package-json-unreadable', path: PACKAGE_JSON_PATH, message: `the modules declare npm dependencies, but ${PACKAGE_JSON_PATH} is ${declared === 'missing' ? 'missing' : 'not readable JSON with string dependency versions'}` });
  else
    for (const [name, { version, module }] of [...npm].sort(([a], [b]) => compareStrings(a, b))) {
      const current = typeof declared === 'string' ? undefined : Object.hasOwn(declared, name) ? declared[name] : undefined;
      if (current === undefined) npmRows.push({ name, version, module, state: 'add' });
      else if (current === version) npmRows.push({ name, version, module, state: 'present' });
      else refusals.push({ code: 'dependency-version-conflict', path: PACKAGE_JSON_PATH, message: `${module} needs npm ${name}@${version}, and ${PACKAGE_JSON_PATH} already declares ${name} with another version` });
    }
  recordRead(PACKAGE_JSON_PATH);
  recordRead(options.lockPath);

  if (integrity.length > 0) return { kind: 'rejected', status: 'internal-error', reasons: integrity };
  if (refusals.length > 0) return { kind: 'rejected', status: 'incompatible', reasons: refusals };

  const byPath = <T extends { path: string }>(a: T, b: T) => compareStrings(a.path, b.path);
  const plan: Omit<AddPlan, 'planDigest'> = {
    schemaVersion: PLAN_SCHEMA_VERSION,
    kind: 'kata.add-plan',
    engine: ENGINE_ID,
    request: { module: resolution.request.module, version: resolution.request.version },
    coreVersion: resolution.coreVersion,
    registryCommit: registry.registryCommit,
    baseRevision: snapshot.baseRevision,
    alreadyInstalled: resolution.alreadyInstalled,
    modules: resolution.modules.map((m) => ({
      name: m.spec.name,
      version: m.spec.version,
      manifestSha256: m.spec.manifestSha256,
      installSeq: m.installSeq,
      reason: m.reason,
      resolvedRequires: m.resolvedRequires,
    })),
    changes: changes.sort(byPath),
    unchanged: unchanged.sort(byPath),
    conflicts: conflicts.sort(byPath),
    integrationEdits,
    dependencies: { npm: npmRows, pypi: [...pypi].sort(([a], [b]) => compareStrings(a, b)).map(([name, { version, module }]) => ({ name, version, module })) },
    migrations,
    requiredSecrets,
    externalCapabilities,
    reads: [...reads].map(([path, sha256]) => ({ path, sha256 })).sort(byPath),
  };
  return { ...plan, planDigest: computePlanDigest(plan) };
}
