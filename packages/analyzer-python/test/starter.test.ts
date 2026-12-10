// The real template of the optional Python service (packages/starter-python, E11-01, ADR-009): its committed
// openapi.json and its import structure. The facts are asserted rather than pinned in a golden so that unrelated
// template changes do not break this package's tests. The template's .venv is never read (default-ignored).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkVisitOrderDeterminism, formatGolden } from '@katastudio/analyzer-core';
import { describe, expect, it } from 'vitest';
import { analyzePython } from '../src/index.ts';
import { STARTER_PYTHON, validGraph } from './helpers.ts';

describe('packages/starter-python', () => {
  it('every Python file is analyzed; app imports resolve to files, third-party imports to uv.lock distributions', () => {
    const r = analyzePython(STARTER_PYTHON);
    expect(r.parser).toBe('3.14');
    expect(r.pythonRoots).toEqual(['']);
    expect(r.files.filter((f) => f.status !== 'analyzed')).toEqual([]);
    expect(r.files.filter((f) => f.role === 'python').map((f) => f.path)).toEqual(expect.arrayContaining(['app/main.py', 'app/compute.py', 'app/models.py', 'scripts/export_openapi.py']));
    expect(r.diagnostics.map((d) => d.code)).toEqual(['contract.no-client']);

    const main = r.imports.filter((i) => i.path === 'app/main.py').map((i) => [i.specifier, i.target.status === 'resolved' ? (i.target.kind === 'file' ? i.target.path : `pypi:${i.target.packageName}`) : i.target.status]);
    expect(main).toEqual(
      expect.arrayContaining([
        ['fastapi', 'pypi:fastapi'],
        ['starlette.exceptions', 'pypi:starlette'],
        ['app.compute', 'app/compute.py'],
        ['app.limits', 'app/limits.py'],
        ['app.models', 'app/models.py'],
        ['app.settings', 'app/settings.py'],
      ]),
    );
    // nothing the template imports is left unresolved (the lockfile declares every third-party package it uses)
    expect(r.imports.filter((i) => i.target.status === 'unresolved' || i.target.status === 'ambiguous')).toEqual([]);
    // the DB-free checker's own dynamic-import detection code is not mistaken for imports of a DB driver
    expect(r.imports.filter((i) => i.target.status === 'resolved' && i.target.kind === 'external').map((i) => (i.target as { packageName: string }).packageName)).not.toContain('sqlalchemy');
  });

  it('the committed openapi.json gives one route per operation', () => {
    const r = analyzePython(STARTER_PYTHON);
    const openapi = JSON.parse(readFileSync(join(STARTER_PYTHON, 'openapi.json'), 'utf8')) as { paths: Record<string, Record<string, unknown>> };
    const expected = Object.entries(openapi.paths).flatMap(([p, item]) => Object.keys(item).map((m) => `route:openapi.json#${m.toUpperCase()}%20${p}`)).sort();
    const g = validGraph(r);
    expect(g.status).toBe('complete');
    expect(g.nodes.filter((n) => n.kind === 'route').map((n) => n.id)).toEqual(expected);
    expect(expected).toEqual(['route:openapi.json#GET%20/healthz', 'route:openapi.json#POST%20/v1/summary']);
  });

  it('is deterministic across visit orders', () => {
    const det = checkVisitOrderDeterminism((order) => formatGolden(analyzePython(STARTER_PYTHON, { order })), 3);
    expect(det.identical).toBe(true);
  });
});
