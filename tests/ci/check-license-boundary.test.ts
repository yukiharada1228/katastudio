import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkLicenseBoundary, parseBoundary } from '../../scripts/ci/check-license-boundary.ts';
import { matchGolden } from '../helpers/golden.ts';
import { tmpRepo } from '../helpers/tmp-repo.ts';

const LICENSING = `# x

## パス別の区分

| 区分 | ライセンス | パス |
|---|---|---|
| Studio本体 | PolyForm Noncommercial 1.0.0 | \`apps/studio-web\`、\`packages/studio-ui\` |
| 生成アプリに入るもの | MIT | \`packages/starter-ui\` |
| 生成アプリが依存するもの | MIT | \`packages/cli\`（\`kata\`） |
| 上流Skill | 上流のライセンスのまま | \`packages/skills/upstream\` |

## 次の節
`;
const base = { 'LICENSING.md': LICENSING, LICENSE: 'POLYFORM', 'LICENSE-MIT': 'MIT', 'package.json': { private: true, workspaces: ['apps/*', 'packages/*'] } };
const pkg = (name: string, license: string, deps: Record<string, string> = {}, kind = 'dependencies') => ({ name, license, [kind]: deps });

describe('license boundary', () => {
  it('passes when every package matches the table and MIT does not depend on PolyForm', () => {
    const root = tmpRepo({
      ...base,
      'packages/cli/package.json': pkg('@katastudio/cli', 'MIT'), 'packages/cli/LICENSE': 'MIT',
      'apps/studio-web/package.json': pkg('@katastudio/studio-web', 'PolyForm-Noncommercial-1.0.0', { '@katastudio/cli': '0.0.0' }), 'apps/studio-web/LICENSE': 'POLYFORM',
    });
    expect(checkLicenseBoundary(root)).toEqual([]);
  });

  it('rejects an MIT package that depends on a PolyForm package (AT04)', () => {
    for (const kind of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
      const root = tmpRepo({
        ...base,
        'packages/studio-ui/package.json': pkg('@katastudio/studio-ui', 'PolyForm-Noncommercial-1.0.0'), 'packages/studio-ui/LICENSE': 'POLYFORM',
        'packages/starter-ui/package.json': pkg('@katastudio/starter-ui', 'MIT', { '@katastudio/studio-ui': '0.0.0' }, kind), 'packages/starter-ui/LICENSE': 'MIT',
      });
      const errors = checkLicenseBoundary(root);
      expect(errors).toHaveLength(1);
      expect(errors[0]).toContain(`packages/starter-ui: MIT package depends on PolyForm Noncommercial package @katastudio/studio-ui via ${kind}`);
    }
  });

  it('rejects a license field that differs from the table (AT04)', () => {
    const root = tmpRepo({ ...base, 'packages/cli/package.json': pkg('@katastudio/cli', 'PolyForm-Noncommercial-1.0.0'), 'packages/cli/LICENSE': 'MIT' });
    expect(checkLicenseBoundary(root)).toEqual(['packages/cli: package.json "license" is "PolyForm-Noncommercial-1.0.0", expected "MIT"']);
  });

  it('rejects a package that is not in the table, and a missing or different LICENSE file', () => {
    const root = tmpRepo({
      ...base,
      'packages/unknown/package.json': pkg('@katastudio/unknown', 'MIT'),
      'packages/cli/package.json': pkg('@katastudio/cli', 'MIT'),
      'packages/starter-ui/package.json': pkg('@katastudio/starter-ui', 'MIT'), 'packages/starter-ui/LICENSE': 'something else',
    });
    expect(checkLicenseBoundary(root)).toEqual([
      'packages/cli: LICENSE file is missing (copy of LICENSE-MIT)',
      'packages/starter-ui: LICENSE differs from the root LICENSE-MIT',
      'packages/unknown: not listed in LICENSING.md (add it to the table before creating the package)',
    ]);
  });

  it('resolves npm: aliases and file:/link: specs to the real target', () => {
    for (const [key, spec] of [['ui', 'npm:@katastudio/studio-ui@0.0.0'], ['ui', 'file:../studio-ui'], ['@katastudio/x', 'link:../studio-ui/']]) {
      const root = tmpRepo({
        ...base,
        'packages/studio-ui/package.json': pkg('@katastudio/studio-ui', 'PolyForm-Noncommercial-1.0.0'), 'packages/studio-ui/LICENSE': 'POLYFORM',
        'packages/starter-ui/package.json': pkg('@katastudio/starter-ui', 'MIT', { [key as string]: spec as string }), 'packages/starter-ui/LICENSE': 'MIT',
      });
      expect(checkLicenseBoundary(root)).toHaveLength(1);
    }
  });

  // E09-02 review: packages/starter is negated out of the root workspaces but stays MIT (LICENSING.md).
  it('checks a project excluded from the root workspaces like a workspace', () => {
    const files = {
      ...base,
      'LICENSING.md': LICENSING.replace('`packages/starter-ui`', '`packages/starter`、`packages/starter-ui`'),
      'package.json': { private: true, workspaces: ['apps/*', 'packages/*', '!packages/starter'] },
      'apps/studio-web/package.json': pkg('@katastudio/studio-web', 'PolyForm-Noncommercial-1.0.0'), 'apps/studio-web/LICENSE': 'POLYFORM',
      'packages/starter/LICENSE': 'MIT',
    };
    expect(checkLicenseBoundary(tmpRepo({ ...files, 'packages/starter/package.json': pkg('kata-starter', 'MIT') }))).toEqual([]);
    expect(checkLicenseBoundary(tmpRepo({ ...files, 'packages/starter/package.json': pkg('kata-starter', 'PolyForm-Noncommercial-1.0.0') }))).toEqual([
      'packages/starter: package.json "license" is "PolyForm-Noncommercial-1.0.0", expected "MIT"',
    ]);
    expect(checkLicenseBoundary(tmpRepo({ ...files, 'packages/starter/package.json': pkg('kata-starter', 'MIT', { '@katastudio/studio-web': '0.0.0' }) }))).toEqual([
      'packages/starter: MIT package depends on PolyForm Noncommercial package @katastudio/studio-web via dependencies (@katastudio/studio-web: 0.0.0)',
    ]);
  });

  it('fails closed when the table cannot be parsed', () => {
    expect(() => parseBoundary('# no table')).toThrow(/not found/);
    expect(() => parseBoundary('## パス別の区分\n\n| 区分 | ライセンス | パス |\n|---|---|---|\n| x | GPL | `packages/a` |\n')).toThrow(/unknown license class/);
  });

  it('parses the real LICENSING.md table (golden)', () => {
    const map = parseBoundary(readFileSync('LICENSING.md', 'utf8'));
    matchGolden(JSON.stringify(Object.fromEntries([...map].sort()), null, 2) + '\n', 'tests/fixtures/golden/license-boundary.json');
  });
});
