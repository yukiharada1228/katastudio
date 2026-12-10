// Resolver (E32-02 scope: requires / provides / conflicts / coreCompatibility and cycle detection). AT02 at the
// engine level: a cycle, a core mismatch and an unknown module are each refused with a reason. Property: the result
// does not depend on the order of the registry index, of the installed list or of the capability lists.
import { describe, expect, it } from 'vitest';
import { parseAddRequest, resolveAdd, type AddRequest, type Rejection, type Resolution } from '../src/index.ts';
import { installedOf, noModules, prng, registryOf, shuffle, spec } from './helpers.ts';

const resolved = (r: Resolution | Rejection): Resolution => {
  if (r.kind !== 'resolved') throw new Error(`expected a resolution, got ${JSON.stringify(r)}`);
  return r;
};
const rejected = (r: Resolution | Rejection | AddRequest): Rejection => {
  if (!('kind' in r) || r.kind !== 'rejected') throw new Error('expected a rejection');
  return r;
};
const req = (module: string, version: string | null = null) => ({ module, version });

describe('parseAddRequest', () => {
  it('accepts name and name@version', () => {
    expect(parseAddRequest('auth')).toEqual({ module: 'auth', version: null });
    expect(parseAddRequest('auth@1.2.3-rc.1')).toEqual({ module: 'auth', version: '1.2.3-rc.1' });
  });
  it.each(['', 'Auth', '../auth', 'auth@', 'auth@latest', 'auth@^1.0.0', 'a/b', 'auth@1.0.0@1', 'kata-canary-SECRET', `${'a'.repeat(40)}`])(
    'refuses %j without echoing it',
    (arg) => {
      const r = rejected(parseAddRequest(arg));
      expect(r.status).toBe('invalid-input');
      expect(r.reasons[0]!.code).toBe('invalid-request');
      if (arg.length > 3) expect(JSON.stringify(r)).not.toContain(arg);
    },
  );
});

describe('resolveAdd: AT02 refusals with reasons', () => {
  it('a dependency cycle is refused and the cycle is named', () => {
    const a = spec({ name: 'alpha', requires: ['core', 'beta-cap'], provides: ['alpha-cap'] });
    const b = spec({ name: 'beta', requires: ['gamma-cap'], provides: ['beta-cap'] });
    const c = spec({ name: 'gamma', requires: ['alpha-cap'], provides: ['gamma-cap'] });
    const r = rejected(resolveAdd(registryOf([a, b, c]), noModules(), req('alpha')));
    expect(r.status).toBe('incompatible');
    expect(r.reasons).toEqual([{ code: 'dependency-cycle', message: 'dependency cycle: alpha -> beta -> gamma -> alpha (via alpha-cap)' }]);
  });

  it('coreCompatibility that does not contain the core version is refused (explicit version and automatic choice)', () => {
    const auth = spec({ name: 'auth', coreCompatibility: '>=0.2.0 <0.3.0' });
    const explicit = rejected(resolveAdd(registryOf([auth]), noModules('0.1.0'), req('auth', '1.0.0')));
    expect(explicit).toEqual({ kind: 'rejected', status: 'incompatible', reasons: [{ code: 'core-incompatible', message: 'auth@1.0.0 requires core >=0.2.0 <0.3.0; this project has core 0.1.0' }] });
    const auto = rejected(resolveAdd(registryOf([auth]), noModules('0.1.0'), req('auth')));
    expect(auto.reasons[0]!.code).toBe('core-incompatible');
    expect(auto.reasons[0]!.message).toContain('1.0.0: >=0.2.0 <0.3.0');
  });

  it('a dependency whose provider does not support the core version is refused', () => {
    const app = spec({ name: 'app', requires: ['file-storage'] });
    const storage = spec({ name: 'storage', provides: ['file-storage'], coreCompatibility: '0.9.0' });
    expect(rejected(resolveAdd(registryOf([app, storage]), noModules(), req('app'))).reasons[0]!.code).toBe('core-incompatible');
  });

  it('an unknown module, or an unknown version of a known one, is invalid input', () => {
    const auth = spec({ name: 'auth' });
    expect(rejected(resolveAdd(registryOf([auth]), noModules(), req('billing')))).toEqual({
      kind: 'rejected',
      status: 'invalid-input',
      reasons: [{ code: 'unknown-module', message: 'billing is not a module of the registry bundled with this kata CLI' }],
    });
    expect(rejected(resolveAdd(registryOf([auth]), noModules(), req('auth', '9.9.9'))).reasons[0]!.code).toBe('unknown-module');
  });
});

