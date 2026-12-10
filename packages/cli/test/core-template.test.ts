// E32-06: the core template shipped in the CLI (core/core-template.json) is the starter of the same commit, its
// SHA-256 is pinned, and its provenance digest is the documented sha256sum listing.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { snapshotStarter } from '../scripts/pin-core.ts';
import { NAME_FILES } from '../src/commands/init.ts';
import { sha256 } from '../src/cli/fs-safe.ts';
import { BUNDLED_CORE_TEMPLATE, CORE_TEMPLATE_SHA256 } from '../src/core/pinned.ts';
import { CoreTemplateSchema, loadCoreTemplate, serializeCoreTemplate, treeSha256 } from '../src/core/template.ts';

const STALE = 'core/core-template.json is not packages/starter; run `npm run pin:core -w @katastudio/cli` and commit the result';

describe('core template (E32-06)', () => {
  it('equals the tracked files of packages/starter, and its SHA-256 is the pinned one', () => {
    const expected = serializeCoreTemplate(snapshotStarter());
    const shipped = readFileSync(BUNDLED_CORE_TEMPLATE.file, 'utf8');
    expect(shipped === expected, STALE).toBe(true);
    expect(sha256(shipped), STALE).toBe(CORE_TEMPLATE_SHA256);
  });

  it('verifies: schema, per-file SHA-256 and the provenance digest', () => {
    const r = loadCoreTemplate(BUNDLED_CORE_TEMPLATE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const t = r.value.template;
    expect(t).toMatchObject({ name: 'core', source: { package: 'kata-starter', path: 'packages/starter' } });
    expect(treeSha256(t.files)).toBe(t.source.treeSha256);
    // sha256sum format: "<sha256>  <path>\n", sorted by path.
    const listing = [...t.files]
      .sort((a, b) => (a.path < b.path ? -1 : 1))
      .map((f) => `${f.sha256}  ${f.path}\n`)
      .join('');
    expect(sha256(listing)).toBe(t.source.treeSha256);
  });

  it('has the package name members kata init rewrites, exactly as often as init expects', () => {
    const r = loadCoreTemplate(BUNDLED_CORE_TEMPLATE);
    if (!r.ok) throw new Error(r.problem);
    for (const n of NAME_FILES) {
      const f = r.value.template.files.find((x) => x.path === n.path);
      expect(f, n.path).toBeDefined();
      expect(f!.text.split('"name": "kata-starter"').length - 1, n.path).toBe(n.count);
    }
  });

  it('refuses unsafe or reserved paths, duplicates and unsorted files', () => {
    const file = (path: string) => ({ path, sha256: sha256(''), text: '' });
    const base = { schemaVersion: 1, name: 'core', version: '0.1.0', source: { package: 'kata-starter', path: 'packages/starter', treeSha256: '0'.repeat(64) } };
    for (const files of [
      [file('../x')],
      [file('/abs')],
      [file('.studio/core.json')],
      [file('.git/config')],
      [file('node_modules/x/index.js')],
      [file('a'), file('A')],
      [file('b'), file('a')],
      [file('a\\b')],
    ])
      expect(CoreTemplateSchema.safeParse({ ...base, files }).success, JSON.stringify(files.map((f) => f.path))).toBe(false);
    expect(CoreTemplateSchema.safeParse({ ...base, files: [file('a'), file('b/c')] }).success).toBe(true);
  });
});
