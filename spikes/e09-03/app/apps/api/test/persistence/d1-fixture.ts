import { readFileSync, readdirSync } from "node:fs";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

/** Local workerd D1 binding, with the actual independent migration chain. */
type FixtureOptions = {
  worker?: {
    script: string;
    bindings: Record<string, string>;
  };
};
/** Miniflare's host proxy can finalize statement handles before an async batch
 * reaches workerd. Keep only in-flight arguments alive; do not serialize/retry
 * database operations or change the real D1 transaction semantics. */
export function retainD1BatchStatements(database: D1Database): D1Database {
  const pending = new Set<{ statements: D1PreparedStatement[] }>();
  const batch = async <T = unknown>(statements: D1PreparedStatement[]) => {
    const operation = { statements };
    pending.add(operation);
    try { return await database.batch<T>(statements); }
    finally { pending.delete(operation); }
  };
  return new Proxy(database, {
    get(target, key) { return key === "batch" ? batch : Reflect.get(target, key); },
  });
}

export async function createD1Fixture(options: FixtureOptions = {}) {
  let outboundRequests=0;
  const runtime = new Miniflare(convertV4MiniflareOptions({
    modules: true,
    script: options.worker?.script??"export default { fetch() { return new Response('D1 fixture'); } }",
    compatibilityDate: "2026-11-01",
    ...(options.worker ? {
      compatibilityFlags: ['nodejs_compat'],
      bindings: options.worker.bindings,
      host: '127.0.0.1', port: 0,
      outboundService: async () => {
        outboundRequests++;
        return new Response('External requests forbidden', {status: 502});
      },
    } : {}),
    d1Databases: ["DB"],
  }));
  try {
    const database = retainD1BatchStatements(await runtime.getD1Database("DB") as unknown as D1Database);
    const directory = new URL("../../../../../migrations/", import.meta.url);
    const migrations = readdirSync(directory).filter(name => /^\d{14}_/.test(name)).sort();
    for (const folder of migrations) {
      const migration = readFileSync(new URL(`${folder}/migration.sql`, directory), "utf8");
      const statements = migration.split("--> statement-breakpoint").map(value => value.trim()).filter(Boolean);
      for (let offset = 0; offset < statements.length; offset += 25) {
        await database.batch(statements.slice(offset, offset + 25).map(sql => database.prepare(sql)));
      }
    }
    return {
      runtime,
      database,
      origin: options.worker ? (await runtime.ready).origin : undefined,
      outboundRequests: () => outboundRequests,
      dispose: () => runtime.dispose(),
    };
  } catch (error) {
    await runtime.dispose();
    throw error;
  }
}
