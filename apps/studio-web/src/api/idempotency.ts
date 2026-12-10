// Idempotency keys of mutations (contract: (operation, key) with the same request replays the stored answer, a
// different request with the same key is CONFLICT idempotency_key_reused).
//
// A form keeps one key per request content: submitting the same content again (a double click, a retry after a
// network error or a 503) sends the same key, so the server creates the project once. Changing the content after a
// failure takes a new key. After a success the form is reset with `reset()`.
import { useRef } from "react";

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

export interface IdempotencyKeys {
  /** The key for this request content (any stable string, e.g. JSON of the input without the key). */
  keyFor(fingerprint: string): string;
  reset(): void;
}

export function createIdempotencyKeys(generate: () => string = newIdempotencyKey): IdempotencyKeys {
  let current: { fingerprint: string; key: string } | null = null;
  return {
    keyFor(fingerprint) {
      if (current?.fingerprint !== fingerprint) current = { fingerprint, key: generate() };
      return current.key;
    },
    reset() {
      current = null;
    },
  };
}

export function useIdempotencyKeys(): IdempotencyKeys {
  const ref = useRef<IdempotencyKeys | null>(null);
  ref.current ??= createIdempotencyKeys();
  return ref.current;
}
