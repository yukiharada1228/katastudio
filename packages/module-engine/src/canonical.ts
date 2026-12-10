// Canonical JSON and SHA-256 (ADR-024 (1): planDigest is the SHA-256 of the plan as JSON with a fixed key order;
// the prototype is spikes/e32-12/lib/util.mjs `canonical`). Object keys are sorted by UTF-16 code unit order (the
// default Array.prototype.sort, independent of the locale), arrays keep their order, there is no whitespace, and
// `undefined` members are left out. Only JSON values are accepted: a non-finite number, a function, a symbol or a
// bigint is a bug of the caller and throws instead of being silently rendered.
import { createHash } from 'node:crypto';

export type Json = null | boolean | number | string | Json[] | { [key: string]: Json | undefined };

export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('canonicalJson: non-finite number');
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const keys = Object.keys(obj)
      .filter((k) => obj[k] !== undefined)
      .sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',')}}`;
  }
  throw new TypeError(`canonicalJson: ${typeof value} is not a JSON value`);
}

export const sha256Hex = (bytes: Uint8Array | string): string => createHash('sha256').update(bytes).digest('hex');

/** Byte-order comparison of two strings (UTF-16 code units), for sorting that never depends on the locale. */
export const compareStrings = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
