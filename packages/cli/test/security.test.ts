// Test Plan (security): a canary secret value put where a secret must not go is refused, and the rejection reasons
// never echo it; the committed contract files do not contain it.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CommandOutputSchema, ModuleLockSchema, ModuleManifestSchema, validate } from '../src/contracts/index.ts';
import { CANARY, clone, fixture } from './helpers.ts';

type M = Record<string, unknown>;

function attempts(): [string, ReturnType<typeof validate>][] {
  const manifest = fixture<M>('manifest/auth.valid.json');
  const lock = fixture<{ modules: M[] }>('lock/modules.lock.valid.json');
  const out = fixture<M>('golden/add-success.json');
  const m1 = clone(manifest);
  (m1.requiredSecrets as M[])[0]!.value = CANARY;
  const m2 = clone(manifest);
  (m2.requiredSecrets as M[])[0]!.name = `BETTER_AUTH_SECRET=${CANARY}`;
  const m3 = clone(manifest);
  (m3.requiredSecrets as M[])[0]!.default = CANARY;
  const l1 = clone(lock);
  (l1.modules[0]!.inputs as M).authSecret = CANARY;
  const l2 = clone(lock);
  l1.modules[0]!.env = { BETTER_AUTH_SECRET: CANARY };
  (l2.modules[0]!.inputs as M).provider = `google\n${CANARY}`;
  const o1 = clone(out);
  o1.env = { BETTER_AUTH_SECRET: CANARY };
  const o2 = clone(out);
  ((o2.changes as M[])[0]!).content = CANARY;
  const o3 = clone(out);
  o3.data = { content: `API_KEY=${CANARY}`, env: { SECRET: CANARY } };
  return [
    ['manifest requiredSecrets.value', validate(ModuleManifestSchema, m1)],
    ['manifest NAME=value', validate(ModuleManifestSchema, m2)],
    ['manifest requiredSecrets.default', validate(ModuleManifestSchema, m3)],
    ['lock secret-like input', validate(ModuleLockSchema, l1)],
    ['lock multi-line input', validate(ModuleLockSchema, l2)],
    ['output env', validate(CommandOutputSchema, o1)],
    ['output file content', validate(CommandOutputSchema, o2)],
    ['output data content/env', validate(CommandOutputSchema, o3)],
  ];
}

describe('canary', () => {
  it.each(attempts())('%s is refused without echoing the value', (_n, r) => {
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain(CANARY);
  });

  it('does not appear in the committed contract files', () => {
    const root = fileURLToPath(new URL('../../', import.meta.url));
    const files: string[] = [];
    const walk = (d: string) => {
      for (const e of readdirSync(d)) {
        if (e === 'node_modules' || e === 'dist') continue;
        const p = join(d, e);
        if (statSync(p).isDirectory()) walk(p);
        else files.push(p);
      }
    };
    walk(join(root, 'cli/src'));
    walk(join(root, 'cli/test/fixtures'));
    walk(join(root, 'module-registry'));
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) expect(readFileSync(f, 'utf8'), f).not.toContain(CANARY);
  });
});
