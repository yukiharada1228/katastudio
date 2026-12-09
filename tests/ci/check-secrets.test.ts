import { describe, expect, it } from 'vitest';
import { CANARY_PREFIX, findSecrets } from '../../scripts/ci/check-secrets.ts';
import { tmpRepo } from '../helpers/tmp-repo.ts';

// Fake values are assembled at runtime so that this file itself does not look like a secret.
const fakeGithub = 'ghp' + '_' + 'a'.repeat(36);
const fakeAnthropic = 'sk-' + 'ant-' + 'b'.repeat(24);

describe('secret check', () => {
  it('reports the canary marker and token-like strings without echoing them', () => {
    const root = tmpRepo({ 'logs/out.txt': `ok\n${CANARY_PREFIX}abc123\n`, 'src/a.ts': `const t = '${fakeGithub}';\nconst k = '${fakeAnthropic}';\n` });
    expect(findSecrets(root, ['logs/out.txt', 'src/a.ts'])).toEqual([
      { file: 'logs/out.txt', line: 2, rule: 'canary marker' },
      { file: 'src/a.ts', line: 1, rule: 'GitHub token' },
      { file: 'src/a.ts', line: 2, rule: 'Anthropic API key' },
    ]);
  });

  it('ignores the dedicated fixtures directory and clean files', () => {
    const root = tmpRepo({ 'tests/fixtures/secrets/fake.txt': fakeGithub, 'README.md': 'nothing here' });
    expect(findSecrets(root, ['tests/fixtures/secrets/fake.txt', 'README.md'])).toEqual([]);
  });
});
