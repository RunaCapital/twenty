#!/usr/bin/env bash
# Boots the image on an empty database and checks the patch end to end.
# Usage: runa/smoke.sh <image> [upgrade-from-image]
# With a second image the database is created by that one first, so the
# migrations of the new version run on an older database, as on prod.
set -euo pipefail
cd "$(dirname "$0")"
export IMAGE="$1"; FROM="${2:-}"
DC="docker compose -p twenty-runa-smoke-$$ -f compose.smoke.yml"
trap '$DC logs --no-color > "${SMOKE_LOG:-/tmp/twenty-smoke.log}" 2>&1 || true; $DC down -v --timeout 5 >/dev/null 2>&1' EXIT

seed() { $DC exec -T server yarn command:prod workspace:seed:dev --light 2>&1 | tail -3; }
if [ -n "$FROM" ]; then
  echo "== create the database with $FROM"
  IMAGE="$FROM" $DC up -d --wait server; seed
fi
echo "== start $IMAGE"
$DC up -d --wait server
[ -n "$FROM" ] || seed
# The entrypoint only warns when an upgrade fails, so read its log.
if $DC logs --no-color server | grep -E 'Upgrade completed with errors|Warning: Failed'; then
  echo "FAIL: migrations reported errors"; exit 1
fi
$DC up -d worker; sleep 15
[ "$($DC ps worker --format '{{.State}}')" = running ] || { echo "FAIL: worker is not running"; exit 1; }
echo "OK server is healthy, worker is running"
$DC exec -T server curl -fsS localhost:3000/ | grep -q '<div id="root"' && echo "OK frontend is served"
$DC exec -T worker true
$DC exec -T server node smoke.js
