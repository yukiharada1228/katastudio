#!/bin/sh
# E39-06: the whole measurement from a clean install. Writes results/summary.txt (exit codes and durations)
# plus the JSON files written by the individual scripts. Run from this folder: sh run-all.sh
set -u
cd "$(dirname "$0")"
SUMMARY=results/summary.txt
mkdir -p results work
: > "$SUMMARY"
step() {
  name=$1; shift
  start=$(date +%s)
  "$@" > "work/$name.log" 2>&1
  code=$?
  end=$(date +%s)
  printf '%-22s exit=%s  %ss  %s\n' "$name" "$code" "$((end - start))" "$*" >> "$SUMMARY"
}
{
  echo "date: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
  echo "node: $(node -v)  npm: $(npm -v)  os: $(uname -sm) $(sw_vers -productVersion 2>/dev/null || true)"
} >> "$SUMMARY"
rm -rf node_modules dist dist-* storybook-static work/cli work/cli-home work/peer
step clean-install       npm ci --ignore-scripts --no-audit --no-fund
step versions            npm ls --depth=0
step typecheck-ts7       npx tsc -p tsconfig.json
step typecheck-ts6       node node_modules/typescript/bin/tsc6 -p tsconfig.json
step typecheck-ts7-lib   npx tsc -p tsconfig.json --skipLibCheck false
step typecheck-ts6-lib   node node_modules/typescript/bin/tsc6 -p tsconfig.json --skipLibCheck false
step typecheck-split     node typecheck.mjs
step build-default       npx vite build
step builds              node run.mjs builds
step storybook-build     npx storybook build -o storybook-static --quiet --disable-telemetry
step layer-check-test    node --test lib.test.mjs
step layer-check-good    node check-layer-order.mjs dist-contract-postcss dist-contract-twvite storybook-static
step layer-check-bad     node check-layer-order.mjs dist-wrong-postcss dist-bundle-postcss dist-wrong-twvite
step postcss-probe       node postcss-probe.mjs
step browser             node run.mjs browser
step dev-hmr             node run.mjs dev
step storybook-browser   node run.mjs storybook
step esbuild-conditions  node run.mjs esbuild
step cli                 node cli.mjs
step cli-home            node cli-home.mjs
step core-postinstall    node --import ./net-guard.mjs node_modules/@astryxdesign/core/scripts/postinstall.mjs
step peer                node peer.mjs
cat "$SUMMARY"
