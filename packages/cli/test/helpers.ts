import { readFileSync } from 'node:fs';

export function fixture<T = unknown>(rel: string): T {
  return JSON.parse(readFileSync(new URL(`./fixtures/${rel}`, import.meta.url), 'utf8')) as T;
}

/** A deep copy that the test may mutate. */
export function clone<T>(v: T): T {
  return structuredClone(v);
}

/** Canary: a fake secret value. It must never appear in outputs, issues or committed files (Test Plan: security). */
export const CANARY = 'kata-canary-7f3a9c1e5b2d';
