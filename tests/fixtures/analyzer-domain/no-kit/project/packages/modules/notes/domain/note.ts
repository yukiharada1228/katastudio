// A domain without the kit (packages/shared/domain-kit.ts is absent): a local type named like a marker is not a
// marker. Nothing is classified; the missing kit is reported (domain/kit/missing) and every export is unclassified.
type Entity<Name extends string, T> = T & { readonly __entity?: Name };

export type Note = Entity<'Note', { readonly id: string; readonly body: string }>;

export function createNote(body: string): Note {
  return { id: body.slice(0, 8), body };
}
