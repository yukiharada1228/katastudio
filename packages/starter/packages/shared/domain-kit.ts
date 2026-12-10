// Type-only declaration kit for domain/ (ADR-007). It has no runtime code and imports no package.
//
// A domain element declares its kind by wrapping its type in one of these markers. The Analyzer recognizes a
// marker by the declaration it resolves to (this file, following import aliases), never by its name.
//
// Shape (decided in E10-02): each marker is the wrapped type intersected with one optional phantom property.
// - No value of the property ever exists at runtime, and a plain object of the right shape is assignable
//   without a cast (`return ok({ ...booking, status: "cancelled" })`).
// - Two markers with different names are not assignable to each other when the wrapped types are objects
//   (the phantom literals differ). A marker is not a brand: a nominal value (an id that must be parsed) puts
//   its own brand inside T, e.g. `ValueObject<"BookingId", string & { readonly __brand: "BookingId" }>`.
import type { Result } from "./result";

/** Something with an identity that lives through several states. Usually a union of its `State`s. */
export type Entity<Name extends string, T> = T & { readonly __entity?: Name };

/** An immutable value compared by content (an amount, a slot, a parsed id). */
export type ValueObject<Name extends string, T> = T & { readonly __value?: Name };

/** One state of an entity. Transition candidates are derived only between declared states. */
export type State<EntityName extends string, T> = T & { readonly __stateOf?: EntityName };

/** An expected business failure, returned as the error of a `Result`. */
export type DomainError<Name extends string, T> = T & { readonly __error?: Name };

/**
 * A business operation: a pure function from its declared input to a `Result`. Declare it on a `const`
 * (`export const cancel: Operation<A, B, E> = …` or `… satisfies Operation<A, B, E>`); a `function` declaration
 * cannot carry the marker.
 */
export type Operation<I, O, E> = (input: I) => Result<O, E>;
