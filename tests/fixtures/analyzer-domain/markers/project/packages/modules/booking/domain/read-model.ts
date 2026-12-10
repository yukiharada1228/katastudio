// negative n-forged-marker: a local type that merely shares the marker's name. It must not count as a marker.
type Entity<Name extends string, T> = T & { readonly __entity?: Name };

// negative n-helper-type: a read model shape. It is not an entity.
export type BookingRow = Entity<'BookingRow', { readonly id: string; readonly slot: string; readonly label: string }>;
