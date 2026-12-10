// Known limits of static checking (ADR-019 D-7). Lines marked `limit:` are NOT detected by the prototype;
// the test asserts that, so the documented limit stays true. These are covered by the runtime boundary
// (binding-only access, no credentials in the app) and by review, not by db:policy.
declare const external: any; // a value that never had a Drizzle/D1 type (e.g. from JSON, an untyped library)

export async function limits() {
  await external.transaction(async () => {}); // limit: no Drizzle type to follow
  const F = globalThis.Function; // limit: aliased Function constructor
  F('return 1')(); // limit: aliased Function constructor
  (globalThis as any)['ev' + 'al']('1'); // limit: computed global access
  (globalThis as any).process['getBuiltin' + 'Module']('node:' + 'sqlite'); // limit: computed access to a module loader
  external.loader('node:sqlite'); // limit: a loader reached through an untyped value under another name
}
