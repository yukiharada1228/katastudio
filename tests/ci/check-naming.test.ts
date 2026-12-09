import { describe, expect, it } from 'vitest';
import { findNaming } from '../../scripts/ci/check-naming.ts';
import { tmpRepo } from '../helpers/tmp-repo.ts';

describe('naming check (design doc §30)', () => {
  it('reports `studio add` used as a public command (AT03)', () => {
    const root = tmpRepo({ 'packages/starter/CLAUDE.md': '機能の追加は\n`studio add auth` を実行する\n' });
    expect(findNaming(root, ['packages/starter/CLAUDE.md'])).toEqual([
      { file: 'packages/starter/CLAUDE.md', line: 2, text: '`studio add auth` を実行する', why: '`studio <subcommand>` (use `kata`)' },
    ]);
  });

  it('reports `npx studio` and a bin named studio', () => {
    const root = tmpRepo({ 'README.md': 'run npx studio\n', 'packages/cli/package.json': { name: '@katastudio/cli', bin: { studio: 'dist/cli.js' } } });
    const f = findNaming(root, ['README.md', 'packages/cli/package.json']);
    expect(f.map((x) => `${x.file}:${x.why}`)).toEqual(['README.md:`npx studio` and similar runners (use `kata`)', 'packages/cli/package.json:bin name `studio` (use `kata`)']);
  });

  it('allows internal paths, the product name and the kata command', () => {
    const root = tmpRepo({ 'README.md': 'apps/studio-web と packages/studio-ui、.studio/modules.lock.json。KataStudio add-on。`kata add auth`\n' });
    expect(findNaming(root, ['README.md'])).toEqual([]);
  });

  it('skips docs/ and planning/ (quoted rules and the received design text)', () => {
    const root = tmpRepo({ 'docs/x.md': 'studio add', 'planning/x.json': '"studio add"' });
    expect(findNaming(root, ['docs/x.md', 'planning/x.json'])).toEqual([]);
  });
});

describe('naming check: other runners and bin forms', () => {
  it('reports runners, shell prompts, program names and a string bin named studio', () => {
    const root = tmpRepo({
      'README.md': 'bunx studio\nnpm exec studio\n$ studio\nstudio --version\nstudio skills list\n',
      'packages/cli/src/main.ts': "program.name('studio');\n",
      'packages/cli/package.json': { name: '@x/studio', bin: 'dist/cli.js' },
      'packages/cli/bin/studio': '#!/bin/sh\nnpx studio add "$@"\n',
    });
    const f = findNaming(root, ['README.md', 'packages/cli/src/main.ts', 'packages/cli/package.json', 'packages/cli/bin/studio']);
    expect(f.map((x) => `${x.file}:${x.line}`)).toEqual([
      'README.md:1', 'README.md:2', 'README.md:3', 'README.md:4', 'README.md:5',
      'packages/cli/src/main.ts:1', 'packages/cli/package.json:1', 'packages/cli/bin/studio:2', 'packages/cli/bin/studio:2',
    ]);
  });
});
