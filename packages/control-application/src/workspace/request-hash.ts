import { createHash } from 'node:crypto';
import type { RequestHash } from '@katastudio/control-domain';

type Json = string | number | boolean | null | readonly Json[] | { readonly [k: string]: Json };

/** JSON with object keys sorted at every level, so that equal requests hash equally regardless of key order. */
export function canonicalJson(v: Json): string {
  if (Array.isArray(v)) return `[${v.map((x: Json) => canonicalJson(x)).join(',')}]`;
  if (v !== null && typeof v === 'object') {
    const o = v as { readonly [k: string]: Json };
    return `{${Object.keys(o).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k] ?? null)}`).join(',')}}`;
  }
  return JSON.stringify(v);
}

/** `sha256:<hex>` of the canonical JSON of the request parameters (the idempotency key itself is not included). */
export function requestHash(params: { readonly [k: string]: Json }): RequestHash {
  return `sha256:${createHash('sha256').update(canonicalJson(params)).digest('hex')}` as RequestHash;
}
