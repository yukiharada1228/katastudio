// Module lock (.studio/modules.lock.json): the fields E32-12 §9.3 measured as necessary for the P1 3-way update are
// required, and nothing that could hold a secret or file content is accepted.
import { describe, expect, it } from 'vitest';
import { ModuleLockSchema, RegistryIndexSchema, validate, type ModuleLock } from '../src/contracts/index.ts';
import { clone, fixture } from './helpers.ts';

const lock = fixture<ModuleLock>('lock/modules.lock.valid.json');

type M = Record<string, unknown>;
function mutate(fn: (l: { modules: M[] } & M) => void): unknown {
  const l = clone(lock) as unknown as { modules: M[] } & M;
  fn(l);
  return l;
}

describe('lock', () => {
  it('fixture is valid', () => {
    expect(validate(ModuleLockSchema, lock)).toEqual({ ok: true, value: lock });
  });

  it.each(['registryCommit', 'manifestSha256', 'version', 'inputs', 'files', 'integrationEdits', 'installSeq', 'dependencies', 'generator'])(
    '3-way base field %s is required (E32-12 §9.3)',
    (field) => {
      const l = mutate((x) => {
        const m = x.modules[0]!;
        if (field === 'registryCommit') delete (m.registry as M).registryCommit;
        else delete m[field];
      });
      expect(validate(ModuleLockSchema, l).ok).toBe(false);
    },
  );

  const negatives: [string, (l: { modules: M[] } & M) => void, string, RegExp][] = [
    ['secret value in a module', (l) => (l.modules[0]!.secrets = { BETTER_AUTH_SECRET: 'x' }), 'modules.0', /Unrecognized key/],
    ['credential-like input key', (l) => ((l.modules[0]!.inputs as M).apiKey = 'x'), 'modules.0.inputs.apiKey', /credential/],
    ['clientSecret input key', (l) => ((l.modules[0]!.inputs as M).clientSecret = 'x'), 'modules.0.inputs.clientSecret', /credential/],
    ['nested input value', (l) => ((l.modules[0]!.inputs as M).provider = { token: 'x' }), 'modules.0.inputs.provider', /Invalid input/],
    ['file content in the lock', (l) => (((l.modules[0]!.files as M[])[0]!).content = 'export const x = 1;'), 'modules.0.files.0', /Unrecognized key/],
    ['remote registry', (l) => ((l.modules[0]!.registry as M).kind = 'remote'), 'modules.0.registry.kind', /expected "bundled"/],
    ['registry URL', (l) => ((l.modules[0]!.registry as M).url = 'https://example.invalid/'), 'modules.0.registry', /Unrecognized key/],
    ['integration edit at a wrong file', (l) => (((l.modules[0]!.integrationEdits as M[])[0]!).path = 'src/other.ts'), 'modules.0.integrationEdits.0.path', /edits apps\/api\/src\/composition.ts/],
    ['duplicate module', (l) => l.modules.push({ ...clone(l.modules[0]!), installSeq: 9 }), 'modules.2.name', /listed twice/],
    ['duplicate installSeq', (l) => (l.modules[1]!.installSeq = 0), 'modules.1.installSeq', /duplicate installSeq/],
    ['provider installed later', (l) => (l.modules[0]!.resolvedRequires = [{ capability: 'files', providedBy: 'storage' }]), 'modules.0.resolvedRequires.0.providedBy', /installed after/],
    ['provider missing', (l) => (l.modules[1]!.resolvedRequires = [{ capability: 'x', providedBy: 'billing' }]), 'modules.1.resolvedRequires.0.providedBy', /not in the lock/],
    ['same seq on one shared file', (l) => (((l.modules[1]!.integrationEdits as M[])[0]!).seq = 0), 'modules', /share a seq/],
    ['path traversal in files', (l) => (((l.modules[0]!.files as M[])[0]!).path = '../x'), 'modules.0.files.0.path', /traversal/],
    ['lock schemaVersion 2', (l) => (l.schemaVersion = 2), 'schemaVersion', /expected 1/],
  ];
  it.each(negatives)('rejects: %s', (_n, fn, path, message) => {
    const r = validate(ModuleLockSchema, mutate(fn));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues.some((i) => i.path === path && message.test(i.message)), JSON.stringify(r.issues)).toBe(true);
  });
});

describe('bundled registry index', () => {
  const index = {
    schemaVersion: 1,
    registryCommit: '5c7ef6000000000000000000000000000000beef',
    modules: [{ name: 'auth', version: '1.0.0', manifestPath: 'auth/1.0.0/manifest.json', manifestSha256: 'a'.repeat(64) }],
  };
  it('accepts a bundled index', () => {
    expect(validate(RegistryIndexSchema, index).ok).toBe(true);
  });
  it.each([
    ['a URL instead of a path', { manifestPath: 'https://example.invalid/auth/1.0.0/manifest.json' }],
    ['a path to another module', { manifestPath: 'storage/1.0.0/manifest.json' }],
    ['traversal', { manifestPath: 'auth/../../x/manifest.json' }],
    ['an extra source field', { source: 'https://example.invalid' }],
  ])('rejects %s', (_n, patch) => {
    const bad = clone(index);
    Object.assign(bad.modules[0]!, patch);
    expect(validate(RegistryIndexSchema, bad).ok).toBe(false);
  });
});
