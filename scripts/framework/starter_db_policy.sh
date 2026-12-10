#!/bin/sh
# E09-05: run the E29-07 prototype ADR-019 checker (spikes/e29-07, type-aware) on the persistence sources of
# packages/starter and its booking fixture app. Local only; reads the repository, writes a temporary copy.
#
# usage: sh scripts/framework/starter_db_policy.sh [--negative]
# needs: (cd packages/starter && npm ci --ignore-scripts) and (cd spikes/e29-07 && npm ci --ignore-scripts)
# prints the checker's JSON and "exit=<code>" (0: no finding). --negative appends known violations to the copy
# (db.transaction, db.run + sql.raw, D1 binding prepare/run, db.$client, and E09-02's createD1Connection(env.DB) in
# the composition root) to show that the run sees the files; it must exit 1 with one finding per violation.
set -eu
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT=$(mktemp -d)
trap 'rm -rf "$OUT"' EXIT
F=test/fixtures/booking
mkdir -p "$OUT/test/fixtures"
cp -R "$ROOT/packages/starter/apps" "$ROOT/packages/starter/packages" "$OUT/"
cp -R "$ROOT/packages/starter/$F" "$OUT/test/fixtures/"
# the module's test code is not an app source
rm -rf "$OUT/$F/packages/modules/booking/test"
ln -s "$ROOT/packages/starter/node_modules" "$OUT/node_modules"
cat > "$OUT/tsconfig.json" <<'JSON'
{
  "compilerOptions": {
    "target": "ES2024", "module": "ESNext", "moduleResolution": "Bundler", "lib": ["ES2024"],
    "types": ["@cloudflare/workers-types"], "strict": true, "skipLibCheck": true, "noEmit": true
  },
  "include": ["apps/api/src/**/*.ts", "packages/**/*.ts", "test/fixtures/booking/**/*.ts"]
}
JSON
# ADR-019 D-3: sql fragments in persistence adapters and schema files only; D-2 (a)/(e): the composition root.
# packages/platform/db/d1-connection.ts (E09-02, VideoQ connection.ts) imports drizzle-orm/d1, so it is listed
# with the composition root.
cat > "$OUT/db-policy.config.json" <<JSON
{
  "persistence": ["$F/packages/modules/booking/adapters/drizzle-booking-repository.ts", "$F/packages/modules/booking/adapters/in-memory-booking-repository.ts"],
  "schema": ["packages/platform/db/mutation-receipts.ts", "$F/packages/modules/booking/adapters/schema.ts", "$F/packages/platform/db/mutation-receipts.ts", "$F/apps/api/src/db-schema.ts"],
  "compositionRoot": ["apps/api/src/composition.ts", "packages/platform/db/d1-connection.ts", "$F/apps/api/src/composition.ts", "$F/packages/platform/db/d1-connection.ts"]
}
JSON
if [ "${1:-}" = "--negative" ]; then
  cat >> "$OUT/$F/packages/modules/booking/adapters/drizzle-booking-repository.ts" <<'TS'
export async function negatives(db: Db, d1: D1Database, input: string) {
  await db.transaction(async () => {});
  await db.run(sql.raw(input));
  await d1.prepare("DELETE FROM bookings").run();
  return db.$client;
}
TS
  printf '%s\n' 'import { createD1Connection } from "../../../packages/platform/db/d1-connection";' \
    'export const negative = (env: Bindings) => createD1Connection(env.DB);' >> "$OUT/apps/api/src/composition.ts"
fi
cd "$ROOT/spikes/e29-07"
set +e
node src/cli.ts "$OUT" --today 2026-12-10 > "$OUT/result.json"
code=$?
sed "s#$OUT/##g" "$OUT/result.json"
echo "exit=$code"
exit "$code"
