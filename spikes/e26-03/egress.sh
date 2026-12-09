#!/usr/bin/env bash
# E26-03 follow-up: which outbound requests does wrangler 4.167.0 make during a local D1 apply,
# and which settings stop them?
# Every run goes through proxy-log.mjs (HTTPS_PROXY/HTTP_PROXY), which records the destination and refuses it:
# nothing leaves the machine. Each scenario uses a fresh HOME / XDG_CONFIG_HOME / TMPDIR so wrangler's
# metrics.json and update-check cache start empty.
# Usage: bash spikes/e26-03/egress.sh   (requires `npm ci` in spikes/e26-03/v1rc first)
set -u
HERE=$(cd "$(dirname "$0")" && pwd)
WR=$HERE/v1rc/node_modules/.bin/wrangler
OUT=$HERE/results/egress
PORT=18765
rm -rf "$OUT"
mkdir -p "$OUT"
WORK=$(mktemp -d)
node "$HERE/proxy-log.mjs" "$PORT" "$OUT/proxy.raw" >/dev/null &
PROXY=$!
trap 'kill $PROXY 2>/dev/null; rm -rf "$WORK" "$OUT/proxy.raw"' EXIT
sleep 1

# scenario <name> <extra env, space separated> <send_metrics in wrangler.jsonc: none|false>
scenario() {
  local name=$1 envs=$2 cfg=$3
  local d="$WORK/$name"
  mkdir -p "$d/proj/migrations" "$d/home" "$d/xdg" "$d/tmp"
  local extra=""
  if [ "$cfg" = false ]; then extra='"send_metrics": false,'; fi
  cat > "$d/proj/wrangler.jsonc" <<J
{ "name": "egress", "compatibility_date": "2026-11-01", $extra
  "d1_databases": [ { "binding": "DB", "database_name": "spike",
    "database_id": "00000000-0000-0000-0000-000000000000",
    "migrations_dir": "migrations", "migrations_pattern": "migrations/*/migration.sql" } ] }
J
  printf '\n==================== %s ====================\n' "$name"
  printf '# env: %s ; wrangler.jsonc send_metrics: %s\n' "${envs:-(none)}" "$cfg"
  : > "$OUT/proxy.raw"
  printf '$ wrangler d1 migrations apply spike --local\n'
  # shellcheck disable=SC2086
  (cd "$d/proj" && env -i PATH="$PATH" HOME="$d/home" XDG_CONFIG_HOME="$d/xdg" TMPDIR="$d/tmp" \
    HTTPS_PROXY="http://127.0.0.1:$PORT" HTTP_PROXY="http://127.0.0.1:$PORT" NO_COLOR=1 $envs \
    "$WR" d1 migrations apply spike --local 2>&1)
  printf '[exit %s]\n' "$?"
  sleep 1
  echo "# outbound requests seen by proxy-log:"
  if [ -s "$OUT/proxy.raw" ]; then sort "$OUT/proxy.raw" | uniq -c | sed 's/^/  /'; else echo "  (none)"; fi
  echo "# files written under HOME / XDG_CONFIG_HOME / TMPDIR (excluding miniflare and log files):"
  (cd "$d" && find home xdg tmp -type f | grep -v -e miniflare -e '/logs/' | sort | sed 's/^/  /')
  local m
  m=$(cd "$d" && find home xdg -name metrics.json | head -1)
  if [ -n "$m" ]; then
    echo "# $m (deviceId redacted):"
    sed -E 's/"deviceId": "[^"]+"/"deviceId": "<uuid>"/' "$d/$m" | sed 's/^/  /'
    echo
  fi
}

{
  printf '$ wrangler --version\n'
  "$WR" --version
  scenario S0-default "" none
  scenario S1-send-metrics-false "WRANGLER_SEND_METRICS=false" none
  scenario S2-send-metrics-false+hide-banner "WRANGLER_SEND_METRICS=false WRANGLER_HIDE_BANNER=true" none
  scenario S3-config-send_metrics-false+hide-banner "WRANGLER_HIDE_BANNER=true" false
  scenario S4-config-send_metrics-false-only "" false
  scenario S5-DO_NOT_TRACK+hide-banner "DO_NOT_TRACK=1 WRANGLER_HIDE_BANNER=true" none
  scenario S6-all-off-env "WRANGLER_SEND_METRICS=false WRANGLER_HIDE_BANNER=true CLOUDFLARE_CF_FETCH_ENABLED=false" none
  scenario S7-all-off-config+env "WRANGLER_HIDE_BANNER=true CLOUDFLARE_CF_FETCH_ENABLED=false" false
} 2>&1 | sed -e "s#$WORK#<work>#g" -e "s#$HOME#~#g" | tee "$OUT/transcript.log"
