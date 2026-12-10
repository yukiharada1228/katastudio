// Acceptance tests of E16-02 and the Test Plan items (normal / edge / failure / security), stated on the report and on
// the graph envelope. The goldens (golden.test.ts) pin the full output; these tests name the facts.
import { chmodSync, existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { GraphEdge, GraphEnvelope } from '@katastudio/graph-contract';
import { describe, expect, it } from 'vitest';
import { analyzePython, PythonInputError, toPythonGraph, type PythonReport } from '../src/index.ts';
import { analyzeCase, CANARY, caseDir, caseOptions, graphText, interpreter, reportText, tmpProject, validGraph } from './helpers.ts';

const edgesOf = (g: GraphEnvelope, kind?: string): GraphEdge[] => g.edges.filter((e) => kind === undefined || e.kind === kind);
const codes = (r: PythonReport): string[] => r.diagnostics.map((d) => d.code);
const PY_PROJECT = { 'pyproject.toml': '[project]\nname = "svc"\nversion = "0.0.0"\n' };

describe('E16-02-AT01: a project with the Python module installed', () => {
  it('outputs only edges that explicit declarations state (import statements, the committed openapi.json)', () => {
    interpreter();
    const r = analyzeCase('module-installed');
    expect(r.parser).toBe('3.14');
    expect(r.diagnostics.filter((d) => d.severity !== 'info')).toEqual([]);
    const g = validGraph(r);
    expect(g.status).toBe('complete');

    // every edge is an import statement of a Python file or an operation of the openapi.json
    for (const e of g.edges) {
      expect(e.evidence.length).toBeGreaterThan(0);
      if (e.kind === 'imports') {
        expect(e.from).toMatch(/^file:apps\/python\/app\/.*\.py$/);
        for (const ev of e.evidence) expect(ev.kind).toBe('import-declaration');
      } else {
        expect(e.kind).toBe('contains');
        expect(e.from).toBe('file:apps/python/openapi.json');
        expect(e.to).toMatch(/^route:apps\/python\/openapi\.json#/);
      }
    }
    expect(edgesOf(g, 'imports').map((e) => [e.from.slice(5), e.to])).toEqual([
      ['apps/python/app/compute.py', 'external:pypi/pydantic-core'],
      ['apps/python/app/compute.py', 'file:apps/python/app/models.py'],
      ['apps/python/app/main.py', 'external:pypi/fastapi'],
      ['apps/python/app/main.py', 'file:apps/python/app/__init__.py'],
      ['apps/python/app/main.py', 'file:apps/python/app/compute.py'],
      ['apps/python/app/main.py', 'file:apps/python/app/models.py'],
      ['apps/python/app/main.py', 'file:apps/python/app/settings.py'],
      ['apps/python/app/models.py', 'external:pypi/pydantic'],
    ]);
    // `if TYPE_CHECKING:` imports are type-only
    expect(edgesOf(g, 'imports').find((e) => e.to === 'file:apps/python/app/settings.py')?.attributes).toEqual({ specifier: 'app.settings', typeOnly: true, dynamic: false });
    // standard-library imports are listed in the report, not edges
    expect(r.stdlibImports.map((s) => s.module)).toEqual(['__future__', 'statistics', '__future__', 'logging', 'typing', 'collections.abc']);
    expect(g.nodes.filter((n) => n.kind === 'external').map((n) => n.id)).toEqual(['external:pypi/fastapi', 'external:pypi/pydantic', 'external:pypi/pydantic-core']);
  });

  it('turns no string into an edge: a URL literal in the TypeScript adapter, an import inside a Python string', () => {
    const r = analyzeCase('module-installed');
    const g = validGraph(r);
    // the adapter (fetch('http://127.0.0.1:8000/v1/summary'), '/v1/not-in-the-contract') is not part of the analysis
    expect(r.files.map((f) => f.path)).not.toContain('packages/adapters/inference-http/adapter.ts');
    expect(JSON.stringify(g)).not.toMatch(/not-in-the-contract|secret_module|127\.0\.0\.1/);
    // the routes are exactly the operations of openapi.json, each declared by both the contract and the client
    const routes = g.nodes.filter((n) => n.kind === 'route');
    expect(routes.map((n) => [n.id, n.sources.map((s) => s.path)])).toEqual([
      ['route:apps/python/openapi.json#GET%20/healthz', ['apps/python/openapi.json', 'packages/adapters/inference-http/schema.d.ts']],
      ['route:apps/python/openapi.json#POST%20/v1/summary', ['apps/python/openapi.json', 'packages/adapters/inference-http/schema.d.ts']],
    ]);
    expect(r.contracts[0]?.correspondences.map((c) => [c.method, c.pattern, c.status])).toEqual([
      ['GET', '/healthz', 'matched'],
      ['POST', '/v1/summary', 'matched'],
    ]);
    // the contract gap of schemaVersion 1 (no edge from a TypeScript file to a route) is stated, not hidden
    expect(g.diagnostics.filter((d) => d.code === 'contract.gap').map((d) => d.relatedIds)).toEqual([routes.map((n) => n.id)]);
  });
});

describe('E16-02-AT02: openapi.json and the TypeScript client disagree', () => {
  it('outputs a diagnostic for every mismatch', () => {
    const r = analyzeCase('cross-language-contract-mismatch');
    const mismatches = r.diagnostics.filter((d) => d.code.startsWith('contract.') && d.code !== 'contract.gap').map((d) => [d.code, d.severity, d.source?.path]);
    expect(mismatches).toEqual([
      ['contract.schema-not-in-client', 'warning', 'apps/python/openapi.json'],
      ['contract.operation-not-in-client', 'warning', 'apps/python/openapi.json'],
      ['contract.operation-not-in-openapi', 'error', 'packages/adapters/inference-http/schema.d.ts'],
      ['contract.operation-id-mismatch', 'error', 'packages/adapters/inference-http/schema.d.ts'],
      ['contract.schema-not-in-openapi', 'error', 'packages/adapters/inference-http/schema.d.ts'],
      ['contract.schema-mismatch', 'error', 'packages/adapters/inference-http/schema.d.ts'],
    ]);
    const message = (code: string) => r.diagnostics.find((d) => d.code === code)?.message ?? '';
    expect(message('contract.operation-not-in-openapi')).toContain('POST /v1/median');
    expect(message('contract.operation-not-in-client')).toContain('GET /healthz');
    expect(message('contract.operation-id-mismatch')).toMatch(/summary.*summarize/);
    expect(message('contract.schema-mismatch')).toContain('stdev is missing in the client');
    expect(message('contract.schema-mismatch')).toContain('mean is required in the contract but optional in the client');

    const g = validGraph(r);
    // a mismatch is a finding, not missing analysis
    expect(g.status).toBe('complete');
    // only the matched operation carries the client's declaration; the client-only operation is not a route
    expect(g.nodes.filter((n) => n.kind === 'route').map((n) => [n.id, n.sources.length])).toEqual([
      ['route:apps/python/openapi.json#GET%20/healthz', 1],
      ['route:apps/python/openapi.json#POST%20/v1/summary', 2],
    ]);
    expect(JSON.stringify(g.nodes)).not.toContain('/v1/median');
    // the diagnostics about an operation of the contract point at its route node
    expect(g.diagnostics.find((d) => d.code === 'contract.operation-not-in-client')?.relatedIds).toEqual(['route:apps/python/openapi.json#GET%20/healthz']);
    expect(g.diagnostics.find((d) => d.code === 'contract.operation-id-mismatch')?.relatedIds).toEqual(['route:apps/python/openapi.json#POST%20/v1/summary']);
  });

  it('reports a client that is not of the generated form, and an invalid openapi.json, as not analyzed (partial)', () => {
    const root = tmpProject({
      ...PY_PROJECT,
      'openapi.json': '{ "openapi": "3.1.0", "paths": { ',
      'client.ts': 'export const paths = {};\n',
      'other/openapi.json': '{ "swagger": "2.0", "paths": {} }\n',
    });
    const r = analyzePython(root, { contracts: [{ openapi: 'openapi.json', clients: ['client.ts'] }, { openapi: 'other/openapi.json', clients: ['client.ts', 'missing.ts'] }] });
    expect(codes(r).sort()).toEqual(['contract.client-unrecognized', 'contract.client-unrecognized', 'contract.file-missing', 'contract.openapi-invalid', 'contract.openapi-invalid']);
    expect(r.files.find((f) => f.path === 'openapi.json')?.status).toBe('failed');
    const g = validGraph(r);
    expect(g.status).toBe('partial');
    expect(g.nodes.filter((n) => n.kind === 'route')).toEqual([]);
  });

  it('reads a client with syntax errors as failed and compares nothing', () => {
    const root = tmpProject({ ...PY_PROJECT, 'openapi.json': '{ "openapi": "3.1.0", "paths": {} }\n', 'schema.d.ts': 'export interface paths { "/x": { get: ; }\n' });
    const r = analyzePython(root, { contracts: [{ openapi: 'openapi.json', clients: ['schema.d.ts'] }] });
    expect(codes(r)).toEqual(['contract.client-parse-error']);
    expect(r.files.find((f) => f.path === 'schema.d.ts')?.status).toBe('failed');
    expect(validGraph(r).status).toBe('partial');
  });
});

describe('Test Plan: normal', () => {
  it('Python optional (the module not installed): nothing to analyze, no interpreter started', () => {
    // python: an interpreter that cannot exist; it must not be needed
    const r = analyzePython(join(caseDir('python-optional'), 'project'), { python: '/nonexistent/python3.14' });
    expect(r.files).toEqual([]);
    expect(r.parser).toBeNull();
    expect(codes(r)).toEqual(['python.no-target']);
    const g = validGraph(r);
    expect([g.status, g.nodes.length, g.edges.length]).toEqual(['complete', 0, 0]);
  });

  it('without `contracts`, the openapi.json of each Python project is read with no client', () => {
    interpreter();
    const id = 'module-installed';
    const r = analyzePython(join(caseDir(id), 'project'));
    expect(r.contracts.map((c) => [c.openapi, c.clients])).toEqual([['apps/python/openapi.json', []]]);
    expect(codes(r)).toEqual(['contract.no-client']);
    expect(caseOptions(id).contracts?.length).toBe(1);
  });
});

describe('Test Plan: edge (dynamic imports and resolution)', () => {
  it('dynamic imports are unknown edges, even with a literal argument; nothing is guessed', () => {
    const r = analyzeCase('dynamic-import');
    const g = validGraph(r);
    const fromLoader = edgesOf(g).filter((e) => e.from === 'file:svc/loader.py');
    const dynamic = fromLoader.filter((e) => e.attributes.dynamic === true);
    expect(dynamic.map((e) => [e.resolutionStatus, 'reason' in e ? e.reason : null, 'target' in e ? e.target : null, e.evidence.length])).toEqual([
      ['unknown', 'dynamic-expression', { symbol: '__import__' }, 1],
      ['unknown', 'dynamic-expression', { symbol: 'importlib.import_module' }, 1],
      ['unknown', 'dynamic-expression', { specifier: 'svc.plugins.csv_plugin', symbol: 'importlib.import_module' }, 2],
      ['unknown', 'dynamic-expression', { specifier: 'svc.plugins.csv_plugin', symbol: 'runpy.run_module' }, 1],
    ]);
    for (const e of dynamic) for (const ev of e.evidence) expect(ev.kind).toBe('dynamic-import');
    // the static imports of the same file resolve; relative imports above the root and missing modules are unresolved
    expect(fromLoader.filter((e) => e.attributes.dynamic === false).map((e) => [e.resolutionStatus, e.to ?? ('target' in e ? e.target.specifier : null)])).toEqual([
      ['unresolved', '..outside_the_root'],
      ['unresolved', '.missing'],
      ['resolved', 'file:svc/__init__.py'],
      ['resolved', 'file:svc/plugins/__init__.py'],
      ['resolved', 'file:svc/plugins/csv_plugin.py'],
    ]);
  });

  it('a module in both the root and src/ is ambiguous, a namespace package is unknown, an undeclared package is unresolved', () => {
    const g = validGraph(analyzeCase('dynamic-import'));
    const shapes = edgesOf(g).filter((e) => e.from === 'file:svc/shapes.py');
    expect(shapes.map((e) => [e.resolutionStatus, 'reason' in e ? e.reason : null, e.to ?? ('target' in e ? e.target.specifier : null)])).toEqual([
      ['ambiguous', 'multiple-candidates', 'dup'],
      ['unknown', 'unsupported-syntax', 'nsonly'],
      ['unresolved', 'package-not-installed', 'requests'],
      ['unresolved', 'module-not-found', 'svc.nothing_here'],
      ['resolved', null, 'file:nsonly/mod.py'],
    ]);
    const amb = shapes.find((e) => e.resolutionStatus === 'ambiguous');
    expect(amb && 'candidates' in amb ? amb.candidates : null).toEqual(['file:dup.py', 'file:src/dup.py']);
  });
});

describe('Test Plan: evidence positions', () => {
  it('columns are 1-based UTF-16 code units, as in the TypeScript analyzers (CPython reports UTF-8 byte offsets)', () => {
    const root = tmpProject({ ...PY_PROJECT, 'svc/__init__.py': '', 'svc/a.py': 'x = "😀é"; import svc\n' });
    const r = analyzePython(root, { python: interpreter() });
    // `x = "😀é"; ` is 11 UTF-16 code units (the emoji is a surrogate pair), so `import` starts at column 12
    expect(r.imports.map((i) => [i.specifier, i.source.range])).toEqual([['svc', { startLine: 1, startColumn: 12, endLine: 1, endColumn: 22 }]]);
    expect(validGraph(r).status).toBe('complete');
  });
});

describe('Test Plan: failure', () => {
  it('a Python file with a syntax error is reported as not analyzed; the import of it is not guessed', () => {
    const r = analyzeCase('syntax-error');
    expect(r.files.find((f) => f.path === 'svc/broken.py')).toMatchObject({ status: 'failed', reason: 'parse-error' });
    expect(r.diagnostics.map((d) => [d.code, d.severity, d.source?.path, d.source?.range.startLine])).toEqual([['parse-error', 'error', 'svc/broken.py', 4]]);
    const g = validGraph(r);
    expect(g.status).toBe('partial');
    expect(g.coverage).toEqual({ filesTotal: 6, filesAnalyzed: 5, filesFailed: 1, filesSkipped: 0 });
    const broken = edgesOf(g).find((e) => 'target' in e && e.target.specifier === 'svc.broken');
    expect(broken).toMatchObject({ resolutionStatus: 'unknown', reason: 'parse-error', to: null });
    // the rest of the project is analyzed
    expect(edgesOf(g).filter((e) => e.resolutionStatus === 'resolved').map((e) => e.to)).toEqual(['file:svc/__init__.py', 'file:svc/good.py']);
  });

  it('reports indentation errors, NUL bytes and undecodable files as failed too', () => {
    const root = tmpProject({ ...PY_PROJECT, 'a.py': 'def f():\nreturn 1\n', 'b.py': Buffer.from('x = 1\n\u0000\n'), 'c.py': Buffer.from([0x78, 0x20, 0x3d, 0x20, 0x27, 0xff, 0xfe, 0x27, 0x0a]), 'd.py': 'import a\n' });
    const r = analyzePython(root, { python: interpreter() });
    expect(r.files.map((f) => [f.path, f.status, f.reason])).toEqual([
      ['a.py', 'failed', 'parse-error'],
      ['b.py', 'skipped', 'binary'],
      ['c.py', 'failed', 'parse-error'],
      ['d.py', 'analyzed', null],
      ['pyproject.toml', 'analyzed', null],
    ]);
    expect(r.diagnostics.map((d) => d.message)).toEqual(expect.arrayContaining([expect.stringMatching(/^a\.py: IndentationError at line 2/), expect.stringMatching(/^c\.py: SyntaxError/)]));
    expect(validGraph(r).status).toBe('partial');
  });

  it('without a CPython 3.14 interpreter, Python files are not analyzed (partial, an error diagnostic), never parsed another way', () => {
    const root = tmpProject({ ...PY_PROJECT, 'svc/__init__.py': '', 'svc/a.py': 'from svc import b\n', 'svc/b.py': '' });
    for (const python of [null, '/nonexistent/python3.14']) {
      const r = analyzePython(root, { python });
      expect(r.parser).toBeNull();
      expect(r.imports).toEqual([]);
      expect(r.files.filter((f) => f.role === 'python').every((f) => f.status === 'failed' && f.reason === 'interpreter-unavailable')).toBe(true);
      expect(codes(r)).toEqual(['python.interpreter-unavailable']);
      const g = validGraph(r);
      expect([g.status, g.edges.length]).toEqual(['partial', 0]);
    }
  });

  it('refuses an interpreter that is not CPython 3.14 (another version, or not Python at all)', () => {
    const root = tmpProject({ ...PY_PROJECT, 'a.py': 'x = 1\n' });
    const fake = join(tmpProject({}), 'python3.13');
    writeFileSync(fake, `#!/bin/sh\necho '{"version":[3,13,9],"stdlib":[],"files":[{"path":"a.py","ok":true,"imports":[],"dynamic":[]}]}'\n`);
    chmodSync(fake, 0o755);
    const r = analyzePython(root, { python: fake });
    expect(codes(r)).toEqual(['python.interpreter-unavailable']);
    expect(r.diagnostics[0]?.message).toContain('the interpreter is CPython 3.13');
    expect(codes(analyzePython(root, { python: process.execPath }))).toEqual(['python.interpreter-unavailable']);
  });

  it('warns when the project pins another Python than the parser', () => {
    const root = tmpProject({ ...PY_PROJECT, '.python-version': '3.12\n', 'a.py': 'x = 1\n' });
    const r = analyzePython(root, { python: interpreter() });
    expect(codes(r)).toEqual(['python.version-differs']);
    expect(validGraph(r).status).toBe('partial');
  });

  it('rejects contract paths outside the root', () => {
    const root = tmpProject(PY_PROJECT);
    expect(() => analyzePython(root, { contracts: [{ openapi: '../openapi.json' }] })).toThrow(PythonInputError);
    expect(() => analyzePython(root, { contracts: [{ openapi: 'openapi.json', clients: ['/etc/passwd'] }] })).toThrow(PythonInputError);
  });
});

describe('Test Plan: security', () => {
  it('never imports or runs the analyzed code', () => {
    const marker = join(tmpProject({}), 'executed');
    const root = tmpProject({
      ...PY_PROJECT,
      'svc/__init__.py': `open(${JSON.stringify(marker)}, "w").write("ran")\nraise SystemExit("the analyzer must not run this file")\n`,
      'svc/a.py': `import svc\nimport os\nos.system("touch ${marker}")\n`,
      'conftest.py': `open(${JSON.stringify(marker)}, "w")\n`,
      'sitecustomize.py': `open(${JSON.stringify(marker)}, "w")\n`,
      'usercustomize.py': `open(${JSON.stringify(marker)}, "w")\n`,
    });
    const r = analyzePython(root, { python: interpreter() });
    expect(r.imports.map((i) => i.specifier)).toEqual(['svc']);
    expect(existsSync(marker)).toBe(false);
  });

  it('keeps a canary and personal data in code, comments and descriptions out of the outputs, and markup out of the graph', () => {
    const root = tmpProject({
      ...PY_PROJECT,
      'svc/__init__.py': `# contact: someone@example.invalid ${CANARY}\nTOKEN = "${CANARY}"\n`,
      'svc/bad.py': `def f(:\n    return "${CANARY} someone@example.invalid"\n`,
      'openapi.json': JSON.stringify({
        openapi: '3.1.0',
        info: { title: CANARY, description: 'someone@example.invalid', version: '0' },
        paths: { '/ok': { get: { operationId: 'ok', description: CANARY } }, '/<img src=x onerror=alert(1)>': { get: { operationId: 'x' } } },
      }),
      'client.d.ts': `// ${CANARY} someone@example.invalid\nexport interface paths { "/ok": { get: operations["ok"] }; "/javascript:alert(1)": { post: operations["y"] } }\n`,
    });
    const r = analyzePython(root, { python: interpreter(), contracts: [{ openapi: 'openapi.json', clients: ['client.d.ts'] }] });
    const g = validGraph(r);
    for (const text of [reportText(r), graphText(r)]) {
      expect(text).not.toContain(CANARY);
      expect(text).not.toContain('example.invalid');
      expect(text).not.toContain(root);
    }
    // a path that a route pattern cannot hold is reported (contract.gap) and never becomes a node or an edge
    expect(JSON.stringify(g)).not.toMatch(/<img|javascript:/);
    expect(g.nodes.filter((n) => n.kind === 'route').map((n) => n.id)).toEqual(['route:openapi.json#GET%20/ok']);
    expect(g.diagnostics.filter((d) => d.code === 'contract.gap' && d.evidence.length > 0)).toHaveLength(1);
    // the syntax error is reported by class and line only (CPython's message can quote the source)
    expect(r.diagnostics.find((d) => d.code === 'parse-error')?.message).toBe('svc/bad.py: SyntaxError at line 1 (CPython 3.14 ast)');
  });

  it('does not follow symlinks or read ignored directories (.venv, __pycache__, .env)', () => {
    const outside = tmpProject({ 'secret.py': `import ${'leaked_module'}\n` });
    const root = tmpProject({
      ...PY_PROJECT,
      'svc/__init__.py': '',
      '.venv/lib/site.py': 'import venv_leak\n',
      'svc/__pycache__/x.py': 'import cache_leak\n',
      '.env': `TOKEN=${CANARY}\n`,
    });
    symlinkSync(join(outside, 'secret.py'), join(root, 'svc', 'linked.py'));
    const r = analyzePython(root, { python: interpreter(), contracts: [{ openapi: 'svc/linked.py' }] });
    expect(r.files.map((f) => f.path)).toEqual(['pyproject.toml', 'svc/__init__.py']);
    expect(codes(r)).toEqual(['contract.file-missing', 'contract.no-client']);
    const text = reportText(r) + graphText(r);
    for (const leaked of ['leaked_module', 'venv_leak', 'cache_leak', CANARY]) expect(text).not.toContain(leaked);
  });

  it('shows a file whose name holds markup nowhere in the graph: the analysis leaves it out as incomplete (partial)', () => {
    const root = tmpProject({ ...PY_PROJECT, 'svc/__init__.py': '', 'svc/main.py': 'import svc.x\n', 'svc/<img src=x onerror=alert(1)>.py': 'import svc\n', ' padded.py': '' });
    const r = analyzePython(root, { python: interpreter() });
    expect(r.files.map((f) => f.path)).toEqual(['pyproject.toml', 'svc/__init__.py', 'svc/main.py']);
    expect(r.diagnostics.filter((d) => d.code === 'enumeration-incomplete')).toHaveLength(2);
    expect(r.revisionPartial).toBe(true);
    // such a name is not a Python identifier, so it cannot be the module svc.x
    expect(r.imports.find((i) => i.specifier === 'svc.x')?.target).toEqual({ status: 'unresolved', reason: 'module-not-found' });
    const g = validGraph(r);
    expect(g.status).toBe('partial');
    expect(JSON.stringify(g)).not.toMatch(/<img|>\.py/);
    expect(reportText(r)).not.toMatch(/<img/);
  });

  it('keeps an envelope valid when a report holds a file name with markup (graph guard)', () => {
    const r = analyzePython(tmpProject({ ...PY_PROJECT, 'svc/__init__.py': '', 'svc/a.py': 'import svc\n' }), { python: interpreter() });
    const bad = 'svc/<img src=x onerror=alert(1)>.py';
    const src = { path: bad, range: { startLine: 1, startColumn: 1, endLine: 1, endColumn: 1 } };
    const forged: PythonReport = {
      ...r,
      files: [...r.files, { path: bad, role: 'python', status: 'analyzed', reason: null, lineCount: 1 }],
      imports: [...r.imports, { path: bad, specifier: 'svc', form: 'import', typeOnly: false, callee: null, target: { status: 'resolved', kind: 'file', path: 'svc/__init__.py' }, source: src }],
      diagnostics: [...r.diagnostics, { code: 'parse-error', severity: 'error', message: 'x', source: src, operation: null }],
    };
    const g = validGraph(forged);
    expect(g.status).toBe('partial');
    expect(JSON.stringify(g)).not.toMatch(/<img/);
    expect(g.diagnostics.map((d) => d.code)).toContain('enumeration-incomplete');
    expect(toPythonGraph(forged).files.map((f) => f.path)).toEqual(['pyproject.toml', 'svc/__init__.py', 'svc/a.py']);
  });
});

describe('Test Plan: failure (enumeration)', () => {
  it('an unreadable directory is reported, the envelope is partial, and an import into it is unknown (not unresolved)', () => {
    const root = tmpProject({ ...PY_PROJECT, 'svc/__init__.py': '', 'svc/main.py': 'import svc.hidden.m\nimport svc.gone\n', 'svc/hidden/m.py': '' });
    chmodSync(join(root, 'svc', 'hidden'), 0o000);
    try {
      const r = analyzePython(root, { python: interpreter() });
      expect(r.diagnostics.filter((d) => d.code === 'enumeration-incomplete').map((d) => d.message)).toEqual([
        'svc/hidden: unreadable (cannot read directory: EACCES); imports that could lead there are unknown.',
      ]);
      expect(r.revisionPartial).toBe(true);
      expect(r.imports.map((i) => [i.specifier, i.target])).toEqual([
        ['svc.hidden.m', { status: 'unknown', reason: 'limit-exceeded' }],
        ['svc.gone', { status: 'unresolved', reason: 'module-not-found' }],
      ]);
      const g = validGraph(r);
      expect(g.status).toBe('partial');
      expect(g.edges.find((e) => e.resolutionStatus === 'unknown')).toMatchObject({ reason: 'limit-exceeded', target: { specifier: 'svc.hidden.m', symbol: 'module not enumerated' } });
    } finally {
      chmodSync(join(root, 'svc', 'hidden'), 0o755);
    }
  });

  it('more files than the limit: partial, and a module that is not found may be among the files not enumerated (unknown)', () => {
    const root = tmpProject({ ...PY_PROJECT, 'svc/__init__.py': '', 'svc/a.py': 'import svc.zz\nimport json\nimport not_declared\n', 'svc/zz.py': '' });
    const r = analyzePython(root, { python: interpreter(), maxFiles: 3 });
    expect(r.diagnostics.filter((d) => d.code === 'enumeration-incomplete').map((d) => d.message)).toEqual([
      'svc/zz.py: file-limit (more than 3 files; the rest is not analysed); imports that could lead there are unknown.',
    ]);
    expect(r.revisionPartial).toBe(true);
    expect(r.imports.map((i) => [i.specifier, i.target])).toEqual([
      ['svc.zz', { status: 'unknown', reason: 'limit-exceeded' }],
      ['not_declared', { status: 'unknown', reason: 'limit-exceeded' }],
    ]);
    expect(r.stdlibImports.map((s) => s.module)).toEqual(['json']);
    expect(validGraph(r).status).toBe('partial');
  });

  it('an import of a symlinked package is unknown, not "not found" (symlinks are not followed)', () => {
    const outside = tmpProject({ 'linked/__init__.py': '', 'linked/m.py': '' });
    const root = tmpProject({ ...PY_PROJECT, 'svc/__init__.py': '', 'svc/a.py': 'import svc.linked.m\nfrom svc import linked\n' });
    mkdirSync(join(root, 'svc'), { recursive: true });
    symlinkSync(join(outside, 'linked'), join(root, 'svc', 'linked'));
    const r = analyzePython(root, { python: interpreter() });
    expect(r.imports.map((i) => [i.specifier, i.target])).toEqual([
      ['svc.linked.m', { status: 'unknown', reason: 'limit-exceeded' }],
      ['svc', { status: 'resolved', kind: 'file', path: 'svc/__init__.py' }],
      ['svc.linked', { status: 'unknown', reason: 'limit-exceeded' }],
    ]);
    validGraph(r);
  });
});
