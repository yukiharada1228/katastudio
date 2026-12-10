// Dependency resolver of `kata add` (E32-02, ADR-023, design §22.3). A pure function of the registry, what the
// module lock says is installed and the request: no I/O, no clock, no randomness, and no dependence on the order of
// the registry index, of the lock or of the capability lists (everything is visited in sorted order), so the same
// inputs always give the same resolution.
//
// Rules:
// - A capability is satisfied by core (`core`, `database`), by an installed module, or by a module added in the same
//   plan. A missing capability pulls in the one registry module that provides it; two or more candidate modules are
//   ambiguous and refused (the resolver never guesses which one the user wants).
// - Providers come before the modules that require them (install order). A module that needs itself through its
//   requirements is a cycle and is refused with the cycle spelled out.
// - Each module's `coreCompatibility` must contain the project's core version. Without a version (`kata add auth`)
//   the highest release (not a pre-release) whose range contains the core version is chosen; an explicit version is
//   taken as it is or refused.
// - A capability has at most one provider, and nothing in the result may provide a capability that an added or
//   installed module declares in `conflicts` (in both directions).
// - The requested version already installed is a no-op; another installed version is refused (changing versions is
//   `kata update`, P1). Every installed module must be known to the registry by name, version and manifest SHA-256,
//   since its manifest is what tells which capabilities it provides.
import { compareStrings } from './canonical.ts';
import { compareSemver, isPrerelease, satisfies } from './semver.ts';
import type { AddRequest, InstalledState, ModuleSpec, Reason, RegistryView, Rejection } from './types.ts';

/** Capabilities the core template provides (CORE_CAPABILITIES of the ADR-023 manifest contract). */
export const DEFAULT_CORE_CAPABILITIES: readonly string[] = ['core', 'database'];

const KEBAB = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const SEMVER_SHAPE = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export interface ResolvedRequirement {
  capability: string;
  /** "core" for a core capability, otherwise the name of the providing module (installed or added in this plan). */
  providedBy: string;
}

export interface ResolvedModule {
  spec: ModuleSpec;
  reason: 'requested' | 'dependency';
  installSeq: number;
  resolvedRequires: ResolvedRequirement[];
}

export interface Resolution {
  kind: 'resolved';
  request: AddRequest;
  coreVersion: string;
  /** True when the requested module is already installed at the requested version: the plan is a no-op. */
  alreadyInstalled: boolean;
  /** Modules to add, providers first. Empty when alreadyInstalled. */
  modules: ResolvedModule[];
}

export interface ResolveOptions {
  coreCapabilities?: readonly string[];
}

const reject = (status: Rejection['status'], reasons: Reason[]): Rejection => ({ kind: 'rejected', status, reasons });

/** Parses `name` or `name@version`. The input is not echoed in the reason: it is whatever the user typed. */
export function parseAddRequest(arg: string): AddRequest | Rejection {
  const at = arg.indexOf('@');
  const name = at < 0 ? arg : arg.slice(0, at);
  const version = at < 0 ? null : arg.slice(at + 1);
  if (!KEBAB.test(name) || name.length > 39 || (version !== null && (!SEMVER_SHAPE.test(version) || version.length > 64)))
    return reject('invalid-input', [{ code: 'invalid-request', message: 'the module must be given as <name> or <name>@<version> (lower-case kebab-case name, semantic version)' }]);
  return { module: name, version };
}

