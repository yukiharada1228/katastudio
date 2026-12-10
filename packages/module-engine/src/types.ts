// Inputs and outputs of the module engine. The engine does not depend on @katastudio/cli (the CLI depends on the
// engine, and npm workspaces must not form a cycle), so its inputs are plain structural types. The CLI builds them
// from the ADR-023 contracts it has already validated (ModuleManifestSchema, ModuleLockSchema, the verified bundled
// registry); every field here has the same meaning as the field of the same name in packages/cli/src/contracts/.

/** One module version of the registry, from its verified manifest. */
export interface ModuleSpec {
  name: string;
  version: string;
  /** SHA-256 of the manifest bytes (what the registry index pins). */
  manifestSha256: string;
  coreCompatibility: string;
  requires: readonly string[];
  provides: readonly string[];
  conflicts: readonly string[];
  dependencies: { npm: Readonly<Record<string, string>>; pypi: Readonly<Record<string, string>> };
  /** Template files: `source` inside the module directory, `target` in the project, `sha256` of the template bytes. */
  files: readonly { source: string; target: string; sha256: string }[];
  /** Integration points with the project file the core template fixes for each (`path`). */
  integrationPoints: readonly { point: string; path: string; source: string; sha256: string }[];
  migration: { required: boolean; engine?: string };
  requiredSecrets: readonly { name: string; required: boolean }[];
  externalCapabilities: readonly { id: string; required: boolean }[];
}

export interface RegistryView {
  registryCommit: string;
  modules: readonly ModuleSpec[];
}

/** What the module lock says is installed (ModuleLock, reduced to what resolving and planning need). */
export interface InstalledState {
  /** Version of the core template; null when the project records none (no module lock). */
  coreVersion: string | null;
  modules: readonly {
    name: string;
    version: string;
    manifestSha256: string;
    installSeq: number;
    files: readonly { path: string }[];
  }[];
}

/** `kata add <module>[@<version>]`. */
export interface AddRequest {
  module: string;
  version: string | null;
}

/** State of one project path as read (never followed through a symlink). */
export type PathState =
  | { kind: 'missing' }
  | { kind: 'file'; sha256: string }
  | { kind: 'unsafe'; reason: UnsafePathReason };

export type UnsafePathReason =
  | 'invalid-path'
  | 'symlink'
  | 'ancestor-not-directory'
  | 'not-regular-file'
  | 'case-collision-on-disk'
  | 'unreadable';

/** The read-only view of the project a plan is made against (snapshot.ts). */
export interface ProjectSnapshot {
  /** HEAD when the snapshot was taken; null outside Git or before the first commit. */
  baseRevision: string | null;
  /** Every path the plan reads or writes, by its exact (NFC, POSIX) spelling. */
  paths: Readonly<Record<string, PathState>>;
  /**
   * npm dependencies declared by the project's root package.json (dependencies and devDependencies), or 'missing'
   * / 'unreadable'. Names and version strings only; nothing else of the file is kept.
   */
  npmDependencies: Readonly<Record<string, string>> | 'missing' | 'unreadable';
  /** SHA-256 of each registry source the plan places, keyed `<module>@<version>/<source>`; null: missing or not a regular file. */
  sources: Readonly<Record<string, string | null>>;
}

/** Engine-level reason codes. The CLI reports them as `kata/<code>` diagnostics. */
export type ReasonCode =
  | 'invalid-request'
  | 'unknown-module'
  | 'unrecognized-module'
  | 'core-version-unknown'
  | 'core-incompatible'
  | 'version-installed'
  | 'dependency-cycle'
  | 'unsatisfied-requirement'
  | 'ambiguous-provider'
  | 'capability-conflict'
  | 'target-collision'
  | 'unsafe-target'
  | 'integration-point-missing'
  | 'dependency-version-conflict'
  | 'package-json-unreadable'
  | 'source-hash-mismatch'
  | 'target-exists';

export interface Reason {
  code: ReasonCode;
  /** Human-readable; built only from registry names, capability IDs, versions and paths, never from file content. */
  message: string;
  path?: string;
}

/**
 * Why a request is refused before any plan exists. `invalid-input` (exit 2): the request names nothing the registry
 * has. `incompatible` (exit 2): the registry has it but it cannot be added to this project. `internal-error` (exit 1):
 * the registry does not match its own manifests (a damaged kata installation, ADR-023 (5)).
 */
export interface Rejection {
  kind: 'rejected';
  status: 'invalid-input' | 'incompatible' | 'internal-error';
  reasons: Reason[];
}
