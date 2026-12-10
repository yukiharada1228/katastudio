// Negative: a computed module name may load the ORM or a driver; it cannot be resolved, so it never passes. expect: arch/unknown/unresolved unresolved
export const load = (name: string) => import(name);
