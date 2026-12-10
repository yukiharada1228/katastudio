#!/usr/bin/env bash
# E09-03 evidence run. Usage (from the KataStudio repository root):
#   bash spikes/e09-03/run.sh <videoq-checkout-at-65e242ef> <scratch-dir>
# 1. AT02: classify `sql` tag uses in the VideoQ checkout (read-only) -> results/sql-classification.json
# 2. Provenance: re-derive PROVENANCE.json from the checkout and the E09-01 inventory
# 3. AT01: copy the spike WITHOUT node_modules and WITHOUT VideoQ into <scratch-dir>/clean, then
#    npm ci --ignore-scripts, typecheck, test (AT03 probes write results/atomicity.json)
# 4. ADR-016 path: drizzle-kit check, wrangler d1 migrations apply/list --local on the clean copy
# Wrangler outbound traffic off (ADR-016 condition 6). No Cloudflare login is used.
set -euo pipefail
VIDEOQ="$1"; SCRATCH="$2"
REPO="$(pwd)"; SPIKE="$REPO/spikes/e09-03"
export WRANGLER_SEND_METRICS=false WRANGLER_HIDE_BANNER=true CLOUDFLARE_CF_FETCH_ENABLED=false CI=1
mask() { sed -e "s#$REPO#<repo>#g" -e "s#$SCRATCH#<scratch>#g" -e "s#$VIDEOQ#<videoq>#g" -e "s#$HOME#~#g"; }
step() { echo; echo "### $*"; }

{
step "environment"
echo "node $(node --version), npm $(npm --version), $(uname -sm)"
echo "videoq HEAD $(git -C "$VIDEOQ" rev-parse HEAD)"
echo "katastudio HEAD $(git -C "$REPO" rev-parse HEAD)"

step "AT02 sql classification"
python3 -I "$SPIKE/tools/classify_sql.py" "$VIDEOQ"

step "provenance"
python3 -I "$SPIKE/tools/provenance.py" "$VIDEOQ" "$REPO"

step "AT01 clean copy without node_modules and without VideoQ"
rm -rf "$SCRATCH/clean"; mkdir -p "$SCRATCH/clean"
(cd "$SPIKE" && tar --exclude node_modules --exclude .bundle --exclude .wrangler --exclude results/atomicity.json --exclude results/transcript.log -cf - .) | tar -xf - -C "$SCRATCH/clean"
cd "$SCRATCH/clean"
echo "files copied: $(find . -type f | wc -l | tr -d ' ')"
npm ci --ignore-scripts --no-audit --no-fund 2>&1 | tail -1
npm run typecheck 2>&1 | tail -2
KATASTUDIO_ROOT="$REPO" E09_03_RESULTS=1 npx vitest run --reporter=verbose 2>&1 | grep -E "✓|×|FAIL|Test Files|Tests "
mkdir -p "$SPIKE/results"; cp results/atomicity.json "$SPIKE/results/atomicity.json"

step "ADR-016 path: drizzle-kit check + wrangler d1 migrations apply --local"
npx drizzle-kit check --config drizzle.config.ts 2>&1 | tail -2
npx wrangler d1 migrations apply spike --local 2>&1 | tail -4
npx wrangler d1 migrations apply spike --local 2>&1 | tail -1
npx wrangler d1 migrations list spike --local 2>&1 | tail -1
npx wrangler d1 execute spike --local --json --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name" 2>/dev/null | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s)[0].results.map(r=>r.name).join(",")))'
} 2>&1 | mask | tee "$SPIKE/results/transcript.log"