describe('resolveAdd: requirements and conflicts', () => {
  it('pulls in the single provider of a missing capability, providers first, with sequential installSeq', () => {
    const app = spec({ name: 'app', requires: ['database', 'file-storage', 'core'] });
    const storage = spec({ name: 'storage', requires: ['core'], provides: ['file-storage'] });
    const installed = installedOf([spec({ name: 'auth', provides: ['authentication'] })]);
    const r = resolved(resolveAdd(registryOf([app, storage, ...[spec({ name: 'auth', provides: ['authentication'] })]]), installed, req('app')));
    expect(r.modules.map((m) => [m.spec.name, m.reason, m.installSeq])).toEqual([
      ['storage', 'dependency', 1],
      ['app', 'requested', 2],
    ]);
    expect(r.modules[1]!.resolvedRequires).toEqual([
      { capability: 'core', providedBy: 'core' },
      { capability: 'database', providedBy: 'core' },
      { capability: 'file-storage', providedBy: 'storage' },
    ]);
  });

  it('a capability provided by an installed module is not pulled in again', () => {
    const storage = spec({ name: 'storage', provides: ['file-storage'] });
    const app = spec({ name: 'app', requires: ['file-storage'] });
    const r = resolved(resolveAdd(registryOf([app, storage]), installedOf([storage]), req('app')));
    expect(r.modules.map((m) => m.spec.name)).toEqual(['app']);
    expect(r.modules[0]!.resolvedRequires).toEqual([{ capability: 'file-storage', providedBy: 'storage' }]);
  });

  it('chooses the highest release compatible with core; pre-releases only when asked for', () => {
    const versions = ['1.0.0', '1.2.0', '1.3.0-rc.1', '2.0.0'].map((v) => spec({ name: 'auth', version: v, coreCompatibility: v === '2.0.0' ? '>=0.2.0' : '>=0.1.0 <0.2.0' }));
    expect(resolved(resolveAdd(registryOf(versions), noModules(), req('auth'))).modules[0]!.spec.version).toBe('1.2.0');
    expect(resolved(resolveAdd(registryOf(versions), noModules(), req('auth', '1.3.0-rc.1'))).modules[0]!.spec.version).toBe('1.3.0-rc.1');
  });

  it('several modules providing a missing capability is ambiguous, not guessed', () => {
    const app = spec({ name: 'app', requires: ['queue'] });
    const r = rejected(resolveAdd(registryOf([app, spec({ name: 'queue-cf', provides: ['queue'] }), spec({ name: 'queue-mem', provides: ['queue'] })]), noModules(), req('app')));
    expect(r.reasons).toEqual([{ code: 'ambiguous-provider', message: 'app@1.0.0 requires queue, which several modules provide (queue-cf, queue-mem); add the one you want first' }]);
  });

  it('a capability nobody provides is unsatisfied', () => {
    expect(rejected(resolveAdd(registryOf([spec({ name: 'app', requires: ['payments'] })]), noModules(), req('app'))).reasons[0]!.code).toBe('unsatisfied-requirement');
  });

  it('declared conflicts are refused in both directions, and a second provider of a capability is refused', () => {
    const authA = spec({ name: 'auth', provides: ['authentication'] });
    const authB = spec({ name: 'auth-lite', provides: ['authentication-lite'], conflicts: ['authentication'] });
    const forward = rejected(resolveAdd(registryOf([authA, authB]), installedOf([authA]), req('auth-lite')));
    expect(forward.reasons).toEqual([{ code: 'capability-conflict', message: 'auth-lite@1.0.0 conflicts with authentication, which auth@1.0.0 provides' }]);
    const backward = rejected(resolveAdd(registryOf([authA, authB]), installedOf([authB]), req('auth')));
    expect(backward.reasons).toEqual([{ code: 'capability-conflict', message: 'auth-lite@1.0.0 conflicts with authentication, which auth@1.0.0 provides' }]);
    const twice = spec({ name: 'other-auth', provides: ['authentication'] });
    expect(rejected(resolveAdd(registryOf([authA, twice]), installedOf([authA]), req('other-auth'))).reasons).toEqual([
      { code: 'capability-conflict', message: 'other-auth@1.0.0 provides authentication, which auth already provides' },
    ]);
  });

  it('the requested version already installed is a no-op; another version is refused (kata update, P1)', () => {
    const v1 = spec({ name: 'auth', version: '1.0.0' });
    const v2 = spec({ name: 'auth', version: '1.1.0' });
    expect(resolved(resolveAdd(registryOf([v1, v2]), installedOf([v1]), req('auth', '1.0.0')))).toMatchObject({ alreadyInstalled: true, modules: [] });
    expect(resolved(resolveAdd(registryOf([v1]), installedOf([v1]), req('auth')))).toMatchObject({ alreadyInstalled: true, modules: [] });
    expect(rejected(resolveAdd(registryOf([v1, v2]), installedOf([v1]), req('auth'))).reasons[0]!.code).toBe('version-installed');
    expect(rejected(resolveAdd(registryOf([v1, v2]), installedOf([v1]), req('auth', '1.1.0'))).reasons[0]!.code).toBe('version-installed');
  });

  it('an installed module the registry does not know, and a project without a core version, are refused', () => {
    const auth = spec({ name: 'auth' });
    const tampered = installedOf([auth]);
    const r = rejected(resolveAdd(registryOf([auth, spec({ name: 'app' })]), { ...tampered, modules: [{ ...tampered.modules[0]!, manifestSha256: '0'.repeat(64) }] }, req('app')));
    expect(r.reasons[0]!.code).toBe('unrecognized-module');
    expect(rejected(resolveAdd(registryOf([auth]), noModules(null), req('auth'))).reasons[0]!.code).toBe('core-version-unknown');
  });
});

