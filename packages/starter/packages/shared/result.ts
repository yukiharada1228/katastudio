// A success or an expected failure, as a value. Domain operations and use-cases return it instead of throwing
// for failures the caller is meant to handle (ADR-041, ADR-007).
export type Result<T, E> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

export const ok = <T>(value: T): Result<T, never> => ({ ok: true, value });
export const err = <E>(error: E): Result<never, E> => ({ ok: false, error });