export function resolveAdd(registry: RegistryView, installed: InstalledState, request: AddRequest, options: ResolveOptions = {}): Resolution | Rejection {
  const core = new Set(options.coreCapabilities ?? DEFAULT_CORE_CAPABILITIES);
  if (!KEBAB.test(request.module) || (request.version !== null && !SEMVER_SHAPE.test(request.version)))
    return reject('invalid-input', [{ code: 'invalid-request', message: 'the module must be given as <name> or <name>@<version>' }]);

  // Registry versions by name, highest first (independent of the index order).
  const byName = new Map<string, ModuleSpec[]>();
  for (const m of registry.modules) byName.set(m.name, [...(byName.get(m.name) ?? []), m]);
  for (const list of byName.values()) list.sort((a, b) => compareSemver(b.version, a.version));

  const versions = byName.get(request.module);
  if (!versions) return reject('invalid-input', [{ code: 'unknown-module', message: `${request.module} is not a module of the registry bundled with this kata CLI` }]);

  // 1. Installed modules: each must be the exact registry entry, which tells what it provides and conflicts with.
  const installedSpecs: ModuleSpec[] = [];
  const unrecognized: Reason[] = [];
  for (const m of [...installed.modules].sort((a, b) => a.installSeq - b.installSeq || compareStrings(a.name, b.name))) {
    const spec = byName.get(m.name)?.find((s) => s.version === m.version && s.manifestSha256 === m.manifestSha256);
    if (spec) installedSpecs.push(spec);
    else
      unrecognized.push({
        code: 'unrecognized-module',
        message: `installed module ${m.name}@${m.version} is not in the registry bundled with this kata CLI (name, version or manifest SHA-256 differs), so what it provides is unknown`,
      });
  }
  if (unrecognized.length > 0) return reject('incompatible', unrecognized);

  // 2. Core version: required to evaluate coreCompatibility; never guessed.
  if (installed.coreVersion === null)
    return reject('incompatible', [{ code: 'core-version-unknown', message: 'the project records no core template version (no module lock), so module compatibility cannot be checked' }]);
  const coreVersion = installed.coreVersion;
  const compatible = (spec: ModuleSpec): boolean => {
    const r = satisfies(coreVersion, spec.coreCompatibility);
    return r.ok && r.satisfied;
  };

  // 3. The requested module.
  const present = installed.modules.find((m) => m.name === request.module);
  if (present && present.version === request.version) return { kind: 'resolved', request, coreVersion, alreadyInstalled: true, modules: [] };
  let requested: ModuleSpec | undefined;
  if (request.version !== null) {
    requested = versions.find((s) => s.version === request.version);
    if (!requested) return reject('invalid-input', [{ code: 'unknown-module', message: `${request.module}@${request.version} is not in the registry bundled with this kata CLI` }]);
    if (!compatible(requested))
      return reject('incompatible', [{ code: 'core-incompatible', message: `${requested.name}@${requested.version} requires core ${requested.coreCompatibility}; this project has core ${coreVersion}` }]);
  } else {
    requested = versions.find((s) => !isPrerelease(s.version) && compatible(s));
    if (!requested && !present)
      return reject('incompatible', [
        { code: 'core-incompatible', message: `no release of ${request.module} supports core ${coreVersion} (${versions.map((s) => `${s.version}: ${s.coreCompatibility}`).join(', ')})` },
      ]);
  }
  if (present) {
    if (!requested)
      return reject('incompatible', [{ code: 'version-installed', message: `${present.name}@${present.version} is installed and no release of ${present.name} supports core ${coreVersion}` }]);
    if (present.version === requested.version) return { kind: 'resolved', request, coreVersion, alreadyInstalled: true, modules: [] };
    return reject('incompatible', [
      { code: 'version-installed', message: `${present.name}@${present.version} is installed; kata add does not change the version of an installed module (${requested.version} requested)` },
    ]);
  }
  if (!requested) throw new Error('unreachable: a requested version was either chosen or refused');

  // 4. Requirements, depth first in sorted order; providers are appended before the modules that need them.
  const providerOf = new Map<string, string>(); // capability -> provider (core or installed)
  for (const c of core) providerOf.set(c, 'core');
  for (const s of installedSpecs) for (const c of s.provides) if (!providerOf.has(c)) providerOf.set(c, s.name);
  const installedNames = new Set(installedSpecs.map((s) => s.name));
  const state = new Map<string, 'visiting' | 'done'>();
  const added: { spec: ModuleSpec; reason: 'requested' | 'dependency'; resolvedRequires: ResolvedRequirement[] }[] = [];
  const addedProvider = new Map<string, string>(); // capability -> module added in this plan

  const visit = (spec: ModuleSpec, reason: 'requested' | 'dependency', chain: string[]): Rejection | null => {
    state.set(spec.name, 'visiting');
    const resolvedRequires: ResolvedRequirement[] = [];
    for (const capability of [...new Set(spec.requires)].sort(compareStrings)) {
      const existing = providerOf.get(capability) ?? addedProvider.get(capability);
      if (existing !== undefined) {
        resolvedRequires.push({ capability, providedBy: existing });
        continue;
      }
      const candidates = [...byName.keys()].filter((n) => !installedNames.has(n) && byName.get(n)!.some((s) => s.provides.includes(capability))).sort(compareStrings);
      if (candidates.length === 0)
        return reject('incompatible', [{ code: 'unsatisfied-requirement', message: `${spec.name}@${spec.version} requires ${capability}, which neither core, an installed module nor a registry module provides` }]);
      if (candidates.length > 1)
        return reject('incompatible', [
          { code: 'ambiguous-provider', message: `${spec.name}@${spec.version} requires ${capability}, which several modules provide (${candidates.join(', ')}); add the one you want first` },
        ]);
      const providerName = candidates[0]!;
      if (state.get(providerName) === 'visiting') {
        const from = chain.indexOf(providerName);
        const cycle = [...chain.slice(from), spec.name, providerName];
        return reject('incompatible', [{ code: 'dependency-cycle', message: `dependency cycle: ${cycle.join(' -> ')} (via ${capability})` }]);
      }
      const provider = byName.get(providerName)!.find((s) => s.provides.includes(capability) && !isPrerelease(s.version) && compatible(s));
      if (!provider)
        return reject('incompatible', [
          { code: 'core-incompatible', message: `${spec.name}@${spec.version} requires ${capability} from ${providerName}, and no release of ${providerName} that provides it supports core ${coreVersion}` },
        ]);
      const failed = visit(provider, 'dependency', [...chain, spec.name]);
      if (failed) return failed;
      resolvedRequires.push({ capability, providedBy: providerName });
    }
    state.set(spec.name, 'done');
    added.push({ spec, reason, resolvedRequires });
    for (const c of spec.provides) if (!addedProvider.has(c)) addedProvider.set(c, spec.name);
    return null;
  };
  const failed = visit(requested, 'requested', []);
  if (failed) return failed;

  // 5. One provider per capability, and no declared conflict between anything present after the add.
  const conflicts: Reason[] = [];
  const everyone = [...installedSpecs.map((spec) => ({ spec, isNew: false })), ...added.map((a) => ({ spec: a.spec, isNew: true }))];
  const owner = new Map<string, string>();
  for (const c of core) owner.set(c, 'core');
  for (const { spec, isNew } of everyone)
    for (const c of [...spec.provides].sort(compareStrings)) {
      const other = owner.get(c);
      if (other !== undefined && isNew) conflicts.push({ code: 'capability-conflict', message: `${spec.name}@${spec.version} provides ${c}, which ${other} already provides` });
      if (other === undefined) owner.set(c, spec.name);
    }
  for (const { spec, isNew } of everyone)
    for (const c of [...spec.conflicts].sort(compareStrings)) {
      const providers = everyone.filter((o) => o.spec.name !== spec.name && o.spec.provides.includes(c));
      const fromCore = core.has(c);
      // An installed pair was already accepted; report only conflicts that this add introduces.
      const relevant = providers.filter((p) => isNew || p.isNew);
      if (isNew && fromCore) conflicts.push({ code: 'capability-conflict', message: `${spec.name}@${spec.version} conflicts with ${c}, which core provides` });
      for (const p of relevant) conflicts.push({ code: 'capability-conflict', message: `${spec.name}@${spec.version} conflicts with ${c}, which ${p.spec.name}@${p.spec.version} provides` });
    }
  if (conflicts.length > 0) return reject('incompatible', conflicts);

  const firstSeq = installed.modules.reduce((max, m) => Math.max(max, m.installSeq + 1), 0);
  return {
    kind: 'resolved',
    request,
    coreVersion,
    alreadyInstalled: false,
    modules: added.map((a, i) => ({ ...a, installSeq: firstSeq + i })),
  };
}
