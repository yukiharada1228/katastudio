#!/bin/sh
# Records the outbound network attempts of the starter's Storybook commands under net-guard-local.mjs, with CI
# unset (the Storybook update check is skipped when CI is set). Run from the repository root after
# `npm ci --ignore-scripts` in packages/starter (and `npx playwright install chromium` for test:storybook).
# Usage: sh spikes/e38-03/measure.sh <out-dir>
set -u
OUT=$(cd "${1:?out dir}" && pwd)
GUARD=$(cd "$(dirname "$0")" && pwd)/net-guard-local.mjs
cd packages/starter || exit 1
run() {
  name=$1; shift
  rm -f "$OUT/$name.log"
  env -u CI NET_GUARD_LOG="$OUT/$name.log" NODE_OPTIONS="--import=$GUARD" "$@" > "$OUT/$name.out" 2>&1
  echo "$name exit=$?"
  touch "$OUT/$name.log"
  echo "  non-local attempts:"; grep '"allowed":false' "$OUT/$name.log" | sort | uniq -c
}
# 1. the script before the fix (no --no-version-updates)
run dev-before ./node_modules/.bin/storybook dev --port 6006 --host 127.0.0.1 --no-open --smoke-test
# 2. the npm script after the fix (--smoke-test exits once the server has started)
run dev-after npm run storybook -- --smoke-test
# 3. build and the story tests
run build npm run build-storybook -- --output-dir "$OUT/storybook-static"
run test-storybook npm run test:storybook
rm -f debug-storybook.log
