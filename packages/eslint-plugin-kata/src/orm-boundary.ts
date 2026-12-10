// The persistence layer boundary of the db policy (ADR-019, ADR-041, DB-10): Domain, Application and Presentation
// must not depend on the ORM, a database driver or persistence code, directly or through a type-only import.
//
// This entry does NOT analyse dependencies itself. It runs the rule evaluation of E16-01 (@katastudio/analyzer-ts,
// architecture/rules.json: layers, allowed layer edges, allowed external packages per layer) and selects the
// diagnostics that concern persistence: an edge to an ORM or driver package, to the DB binding types
// (@cloudflare/workers-types) or to the file that declares the app's bindings, an edge to a file of a persistence
// layer, and every `unknown` diagnostic (an import that could not be resolved may hide such a dependency, so it never
// passes). Type-only imports are edges too (E16-01), so `import type { users } from '../adapters/schema'` in a
// domain file is found. Exported separately from the ESLint plugin so that loading the rules does not load the
// analyzer.
import { checkArchitecture, type ArchitectureDiagnostic, type CheckOptions } from '@katastudio/analyzer-ts';
import { classifyFile, type RulesIssue } from '@katastudio/graph-contract';
import { DRIVER_MODULES } from './policy/catalog.ts';

/** Packages that are the ORM or a database driver (an edge to them from a non-persistence layer is a violation). */
export const ORM_PACKAGES: readonly string[] = ['drizzle-orm', 'drizzle-kit', ...DRIVER_MODULES];
/** Packages that declare the DB binding types (D1Database, …): the binding is persistence too (ADR-019 D-2 (a)). */
export const BINDING_PACKAGES: readonly string[] = ['@cloudflare/workers-types'];

export interface OrmBoundaryOptions extends CheckOptions {
  /** layers of architecture/rules.json that hold persistence code (default: adapter, db-schema, composition) */
  persistenceLayers?: readonly string[];
  /**
   * files (project-relative paths) that declare the DB binding of the app, whatever layer they are in (default:
   * apps/api/src/bindings.ts and the wrangler-generated apps/api/src/worker-configuration.d.ts)
   */
  bindingFiles?: readonly string[];
}

export type OrmBoundaryReason = 'orm-package' | 'binding-package' | 'persistence-file' | 'binding-file' | 'unresolved';

export interface OrmBoundaryFinding extends ArchitectureDiagnostic {
  reason: OrmBoundaryReason;
}

export type OrmBoundaryResult =
  | { ok: true; passed: boolean; findings: OrmBoundaryFinding[] }
  /** architecture/rules.json is invalid or unreadable: nothing was checked, which is a failure */
  | { ok: false; issues: RulesIssue[] };

const DEFAULT_PERSISTENCE_LAYERS = ['adapter', 'db-schema', 'composition'];
const DEFAULT_BINDING_FILES = ['apps/api/src/bindings.ts', 'apps/api/src/worker-configuration.d.ts'];

const packageOf = (target: string): string | null => (target.startsWith('external:') ? target.slice('external:'.length) : null);

export function isOrmPackage(name: string): boolean {
  return ORM_PACKAGES.some((p) => name === p || name.startsWith(`${p}/`));
}

export function isBindingPackage(name: string): boolean {
  return BINDING_PACKAGES.some((p) => name === p || name.startsWith(`${p}/`));
}

/** Checks the persistence boundary of the project at `root` with its architecture/rules.json (E16-01). */
export function checkOrmBoundary(root: string, options: OrmBoundaryOptions): OrmBoundaryResult {
  const { persistenceLayers = DEFAULT_PERSISTENCE_LAYERS, bindingFiles = DEFAULT_BINDING_FILES, ...check } = options;
  const result = checkArchitecture(root, check);
  if (!result.ok) return result;
  const persistence = new Set(persistenceLayers);
  const bindings = new Set(bindingFiles);
  const findings: OrmBoundaryFinding[] = [];
  for (const d of result.report.diagnostics) {
    if (d.status === 'waived') continue;
    if (d.status === 'unknown') {
      findings.push({ ...d, reason: 'unresolved' });
      continue;
    }
    if (d.targetPath === null) continue;
    const pkg = packageOf(d.targetPath);
    if (pkg !== null) {
      if (isOrmPackage(pkg)) findings.push({ ...d, reason: 'orm-package' });
      // the bindings file itself is where the binding type is declared; whether its layer may import the type
      // package is the E16-01 rules' concern (externals), not the persistence boundary's
      else if (isBindingPackage(pkg) && !(d.sourcePath !== null && bindings.has(d.sourcePath))) findings.push({ ...d, reason: 'binding-package' });
      continue;
    }
    if (bindings.has(d.targetPath)) {
      findings.push({ ...d, reason: 'binding-file' });
      continue;
    }
    const c = classifyFile(result.rules, d.targetPath);
    if (c.status === 'classified' && persistence.has(c.layer)) findings.push({ ...d, reason: 'persistence-file' });
  }
  return { ok: true, passed: findings.length === 0, findings };
}
