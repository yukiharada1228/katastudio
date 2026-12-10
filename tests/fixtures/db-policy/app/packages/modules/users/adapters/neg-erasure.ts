// Negative fixture: a Drizzle database or D1 binding that loses its type by a declared type (annotation, assignment,
// return type, property, literal, spread), not only by a cast (ADR-019 D-6). Each is unresolved.
import type { Db } from '../../../../apps/api/src/composition.ts';
import type { Bindings } from '../../../../apps/api/src/bindings.ts';

interface Box {
  v: unknown;
}

class Holder {
  v: unknown = null;
}

export async function erasures(db: Db, env: Bindings, box: Box, holder: Holder) {
  const a: any = db; // expect: db-policy/unresolved
  await a.$client.prepare('DROP TABLE users').run();
  ([db] as any[])[0].transaction(async () => {}); // expect: db-policy/unresolved
  ({ db } as any).db.run('x'); // expect: db-policy/unresolved
  (env as any).DB.prepare('DELETE FROM users').run(); // expect: db-policy/unresolved
  const e: any = env; // expect: db-policy/unresolved
  void e;
  let u: unknown;
  u = db; // expect: db-policy/unresolved
  void u;
  const leak = (): any => db; // expect: db-policy/unresolved
  void leak;
  box.v = db; // expect: db-policy/unresolved
  holder.v = env.DB; // expect: db-policy/unresolved
  const copy = { ...db }; // expect: db-policy/unresolved
  void copy;
  const o: Record<string, unknown> = { db }; // expect: db-policy/unresolved
  void o;
  const nested: { deps: object } = { deps: { db } }; // expect: db-policy/unresolved
  void nested;
}

export function leakReturn(db: Db): unknown {
  return db; // expect: db-policy/unresolved
}

export class Field {
  readonly kept: unknown;
  constructor(db: Db) {
    this.kept = db; // expect: db-policy/unresolved
  }
}

// positive: the declared type keeps the database or binding
export function kept(db: Db, env: Bindings) {
  const same: Db = db;
  const deps: { db: Db } = { db };
  const list: Db[] = [db];
  const binding: Bindings['DB'] = env.DB;
  const maybe: Db | undefined = db;
  return { same, deps, list, binding, maybe };
}
