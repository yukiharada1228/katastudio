// Canonical JSON (the planDigest input), semantic version precedence and the restricted range form.
import { describe, expect, it } from 'vitest';
import { canonicalJson, compareSemver, satisfies } from '../src/index.ts';
import { prng, shuffle } from './helpers.ts';

describe('canonicalJson', () => {
  it('sorts keys recursively, keeps array order, drops undefined members, no whitespace', () => {
    expect(canonicalJson({ b: 1, a: [{ d: null, c: 'x' }, 2], u: undefined })).toBe('{"a":[{"c":"x","d":null},2],"b":1}');
  });
  it('does not depend on key insertion order (property)', () => {
    for (let seed = 1; seed <= 50; seed++) {
      const entries = Array.from({ length: 8 }, (_, i) => [`k${i}`, { [`n${i}`]: i, z: [i] }] as const);
      const a = Object.fromEntries(shuffle(entries, prng(seed)));
      const b = Object.fromEntries(shuffle(entries, prng(seed + 1000)));
      expect(canonicalJson(a)).toBe(canonicalJson(b));
    }
  });
  it('refuses values that are not JSON', () => {
    expect(() => canonicalJson({ x: Number.NaN })).toThrow(TypeError);
    expect(() => canonicalJson({ x: () => 1 })).toThrow(TypeError);
    expect(() => canonicalJson({ x: 1n })).toThrow(TypeError);
  });
});

describe('semver', () => {
  it('orders by semver precedence (semver.org §11 example)', () => {
    const ordered = ['1.0.0-alpha', '1.0.0-alpha.1', '1.0.0-alpha.beta', '1.0.0-beta', '1.0.0-beta.2', '1.0.0-beta.11', '1.0.0-rc.1', '1.0.0', '1.0.1', '1.1.0', '2.0.0', '10.0.0'];
    const sorted = shuffle(ordered, prng(7)).sort(compareSemver);
    expect(sorted).toEqual(ordered);
  });
  it('evaluates only `A`, `>=A` and `>=A <B`', () => {
    expect(satisfies('0.1.5', '>=0.1.0 <0.2.0')).toEqual({ ok: true, satisfied: true });
    expect(satisfies('0.2.0', '>=0.1.0 <0.2.0')).toEqual({ ok: true, satisfied: false });
    expect(satisfies('0.2.0-rc.1', '>=0.1.0 <0.2.0')).toEqual({ ok: true, satisfied: true });
    expect(satisfies('0.1.0', '0.1.0')).toEqual({ ok: true, satisfied: true });
    expect(satisfies('3.0.0', '>=0.1.0')).toEqual({ ok: true, satisfied: true });
    for (const r of ['^0.1.0', '~0.1.0', '0.1.x', '*', '>=0.1.0 || <1.0.0', '<0.2.0', '>0.1.0']) expect(satisfies('0.1.0', r)).toEqual({ ok: false });
  });
});
