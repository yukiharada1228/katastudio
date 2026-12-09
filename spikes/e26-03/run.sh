#!/usr/bin/env bash
# E26-03 spike runner. Usage: bash spikes/e26-03/run.sh <v045|v1rc>
# Local only: wrangler d1 ... --local (Miniflare). No Cloudflare login, no remote D1.
# Starts from a clean state (deletes <variant>/migrations and <variant>/.wrangler) and writes a transcript to
# results/<variant>/transcript.log. Requires `npm ci` inside <variant>/ first, and /usr/bin/expect for the 0.31 rename prompt.
set -u
V=${1:?usage: run.sh <v045|v1rc>}
HERE=$(cd "$(dirname "$0")" && pwd)
W=$HERE/$V
OUT=$HERE/results/$V
export WRANGLER_SEND_METRICS=false CI=1 NO_COLOR=1 FORCE_COLOR=0
KIT=$W/node_modules/.bin/drizzle-kit
WR=$W/node_modules/.bin/wrangler
rm -rf "$W/migrations" "$W/.wrangler" "$W/src" "$OUT"
mkdir -p "$W/src" "$OUT"
cd "$W" || exit 1

section() { printf '\n==================== %s ====================\n' "$*"; }
run() { printf '$ %s\n' "$*"; "$@"; local rc=$?; printf '[exit %s]\n' "$rc"; return 0; }
q() { run "$WR" d1 execute spike --local --json --command "$1"; }
schema() { cp "$HERE/schema/$1.ts" "$W/src/schema.ts"; printf '# schema := schema/%s.ts\n' "$1"; }
tree() { printf '$ find migrations -type f | sort\n'; find migrations -type f | sort; }

