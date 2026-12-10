// `kata add` planning in one call: resolve (pure) -> read-only snapshot of exactly the paths and registry files the
// resolution needs -> build the plan (pure). Dry-run prints the result; apply (E32-03) will take the same plan.
import { buildAddPlan, type AddPlan, type PlanOptions } from './plan.ts';
import { resolveAdd, type ResolveOptions } from './resolver.ts';
import { takeSnapshot } from './snapshot.ts';
import type { AddRequest, InstalledState, RegistryView, Rejection } from './types.ts';

export interface PlanAddInput extends PlanOptions, ResolveOptions {
  registry: RegistryView;
  registryRoot: string;
  installed: InstalledState;
  request: AddRequest;
  projectRoot: string;
  baseRevision: string | null;
}

export type PlanAddResult = AddPlan | Rejection;

export function planAdd(input: PlanAddInput): PlanAddResult {
  const resolution = resolveAdd(input.registry, input.installed, input.request, input.coreCapabilities ? { coreCapabilities: input.coreCapabilities } : {});
  if (resolution.kind === 'rejected') return resolution;
  const snapshot = takeSnapshot({
    projectRoot: input.projectRoot,
    registryRoot: input.registryRoot,
    baseRevision: input.baseRevision,
    resolution,
    lockPath: input.lockPath,
  });
  return buildAddPlan(input.registry, input.installed, resolution, snapshot, {
    lockPath: input.lockPath,
    ...(input.targetProblem ? { targetProblem: input.targetProblem } : {}),
  });
}
