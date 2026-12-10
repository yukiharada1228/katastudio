// Type-only declaration kit (no runtime code). The analyzer recognizes a marker by the identity of the
// declaration it resolves to (this file), never by its name.
import type { Result } from './result.ts';

export type Entity<Name extends string, T> = T & { readonly __entity?: Name };
export type ValueObject<Name extends string, T> = T & { readonly __value?: Name };
export type State<EntityName extends string, T> = T & { readonly __stateOf?: EntityName };
export type DomainError<Name extends string, T> = T & { readonly __error?: Name };
export type Operation<I, O, E> = (input: I) => Result<O, E>;
