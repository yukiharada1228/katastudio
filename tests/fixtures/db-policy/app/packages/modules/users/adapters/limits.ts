// Known limits of static checking (ADR-019 D-7). Lines marked `limit:` are NOT detected by the prototype;
// the test asserts that, so the documented limit stays true. These are covered by the runtime boundary
// (binding-only access, no credentials in the app) and by review, not by db:policy.
import type { Db } from '../../../../apps/api/src/composition.ts';

declare const external: any; // a value that never had a Drizzle/D1 type (e.g. from JSON, an untyped library)

// type erasure is followed through public properties to two levels and through arrays; not through functions,
// private members or deeper nesting
class Keeper {
  constructor(private readonly db: Db) {}
}

export async function limits(db: Db) {
  const get = () => db;
  (get as any)().transaction(async () => {}); // limit: a function that returns the database, erased as a whole
  (new Keeper(db) as any).db.run('x'); // limit: a private member is not followed
  const deep = { a: { b: { db } } };
  (deep as any).a.b.db.run('x'); // limit: deeper than two property levels
  await external.transaction(async () => {}); // limit: no Drizzle type to follow
  const F = globalThis.Function; // limit: aliased Function constructor
  F('return 1')(); // limit: aliased Function constructor
  (globalThis as any)['ev' + 'al']('1'); // limit: computed global access
  (globalThis as any).process['getBuiltin' + 'Module']('node:' + 'sqlite'); // limit: computed access to a module loader
  external.loader('node:sqlite'); // limit: a loader reached through an untyped value under another name
}
