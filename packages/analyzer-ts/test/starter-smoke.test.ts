// Smoke test on the real generated-app template (packages/starter) with its own architecture/rules.json. The
// starter's node_modules is not installed in CI (it is excluded from the root workspaces), so bare specifiers are
// external packages by name (`installed: false`). The test pins what must hold for any starter version (everything
// classified, nothing unresolved, deterministic) rather than a golden that every starter change would break; the
// findings of this revision are recorded in the PR.
import { join } from 'node:path';
import { checkVisitOrderDeterminism, formatGolden } from '@katastudio/analyzer-core';
import { describe, expect, it } from 'vitest';
import { validateEnvelope } from '@katastudio/graph-contract';
import { checkArchitecture, extractImports, toImportGraph } from '../src/index.ts';
import { REPO_ROOT, TODAY } from './helpers.ts';

const STARTER = join(REPO_ROOT, 'packages', 'starter');
// The analyzer reads one tsconfig Program. The starter type-checks its workerd code (tsconfig.json) and its browser
// code (tsconfig.web.json, E38-02) separately, so its tsconfig.architecture.json is the Program that includes every
// rules source (apps/*/src and packages/).
const STARTER_TSCONFIG = 'tsconfig.architecture.json';

describe('packages/starter smoke test', () => {
  it('classifies every source file, resolves every import and is deterministic', () => {
    const r = checkArchitecture(STARTER, { today: TODAY, tsconfig: STARTER_TSCONFIG });
    if (!r.ok) throw new Error(`starter rules are invalid: ${JSON.stringify(r.issues)}`);
    const { report, extraction } = r;
    // every Program file under the rules' sources was parsed
    expect(extraction.files.filter((f) => f.status !== 'analyzed' && f.reason !== 'asset')).toEqual([]);
    expect(report.summary.filesInScope).toBeGreaterThan(10);
    expect(report.edges.length).toBeGreaterThan(20);
    // no unknown result: no unclassified file, no unresolved import
    expect(report.diagnostics.filter((d) => d.status === 'unknown')).toEqual([]);
    // the composition root and the module public entry are found
    const layers = new Map(report.layers.map((l) => [l.layer, l.modules]));
    expect(layers.get('composition')?.[0]?.files).toEqual(['apps/api/src/composition.ts']);
    expect(layers.get('module-public')?.[0]).toEqual({ module: 'system', files: ['packages/modules/system/index.ts'] });
    // the web app (E38-02) is in the Program and its only edge into the API is the type-only AppRouter import
    expect(layers.get('web')?.[0]?.files).toEqual(expect.arrayContaining(['apps/web/src/main.tsx', 'apps/web/src/lib/trpc.ts']));
    expect(report.diagnostics.filter((d) => d.sourcePath?.startsWith('apps/web/'))).toEqual([]);
    // whatever the starter's findings are, they are dependency findings with an import location
    for (const d of report.diagnostics) {
      expect(d.sourcePath).not.toBeNull();
      expect(d.sourceRange).not.toBeNull();
      expect(d.revision).toBe(extraction.revision);
    }
    expect(validateEnvelope(toImportGraph(extraction)).ok).toBe(true);
  });

  it('extracts the same edges in every visit order', () => {
    const det = checkVisitOrderDeterminism((order) => formatGolden(extractImports(STARTER, { order, tsconfig: STARTER_TSCONFIG })), 3);
    expect(det.identical).toBe(true);
  });
});