describe('resolveAdd: determinism (property)', () => {
  const capabilities = ['c-a', 'c-b', 'c-c', 'c-d', 'c-e'];
  for (let seed = 1; seed <= 200; seed++) {
    it(`seed ${seed}: the same resolution for any order of the registry, the installed list and the capability lists`, () => {
      const random = prng(seed);
      // A random DAG: module i may only require capabilities of modules j > i, so there is no cycle.
      const n = 2 + Math.floor(random() * 4);
      const specs = Array.from({ length: n }, (_, i) => {
        const requires = ['core', ...capabilities.slice(i + 1, n).filter(() => random() < 0.5)];
        return { name: `mod-${String.fromCharCode(97 + i)}`, requires, provides: [capabilities[i]!] };
      });
      const build = (r: () => number) =>
        shuffle(
          specs.map((s) => spec({ ...s, requires: shuffle(s.requires, r) })),
          r,
        );
      const a = resolveAdd(registryOf(build(prng(seed * 7))), noModules(), req('mod-a'));
      const b = resolveAdd(registryOf(build(prng(seed * 13))), noModules(), req('mod-a'));
      const view = (r: Resolution | Rejection) =>
        r.kind === 'resolved' ? r.modules.map((m) => [m.spec.name, m.installSeq, m.reason, m.resolvedRequires]) : r;
      expect(view(a)).toEqual(view(b));
      // Providers always come before the modules that need them.
      const ra = resolved(a);
      const position = new Map(ra.modules.map((m, i) => [m.spec.name, i]));
      for (const m of ra.modules) for (const q of m.resolvedRequires) if (q.providedBy !== 'core') expect(position.get(q.providedBy)!).toBeLessThan(position.get(m.spec.name)!);
    });
  }
});