main() {
section "versions"
run node --version
run "$KIT" --version
run "$WR" --version

section "1. step1: generate -> apply -> list"
schema step1
run "$KIT" generate --name init
tree
run "$WR" d1 migrations apply spike --local
run "$WR" d1 migrations list spike --local

section "2. idempotency: apply again"
run "$WR" d1 migrations apply spike --local

section "3. d1_migrations columns and rows"
q "PRAGMA table_info(d1_migrations)"
q "SELECT sql FROM sqlite_master WHERE name = 'd1_migrations'"
q "SELECT * FROM d1_migrations"

section "4. step2 (add column) + step3 (rename column), applied together in one apply"
schema step2
run "$KIT" generate --name add_created_at
schema step3
if [ "$V" = v045 ]; then
  printf '# drizzle-kit 0.31: first run without a TTY (as an agent/CI would run it)\n'
  run "$KIT" generate --name rename_name < /dev/null
  printf '# drizzle-kit 0.31 rename prompt is interactive; answered "rename" via expect\n'
  run /usr/bin/expect "$HERE/rename-045.exp" "$KIT"
else
  printf '# drizzle-kit 1.0 rc: first non-interactive run (no hints) to observe the missing-hints response\n'
  run "$KIT" generate --name rename_name --output json
  run "$KIT" generate --name rename_name --output json --hints '[{"type":"rename","kind":"column","from":["public","users","name"],"to":["public","users","display_name"]}]'
fi
tree
run "$WR" d1 migrations list spike --local
run "$WR" d1 migrations apply spike --local
q "SELECT id, name FROM d1_migrations ORDER BY id"
q "PRAGMA table_info(users)"

section "5. seed rows, then step4 (NOT NULL on users.display_name = table rebuild of a CASCADE parent)"
q "INSERT INTO users (email, display_name) VALUES ('a@example.test', 'A'), ('b@example.test', NULL)"
q "INSERT INTO posts (user_id, title) VALUES (1, 'p1'), (1, 'p2'), (2, 'p3')"
schema step4
if [ "$V" = v045 ]; then
  run "$KIT" generate --name not_null_display_name
else
  run "$KIT" generate --name not_null_display_name --output json
  run "$KIT" generate --name not_null_display_name --output json --hints '[{"type":"confirm_data_loss","kind":"add_not_null","entity":["public","users","display_name"]}]'
fi
tree
printf '$ cat <step4 migration>\n'
if [ "$V" = v045 ]; then cat migrations/0003_*.sql; else cat migrations/*_not_null_display_name/migration.sql; fi
printf '\n'
printf '# 5a. apply with a NULL display_name present (the copy INSERT may hit NOT NULL)\n'
run "$WR" d1 migrations apply spike --local
q "SELECT id, name FROM d1_migrations ORDER BY id"
q "SELECT 'users' AS t, count(*) AS n FROM users UNION ALL SELECT 'posts', count(*) FROM posts"
q "SELECT sql FROM sqlite_master WHERE name = 'users'"
printf '# 5b. backfill NULLs (expand/contract style data fix), then apply again\n'
q "UPDATE users SET display_name = '' WHERE display_name IS NULL"
run "$WR" d1 migrations apply spike --local
q "SELECT id, name FROM d1_migrations ORDER BY id"
q "SELECT 'users' AS t, count(*) AS n FROM users UNION ALL SELECT 'posts', count(*) FROM posts"
q "SELECT * FROM users"
q "PRAGMA foreign_key_check"
q "SELECT sql FROM sqlite_master WHERE name IN ('users','posts')"

printf '# keep a copy of the generated migration folder (format evidence) before sections 6-7 modify it\n'
cp -R migrations "$OUT/migrations-step1-4"

section "6. failure in the middle: custom migration (valid stmt, then invalid stmt) followed by another migration"
run "$KIT" generate --custom --name fail_mid
run "$KIT" generate --custom --name after_fail
if [ "$V" = v045 ]; then
  F1=$(ls migrations/0004_*.sql); F2=$(ls migrations/0005_*.sql)
else
  F1=$(ls migrations/*_fail_mid/migration.sql); F2=$(ls migrations/*_after_fail/migration.sql)
fi
printf 'CREATE TABLE `fail_probe` (`id` integer);\n--> statement-breakpoint\nINSERT INTO `no_such_table` VALUES (1);\n' > "$F1"
printf 'CREATE TABLE `after_probe` (`id` integer);\n' > "$F2"
printf '# generation order: fail_mid, then after_fail. Folder/file names as generated:\n'
tree
printf '$ cat %s\n' "$F1"; cat "$F1"
printf '$ cat %s\n' "$F2"; cat "$F2"
run "$WR" d1 migrations apply spike --local
run "$WR" d1 migrations list spike --local
q "SELECT id, name FROM d1_migrations ORDER BY id"
q "SELECT name FROM sqlite_master WHERE name IN ('fail_probe','after_probe')"
printf '# fix the failed migration and re-apply\n'
printf 'CREATE TABLE `fail_probe` (`id` integer);\n' > "$F1"
run "$WR" d1 migrations apply spike --local
q "SELECT id, name FROM d1_migrations ORDER BY id"

section "7. edit an applied migration file (no hash in d1_migrations)"
if [ "$V" = v045 ]; then F0=$(ls migrations/0000_*.sql); else F0=$(ls migrations/*_init/migration.sql); fi
printf '\n--> statement-breakpoint\nCREATE TABLE `tamper_probe` (`id` integer);\n' >> "$F0"
run "$WR" d1 migrations apply spike --local
q "SELECT name FROM sqlite_master WHERE name = 'tamper_probe'"
printf '# drizzle-kit check after the edit\n'
run "$KIT" check

section "8. Drizzle D1 driver: db.transaction() / db.batch() (AT03)"
run node "$HERE/driver.mjs"

section "done"
}

main 2>&1 | tee "$OUT/transcript.log"
# Redact local paths (home directory, checkout location) and strip ANSI colour codes from the saved transcript.
LC_ALL=C sed -i '' -e "s#$HERE#<spike>#g" -e "s#$HOME#~#g" -e $'s/\x1b\\[[0-9;?]*[A-Za-z]//g' "$OUT/transcript.log"
