// Acceptance tests of E16-01 and the Test Plan (normal / edge / failure / security). The goldens (golden.test.ts)
// pin the whole output; these tests state each acceptance criterion explicitly so that a golden update can not
// silently change what the issue requires.
import { existsSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { formatGolden } from '@katastudio/analyzer-core';
import { DEPENDENCY_EDGE_KINDS, validateEnvelope } from '@katastudio/graph-contract';
import { describe, expect, it } from 'vitest';
import {
  checkArchitecture,
  evaluateArchitecture,
  extractImports,
  ProjectConfigError,
  toImportGraph,
  type ArchitectureDiagnostic,
  type ArchitectureReport,
} from '../src/index.ts';
import { analyze, CANARY, fixtureRules, TODAY, tmpProject } from './helpers.ts';

const at = (r: ArchitectureReport, path: string, line?: number): ArchitectureDiagnostic[] =>
  r.diagnostics.filter((d) => d.sourcePath === path && (line === undefined || d.sourceRange?.startLine === line));

const TSCONFIG = JSON.stringify({
  compilerOptions: { target: 'es2024', module: 'nodenext', moduleResolution: 'nodenext', strict: true, noEmit: true, allowImportingTsExtensions: true },
  include: ['src/**/*.ts'],
});

const SINGLE_LAYER_RULES = {
  version: 'architecture-rules@1',
  sources: { include: ['src/**/*.ts'], exclude: [] },
  layers: [
    { name: 'app', include: ['src/**'] },
    { name: 'module-public', include: ['src/modules/{module}/index.ts'] },
  ],
  moduleRoots: [],
  compositionRoots: [],
  dependencies: [
    { from: 'app', rule: 'arch/dep/adapter-inward', runtime: [] },
    { from: 'module-public', rule: 'arch/dep/adapter-inward', runtime: [] },
  ],
  externals: [],
  modules: { allowedPairs: [] },
  publicEntry: { layers: ['module-public'], noSelfImport: true },
  chain: { procedureLayers: [], useCaseLayers: [] },
  exceptions: [],
};

const LAYERED_RULES = {
  ...SINGLE_LAYER_RULES,
  layers: [
    { name: 'domain', include: ['src/domain/**'] },
    { name: 'infrastructure', include: ['src/infrastructure/**'] },
    { name: 'module-public', include: ['src/modules/{module}/index.ts'] },
  ],
  dependencies: [
    { from: 'domain', rule: 'arch/dep/domain-pure', runtime: [] },
    { from: 'infrastructure', rule: 'arch/dep/adapter-inward', runtime: ['domain'] },
    { from: 'module-public', rule: 'arch/dep/adapter-inward', runtime: [] },
  ],
};

describe('E16-01-AT01: positive fixture (reservation-domain)', () => {
  it('reports layered files and the real import edges with no violation', () => {
    const { report } = analyze('reservation-domain');
    expect(report.passed).toBe(true);
    expect(report.diagnostics).toEqual([]);
    expect(report.layers).toEqual([
      { layer: 'application', modules: [{ module: null, files: ['src/application/make-reservation.ts'] }] },
      { layer: 'domain', modules: [{ module: null, files: ['src/domain/reservation/reservation-id.ts', 'src/domain/reservation/reservation.ts'] }] },
    ]);
    expect(report.edges.map((e) => [e.from, e.to, e.typeOnly])).toEqual([
      ['src/application/make-reservation.ts', 'src/domain/reservation/reservation-id.ts', false],
      ['src/application/make-reservation.ts', 'src/domain/reservation/reservation.ts', false],
      ['src/domain/reservation/reservation.ts', 'src/domain/reservation/reservation-id.ts', true],
    ]);
  });
});

describe('E16-01-AT02: forbidden dependencies through an alias and a barrel', () => {
  it('reports the alias import of the infrastructure barrel at its original location', () => {
    const { report } = analyze('alias-barrel');
    expect(report.passed).toBe(false);
    expect(at(report, 'src/domain/room.ts')).toEqual([
      expect.objectContaining({
        ruleId: 'arch/dep/domain-pure',
        status: 'violation',
        severity: 'error',
        sourceRange: { startLine: 1, startColumn: 1, endLine: 1, endColumn: 48 },
        targetPath: 'src/infrastructure/index.ts',
        edgeKind: 'import',
      }),
    ]);
    expect(at(report, 'src/domain/room.ts')[0]?.message).toContain('"@/infrastructure/index.ts"');
  });

  it('reports the barrel re-export that crosses the boundary at the re-export, and nothing transitively', () => {
    const { report } = analyze('alias-barrel');
    expect(at(report, 'src/shared/index.ts').map((d) => [d.ruleId, d.sourceRange?.startLine, d.edgeKind, d.targetPath])).toEqual([
      ['arch/dep/domain-pure', 2, 'reexport', 'src/infrastructure/db.ts'],
    ]);
    // booking.ts -> shared/index.ts is allowed; no edge is invented from the barrel's own imports
    expect(at(report, 'src/domain/booking.ts')).toEqual([]);
  });

  it('treats `import { type X }` as a runtime import and still checks clause-level `import type`', () => {
    const { report } = analyze('alias-barrel');
    expect(at(report, 'src/domain/inline.ts').map((d) => d.ruleId)).toEqual(['arch/dep/domain-pure']);
    expect(at(report, 'src/domain/types.ts').map((d) => d.ruleId)).toEqual(['arch/dep/domain-pure']);
    expect(report.edges.find((e) => e.from === 'src/domain/inline.ts')?.typeOnly).toBe(false);
    expect(report.edges.find((e) => e.from === 'src/domain/types.ts')?.typeOnly).toBe(true);
  });

  it('reports the §10.4 forbidden-import fixture at src/domain/room.ts line 1', () => {
    const { report } = analyze('forbidden-import');
    expect(report.diagnostics.map((d) => [d.ruleId, d.sourcePath, d.sourceRange?.startLine, d.targetPath])).toEqual([
      ['arch/dep/domain-pure', 'src/domain/room.ts', 1, 'src/infrastructure/db.ts'],
    ]);
  });
});

describe('E16-01-AT03: dynamic imports and unclassified files are unknown, never a pass', () => {
  it('reports non-literal import() as unresolved and the file without a layer as unclassified', () => {
    const { report, extraction } = analyze('dynamic-import');
    expect(report.passed).toBe(false);
    expect(report.diagnostics.map((d) => [d.ruleId, d.status, d.sourcePath, d.sourceRange?.startLine ?? null])).toEqual([
      ['arch/unknown/unclassified', 'unknown', 'src/locale/ja.ts', null],
      ['arch/unknown/unresolved', 'unknown', 'src/main.ts', 3],
      ['arch/unknown/unresolved', 'unknown', 'src/main.ts', 5],
    ]);
    // the literal import('./lazy.ts') is a resolved runtime edge; the others are not guessed
    expect(extraction.edges.map((e) => [e.range.startLine, e.kind, e.specifier, e.resolution.status])).toEqual([
      [2, 'dynamic', './lazy.ts', 'resolved'],
      [3, 'dynamic', null, 'unknown'],
      [5, 'dynamic', null, 'unknown'],
    ]);
  });

  it('never waives an unknown result, even with an exception naming it', () => {
    const rules = fixtureRules('dynamic-import');
    const withException = {
      ...rules,
      exceptions: [{ id: 'x', rule: 'arch/cycle/runtime', from: 'src/main.ts', to: null, reason: 'unrelated rule', approvedBy: 'owner', expires: '2099-12-31' }],
    };
    const { extraction } = analyze('dynamic-import');
    const report = evaluateArchitecture(withException, extraction);
    expect(report.passed).toBe(false);
    expect(report.summary.unknown).toBe(3);
    expect(report.summary.waived).toBe(0);
  });
});

describe('Test Plan normal: type-only imports are a separate kind of edge', () => {
  it('marks clause-level import type / export type as typeOnly and inline type specifiers as runtime', () => {
    const { extraction, report } = analyze('type-only-import');
    const byFrom = Object.fromEntries(extraction.edges.map((e) => [e.from, [e.kind, e.typeOnly]]));
    expect(byFrom).toEqual({
      'src/inline-only.ts': ['import', false],
      'src/mixed.ts': ['import', false],
      'src/reexport.ts': ['reexport', true],
      'src/types-only.ts': ['import', true],
    });
    // a layer allowed only type-only access accepts the type-only edges and rejects the runtime ones
    expect(report.diagnostics.map((d) => [d.ruleId, d.sourcePath])).toEqual([
      ['arch/dep/web-type-only', 'src/inline-only.ts'],
      ['arch/dep/web-type-only', 'src/mixed.ts'],
    ]);
  });

  it('extracts every dependency kind of conventions.md §4 with the type-only rule of isTypeOnlyEdge', () => {
    const { extraction } = analyze('edge-kinds');
    expect([...new Set(extraction.edges.map((e) => e.kind))].sort()).toEqual([...DEPENDENCY_EDGE_KINDS].sort());
    const kinds = extraction.edges.map((e) => `${e.from}:${e.range.startLine} ${e.kind} ${e.typeOnly}`);
    expect(kinds).toEqual([
      'src/legacy.cts:1 require false',
      'src/legacy.cts:2 require true',
      'src/main.ts:1 reference true',
      'src/main.ts:2 import false',
      'src/main.ts:3 import true',
      'src/main.ts:4 import false',
      'src/main.ts:5 reexport false',
      'src/main.ts:6 reexport true',
      'src/main.ts:8 jsdoc-import true',
      'src/main.ts:10 import-type true',
      'src/main.ts:11 dynamic false',
    ]);
  });

  it('produces a graph envelope that graph-contract accepts, with typeOnly merged per edge', () => {
    for (const id of ['type-only-import', 'edge-kinds', 'syntax-error', 'symlink', 'huge-file', 'unresolved']) {
      const r = validateEnvelope(toImportGraph(analyze(id).extraction));
      expect(r.ok, `${id}: ${r.ok ? '' : JSON.stringify(r.issues)}`).toBe(true);
    }
  });
});

describe('Test Plan edge: cycles', () => {
  it('reports one runtime cycle of three files and leaves the type-only cycle and the importer outside', () => {
    const { report } = analyze('cycle-three');
    expect(report.diagnostics).toEqual([
      expect.objectContaining({
        ruleId: 'arch/cycle/runtime',
        sourcePath: 'src/a.ts',
        targetPath: null,
        message: 'runtime import cycle: src/a.ts -> src/b.ts -> src/c.ts -> src/a.ts.',
      }),
    ]);
  });

  it('reports the §10.4 import-cycle (a <-> b) without c', () => {
    const { report } = analyze('import-cycle');
    expect(report.diagnostics.map((d) => d.message)).toEqual(['runtime import cycle: src/a.ts -> src/b.ts -> src/a.ts.']);
  });

  it('reports module rules: public entry, pairs, own entry, module cycle, layout, externals, exceptions', () => {
    const { report } = analyze('modules');
    expect(report.diagnostics.map((d) => [d.ruleId, d.status, d.sourcePath])).toEqual([
      ['arch/place/composition-root', 'violation', null],
      ['arch/dep/adapter-inward', 'violation', 'apps/api/src/main.ts'],
      ['arch/pub/index-only', 'waived', 'apps/api/src/main.ts'],
      ['arch/unknown/unclassified', 'unknown', 'apps/api/src/uses-test.ts'],
      ['arch/cycle/module', 'violation', 'packages/modules/booking/application/cancel.ts'],
      ['arch/pub/index-only', 'violation', 'packages/modules/booking/application/cancel.ts'],
      ['arch/pub/no-self-index', 'violation', 'packages/modules/booking/application/self.ts'],
      ['arch/ext/allowed-packages', 'violation', 'packages/modules/booking/domain/booking.ts'],
      ['arch/mod/allowed-pairs', 'violation', 'packages/modules/payment/application/refund.ts'],
      ['arch/place/module-layout', 'violation', 'packages/modules/payment/helpers.ts'],
    ]);
    expect(report.diagnostics.find((d) => d.status === 'waived')).toMatchObject({ severity: 'info', exceptionId: 'main-direct-use-case' });
    expect(report.notEvaluated).toEqual(['arch/chain/procedure-direct-call']);
  });
});

describe('Test Plan failure', () => {
  it('reports a tsconfig paths alias that does not resolve as unresolved (not as an external package)', () => {
    const { report, extraction } = analyze('unresolved');
    const alias = extraction.edges.find((e) => e.specifier === '@lib/missing.ts');
    expect(alias?.resolution).toEqual({ status: 'unresolved', reason: 'module-not-found' });
    expect(at(report, 'src/app.ts', 2)).toEqual([expect.objectContaining({ ruleId: 'arch/unknown/unresolved', status: 'unknown', edgeKind: 'import' })]);
    expect(at(report, 'src/app.ts', 3)).toEqual([expect.objectContaining({ ruleId: 'arch/unknown/unresolved', status: 'unknown' })]);
    // the resolved alias and the CSS asset are edges to files, not failures
    expect(extraction.edges.find((e) => e.specifier === '@lib/ok.ts')?.resolution).toEqual({ status: 'resolved', target: { type: 'file', path: 'src/lib/ok.ts' } });
    expect(extraction.edges.find((e) => e.specifier === './styles.css')?.resolution).toEqual({ status: 'resolved', target: { type: 'file', path: 'src/styles.css' } });
  });

  it('reports files with syntax errors as failed and imports of them as unknown (parse-error)', () => {
    const { report, extraction } = analyze('syntax-error');
    expect(extraction.files.map((f) => [f.path, f.status])).toEqual([
      ['src/broken.ts', 'failed'],
      ['src/ok.ts', 'analyzed'],
    ]);
    expect(report.diagnostics.map((d) => [d.ruleId, d.sourcePath])).toEqual([
      ['arch/unknown/unresolved', 'src/broken.ts'],
      ['arch/unknown/unresolved', 'src/ok.ts'],
    ]);
    expect(toImportGraph(extraction).status).toBe('partial');
  });

  it('does not analyze symlinks or huge files, and does not pass them', () => {
    expect(analyze('symlink').report.diagnostics.map((d) => d.sourcePath)).toEqual(['src/link.ts', 'src/outside.ts']);
    expect(analyze('huge-file').report.diagnostics.map((d) => d.sourcePath)).toEqual(['src/generated/table.ts']);
  });

  it('fails in-scope code files that the tsconfig Program does not include', () => {
    const root = tmpProject({ 'tsconfig.json': TSCONFIG, 'src/a.ts': "export const a = 1;\n", 'src/legacy.js': "export const b = 2;\n" });
    const r = checkArchitecture(root, { today: TODAY, rules: { ...SINGLE_LAYER_RULES, sources: { include: ['src/**/*.ts', 'src/**/*.js'], exclude: [] } } });
    if (!r.ok) throw new Error(JSON.stringify(r.issues));
    expect(r.extraction.otherCodeFiles).toEqual(['src/legacy.js']);
    expect(r.report.diagnostics.map((d) => [d.ruleId, d.sourcePath])).toEqual([['arch/unknown/unresolved', 'src/legacy.js']]);
    expect(r.report.passed).toBe(false);
  });

  it('treats every require() call as a dependency, whatever its arity (review finding)', () => {
    const root = tmpProject({
      'tsconfig.json': TSCONFIG,
      'src/domain/a.ts': [
        'declare const require: (...a: unknown[]) => unknown;',
        'declare const x: string;',
        "export const db = require('../infrastructure/db.ts', 0);",
        'export const d = require(x, 1);',
        'export const e = require();',
        '',
      ].join('\n'),
      'src/infrastructure/db.ts': 'export const db = 1;\n',
    });
    const r = checkArchitecture(root, { today: TODAY, rules: LAYERED_RULES });
    if (!r.ok) throw new Error(JSON.stringify(r.issues));
    expect(r.extraction.edges.map((e) => [e.kind, e.specifier, e.resolution.status])).toEqual([
      ['require', '../infrastructure/db.ts', 'resolved'],
      ['require', null, 'unknown'],
      ['require', null, 'unknown'],
    ]);
    expect(r.report.diagnostics.map((d) => [d.ruleId, d.sourceRange?.startLine])).toEqual([
      ['arch/dep/domain-pure', 3],
      ['arch/unknown/unresolved', 4],
      ['arch/unknown/unresolved', 5],
    ]);
    expect(r.report.passed).toBe(false);
  });

  it('fails a code file reached by an edge under a default-ignored directory (build/) that the Program does not include', () => {
    const root = tmpProject({
      'tsconfig.json': TSCONFIG,
      'src/domain/a.ts': "import './build/evil.js';\nexport const a = 1;\n",
      'src/domain/build/evil.js': "import '../../infrastructure/db.ts';\n",
      'src/infrastructure/db.ts': 'export const db = 1;\n',
    });
    const r = checkArchitecture(root, { today: TODAY, rules: { ...LAYERED_RULES, sources: { include: ['src/**/*.ts', 'src/**/*.js'], exclude: [] } } });
    if (!r.ok) throw new Error(JSON.stringify(r.issues));
    expect(r.extraction.otherCodeFiles).toEqual(['src/domain/build/evil.js']);
    expect(r.report.diagnostics.map((d) => [d.ruleId, d.sourcePath, d.status])).toEqual([['arch/unknown/unresolved', 'src/domain/build/evil.js', 'unknown']]);
    expect(r.report.passed).toBe(false);
  });

  it('resolves a workspace package symlinked from node_modules into the project to its file', () => {
    const root = tmpProject({
      'tsconfig.json': TSCONFIG,
      'src/domain/a.ts': "import { db } from '@app/infra';\nexport const a = db;\n",
      'src/infrastructure/package.json': JSON.stringify({ name: '@app/infra', type: 'module', exports: { '.': './index.ts' } }),
      'src/infrastructure/index.ts': 'export const db = 1;\n',
    });
    mkdirSync(join(root, 'node_modules', '@app'), { recursive: true });
    symlinkSync(join(root, 'src', 'infrastructure'), join(root, 'node_modules', '@app', 'infra'), 'dir');
    const r = checkArchitecture(root, { today: TODAY, rules: { ...LAYERED_RULES, externals: [{ from: 'domain', packages: ['@app/infra'] }] } });
    if (!r.ok) throw new Error(JSON.stringify(r.issues));
    expect(r.extraction.edges.map((e) => e.resolution)).toEqual([{ status: 'resolved', target: { type: 'file', path: 'src/infrastructure/index.ts' } }]);
    expect(r.report.diagnostics.map((d) => [d.ruleId, d.targetPath])).toEqual([['arch/dep/domain-pure', 'src/infrastructure/index.ts']]);
    expect(r.report.passed).toBe(false);
  });

  it('throws a configuration error for a missing tsconfig and refuses invalid rules without checking', () => {
    const root = tmpProject({ 'src/a.ts': 'export const a = 1;\n' });
    expect(() => extractImports(root)).toThrow(ProjectConfigError);
    const withConfig = tmpProject({ 'tsconfig.json': TSCONFIG, 'src/a.ts': 'export const a = 1;\n' });
    const r = checkArchitecture(withConfig, { today: TODAY, rules: { ...SINGLE_LAYER_RULES, version: 'architecture-rules@2' } });
    expect(r).toEqual({ ok: false, issues: [expect.objectContaining({ code: 'unsupported-rules-version' })] });
    const missing = checkArchitecture(withConfig, { today: TODAY });
    expect(missing.ok).toBe(false);
  });
});

describe('Test Plan security', () => {
  it('never executes the analyzed code and never puts secrets, contents or absolute paths in the output', () => {
    const root = tmpProject({
      'tsconfig.json': TSCONFIG,
      '.env': `TOKEN=${CANARY}\n`,
      'src/a.ts': [
        "import { writeFileSync } from 'node:fs';",
        "import { b } from './b.ts';",
        `// ${CANARY}`,
        `export const token = '${CANARY}';`,
        "writeFileSync(new URL('./EXECUTED', import.meta.url), 'yes');",
        'export const value = b;',
        '',
      ].join('\n'),
      'src/b.ts': "export const b = 'b';\n",
    });
    const r = checkArchitecture(root, { today: TODAY, rules: { ...SINGLE_LAYER_RULES, externals: [{ from: 'app', packages: ['node:fs'] }] } });
    if (!r.ok) throw new Error(JSON.stringify(r.issues));
    expect(existsSync(join(root, 'src', 'EXECUTED'))).toBe(false);
    const text = formatGolden(r) + JSON.stringify(toImportGraph(r.extraction));
    expect(text).not.toContain(CANARY);
    expect(text).not.toContain(root);
    expect(text).not.toContain('.env');
    expect(r.report.passed).toBe(true);
  });

  it('does not follow a symlink that points outside the project', () => {
    const outside = tmpProject({ 'secret.ts': `export const s = '${CANARY}';\nimport './x.ts';\n` });
    const root = tmpProject({ 'tsconfig.json': TSCONFIG, 'src/a.ts': "export const a = 1;\n" });
    symlinkSync(join(outside, 'secret.ts'), join(root, 'src', 'link.ts'));
    const r = checkArchitecture(root, { today: TODAY, rules: SINGLE_LAYER_RULES });
    if (!r.ok) throw new Error(JSON.stringify(r.issues));
    expect(r.extraction.files.find((f) => f.path === 'src/link.ts')).toMatchObject({ status: 'skipped', reason: 'symlink' });
    expect(r.extraction.edges.filter((e) => e.from === 'src/link.ts')).toEqual([]);
    expect(formatGolden(r)).not.toContain(CANARY);
    expect(r.report.passed).toBe(false);
  });
});

describe('determinism and purity', () => {
  it('evaluate is pure: the same inputs give the same report and are not modified', () => {
    const { extraction } = analyze('modules');
    const rules = fixtureRules('modules');
    const before = JSON.stringify([extraction, rules]);
    const a = formatGolden(evaluateArchitecture(rules, extraction));
    const b = formatGolden(evaluateArchitecture(rules, extraction));
    expect(a).toBe(b);
    expect(JSON.stringify([extraction, rules])).toBe(before);
  });

  it('the same project analyzed twice gives byte-identical output', () => {
    const one = formatGolden(analyze('alias-barrel'));
    const two = formatGolden(analyze('alias-barrel'));
    expect(one).toBe(two);
    expect(readFileSync(join(import.meta.dirname, '..', '..', '..', 'tests', 'fixtures', 'analyzer-architecture', 'alias-barrel', 'expected', 'analyzer-ts.architecture.golden.json'), 'utf8')).toBe(
      formatGolden(analyze('alias-barrel').report),
    );
  });
});
