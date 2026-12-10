// @katastudio/module-engine: plan side of `kata add` (E32-02). Apply, journal and recovery follow in E32-03.
export * from './types.ts';
export { canonicalJson, sha256Hex, compareStrings } from './canonical.ts';
export { compareSemver, parseSemver, satisfies } from './semver.ts';
export { baselineTargetProblem, foldPath, pathProblem } from './paths.ts';
export { DEFAULT_CORE_CAPABILITIES, parseAddRequest, resolveAdd, type ResolveOptions, type Resolution, type ResolvedModule, type ResolvedRequirement } from './resolver.ts';
export {
  buildAddPlan,
  computePlanDigest,
  ENGINE_ID,
  PACKAGE_JSON_PATH,
  PLAN_SCHEMA_VERSION,
  snapshotRequest,
  sourceKey,
  verifyPlanDigest,
  type AddPlan,
  type PlanConflict,
  type PlannedFile,
  type PlanOptions,
} from './plan.ts';
export { readNpmDependencies, readPathState, takeSnapshot, type SnapshotInput } from './snapshot.ts';
export { planAdd, type PlanAddInput, type PlanAddResult } from './add.ts';
