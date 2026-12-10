// Stage 1: import edges of a TypeScript project (file -> file / external package), runtime or type-only, each with
// a resolution status. Rules are not used here.
//
// Resolution (ADR-052, docs/spikes/E13-03.md §7):
// - `node:` specifiers are builtins (external, by the full specifier).
// - Everything else goes through `ts.resolveModuleName` with the Program's options and resolution mode, never
//   through the symbol of the specifier.
// - A bare specifier whose resolved file's real path is under node_modules (or outside the root) is an external
//   package named after the specifier (`@trpc/server/x` -> `@trpc/server`); a real path inside the root (tsconfig
//   `paths`, a workspace package symlinked from node_modules to a project directory) is an edge to that file, even
//   though TypeScript flags the latter `isExternalLibraryImport`.
// - A code file reached by an edge but not in the Program is listed in otherCodeFiles (even when the enumeration
//   ignores its directory) so that the evaluator fails it as unknown.
// - Not resolved: a relative specifier to an existing non-TypeScript file (`./a.css`) is an edge to that file, other
//   relative specifiers are `unresolved` (file-not-found). A bare specifier that matches a `paths` key is
//   `unresolved` (module-not-found, a broken alias); any other bare specifier is an external package that is not
//   installed (`installed: false`).
// - A file with syntax errors is `failed`: its own imports are not reported, and imports of it are `unknown`
//   (parse-error), never guessed (fixture syntax-error).
import { existsSync, realpathSync, statSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { DEFAULT_LIMITS, arrange, countLines, enumerateFiles, revisionOfFiles, type VisitOrder } from '@katastudio/analyzer-core';
import { compareStrings, isCodeFile, isTypeOnlyEdge, toContractPath } from '@katastudio/graph-contract';
import { collectImports, loadProject, matchesPathsAlias, ProjectConfigError, syntaxErrors, type RawImport, type SourceFile } from './engine.ts';
import type { EdgeResolution, ExtractedFile, Extraction, ImportEdge, SourceRange } from './types.ts';

export interface ExtractOptions {
  /** project-relative tsconfig path (default `tsconfig.json`) */
  tsconfig?: string;
  /** files above this size are not parsed (`huge`); default analyzer-core DEFAULT_LIMITS.maxFileBytes */
  maxFileBytes?: number;
  /** visit order of the files (determinism tests); the output must not depend on it */
  order?: VisitOrder;
}

const RELATIVE = /^\.\.?(?:\/|$)/;
const isPathSpecifier = (s: string): boolean => RELATIVE.test(s) || s.startsWith('/');

/** The package name of a bare specifier: `@scope/name/sub` -> `@scope/name`, `name/sub` -> `name`. */
export function packageNameOf(specifier: string): string {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : (parts[0] ?? specifier);
}

const compareRange = (a: SourceRange, b: SourceRange): number =>
  a.startLine - b.startLine || a.startColumn - b.startColumn || a.endLine - b.endLine || a.endColumn - b.endColumn;

export function compareEdges(a: ImportEdge, b: ImportEdge): number {
  return compareStrings(a.from, b.from) || compareRange(a.range, b.range) || compareStrings(a.kind, b.kind) || compareStrings(a.specifier ?? '', b.specifier ?? '');
}

/**
 * Extracts the files and import edges of the project at `root` from its tsconfig Program. Throws
 * ProjectConfigError when the tsconfig is missing or invalid (a configuration error, not an analysis result).
 */
export function extractImports(root: string, options: ExtractOptions = {}): Extraction {
  const realRoot = realpathSync(resolve(root));
  const tsconfigRel = options.tsconfig ?? 'tsconfig.json';
  const configPath = resolve(realRoot, tsconfigRel);
  if (!existsSync(configPath)) throw new ProjectConfigError(`tsconfig not found: ${tsconfigRel}`);
  const maxFileBytes = options.maxFileBytes ?? DEFAULT_LIMITS.maxFileBytes;
  const order = options.order;

  /** project-relative contract path of an absolute path inside the root, or null (outside, node_modules, invalid) */
  const relOf = (abs: string, allowNodeModules = false): string | null => {
    const r = relative(realRoot, abs);
    if (r === '' || r.startsWith('..') || isAbsolute(r)) return null;
    if (!allowNodeModules && r.split(sep).includes('node_modules')) return null;
    const c = toContractPath(r);
    return c.ok ? c.path : null;
  };

  const project = loadProject(configPath, { maxFileBytes, ...(order ? { arrange: (names: string[]) => arrange(names, order) } : {}) });
  const { program } = project;

  const files = new Map<string, ExtractedFile>();
  const byAbs = new Map<string, SourceFile>();
  for (const abs of project.sourceFiles) {
    const rel = relOf(abs);
    const sf = program.getSourceFile(abs);
    if (rel === null || !sf) continue;
    byAbs.set(rel, sf);
    if (project.hugeFiles.has(abs)) {
      files.set(rel, { path: rel, status: 'skipped', reason: 'huge', lineCount: null, error: null });
      continue;
    }
    const errors = syntaxErrors(program, sf);
    const first = errors[0];
    files.set(rel, first
      ? { path: rel, status: 'failed', reason: 'parse-error', lineCount: countLines(sf.text), error: first }
      : { path: rel, status: 'analyzed', reason: null, lineCount: countLines(sf.text), error: null });
  }

  const resolveImport = (raw: RawImport, sf: SourceFile): EdgeResolution => {
    const spec = raw.specifier;
    if (spec === null)
      return { status: 'unknown', reason: 'dynamic-expression', detail: raw.kind === 'dynamic' ? 'the import() argument is not a string literal' : 'the first require() argument is missing or not a string literal' };
    if (spec.startsWith('node:')) return { status: 'resolved', target: { type: 'external', packageName: spec, installed: true } };
    const fromDir = dirname(sf.fileName);
    if (raw.kind === 'reference') {
      const abs = resolve(fromDir, spec);
      const rel = relOf(abs, true);
      if (rel === null) return { status: 'unknown', reason: 'unsupported-syntax', detail: 'the reference points outside the project' };
      return existsSync(abs) ? { status: 'resolved', target: { type: 'file', path: rel } } : { status: 'unresolved', reason: 'file-not-found' };
    }
    const pathLike = isPathSpecifier(spec);
    const r = project.resolveModule(spec, sf, raw.literal);
    if (r) {
      if (!pathLike) {
        // TypeScript marks a package reached through node_modules as an external library even when node_modules
        // only holds a symlink to a directory of the project (a workspace package). Decide by the real path: inside
        // the root and not under node_modules it is a project file, otherwise an external package.
        let real = r.fileName;
        try {
          real = realpathSync(r.fileName);
        } catch {
          // keep the resolved name
        }
        const inRoot = relOf(real);
        if (inRoot === null) return { status: 'resolved', target: { type: 'external', packageName: packageNameOf(spec), installed: true } };
        return { status: 'resolved', target: { type: 'file', path: inRoot } };
      }
      const rel = relOf(r.fileName, true);
      if (rel === null) return { status: 'unknown', reason: 'unsupported-syntax', detail: 'the import resolves to a file outside the project' };
      return { status: 'resolved', target: { type: 'file', path: rel } };
    }
    if (pathLike) {
      // TypeScript does not resolve non-TS files (CSS, images): an existing file is the target (ADR-052)
      const abs = resolve(fromDir, spec.replace(/[?#].*$/, ''));
      const rel = relOf(abs, true);
      if (rel === null) return { status: 'unknown', reason: 'unsupported-syntax', detail: 'the import points outside the project' };
      let isFile: boolean;
      try {
        isFile = statSync(abs).isFile();
      } catch {
        isFile = false;
      }
      return isFile ? { status: 'resolved', target: { type: 'file', path: rel } } : { status: 'unresolved', reason: 'file-not-found' };
    }
    if (matchesPathsAlias(project.options, spec)) return { status: 'unresolved', reason: 'module-not-found' };
    return { status: 'resolved', target: { type: 'external', packageName: packageNameOf(spec), installed: false } };
  };

  const edges: ImportEdge[] = [];
  const visit = order ? arrange([...byAbs.keys()], order) : [...byAbs.keys()];
  for (const rel of visit) {
    const f = files.get(rel);
    const sf = byAbs.get(rel);
    if (!f || !sf || f.status !== 'analyzed') continue;
    for (const raw of collectImports(sf))
      edges.push({ from: rel, kind: raw.kind, typeOnly: isTypeOnlyEdge(raw.kind, raw.clauseTypeOnly), specifier: raw.specifier, range: raw.range, resolution: resolveImport(raw, sf) });
  }

  // other code files of the project: not analyzed, but their existence and content are part of the input
  const enumerated = enumerateFiles(realRoot);
  const otherCodeFiles = enumerated.files.map((f) => f.path).filter((p) => isCodeFile(p) && !files.has(p));
  const otherSet = new Set(otherCodeFiles);

  // targets outside the Program (assets, code files TypeScript did not include). A code target that the
  // enumeration did not list (e.g. under an analyzer-core default-ignored directory such as build/ or dist/) is
  // added to otherCodeFiles too, so that the evaluator fails it like any other unchecked code file: whatever an
  // edge reaches is either analyzed or reported, never silently skipped.
  for (const e of edges)
    if (e.resolution.status === 'resolved' && e.resolution.target.type === 'file' && !files.has(e.resolution.target.path)) {
      const p = e.resolution.target.path;
      const code = otherSet.has(p) || isCodeFile(p);
      files.set(p, { path: p, status: 'skipped', reason: code ? 'not-in-program' : 'asset', lineCount: null, error: null });
      if (code && !otherSet.has(p)) {
        otherSet.add(p);
        otherCodeFiles.push(p);
      }
    }

  // the revision covers every input of the result, read without following symlinks (analyzer-core)
  const revisionPaths = [...new Set([...files.keys(), ...otherCodeFiles, relOf(configPath) ?? tsconfigRel])].sort(compareStrings);
  const rev = revisionOfFiles(realRoot, revisionPaths, { maxFileBytes });
  const skippedPrefixes = rev.skipped.map((s) => s.path);
  const kinds = new Map(rev.files.map((f) => [f.path, f.kind]));
  const unreadable = new Set(rev.problems.filter((p) => p.code === 'unreadable').map((p) => p.path));
  for (const f of files.values()) {
    if (f.status === 'skipped') continue;
    const reason = skippedPrefixes.some((s) => f.path === s || f.path.startsWith(`${s}/`))
      ? 'symlink'
      : unreadable.has(f.path)
        ? 'unreadable'
        : kinds.get(f.path) === 'binary'
          ? 'binary'
          : null;
    if (reason) files.set(f.path, { path: f.path, status: 'skipped', reason, lineCount: null, error: null });
  }

  const finalEdges = edges
    .filter((e) => files.get(e.from)?.status === 'analyzed')
    .map((e): ImportEdge => {
      const t = e.resolution.status === 'resolved' && e.resolution.target.type === 'file' ? files.get(e.resolution.target.path) : undefined;
      if (t?.status === 'failed')
        return { ...e, resolution: { status: 'unknown', reason: 'parse-error', detail: `${t.path} has syntax errors; its exports are not known` } };
      return e;
    })
    .sort(compareEdges);

  return {
    revision: rev.revision,
    revisionPartial: rev.partial || !rev.stable,
    tsconfig: relOf(configPath) ?? tsconfigRel,
    files: [...files.values()].sort((a, b) => compareStrings(a.path, b.path)),
    otherCodeFiles: otherCodeFiles.sort(compareStrings),
    edges: finalEdges,
  };
}
