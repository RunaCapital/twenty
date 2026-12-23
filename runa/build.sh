#!/usr/bin/env bash
# Builds the Runa image. Usage: runa/build.sh <image:tag> [docker buildx args]
# Needs: yarn workspaces focus ..., and twenty-shared / twenty-emails / twenty-client-sdk built.
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="$(cat runa/VERSION)"            # e.g. v2.69.0
IMAGE="$1"; shift
BASE="$(git rev-parse "refs/tags/twenty/$VERSION^{commit}")"
SERVER=packages/twenty-server

# Only server sources may be patched: anything else would need a full build,
# and a DB migration would make rolling back to the official image unsafe.
OUTSIDE="$(git diff --name-only "$BASE" HEAD -- . ':!runa' ':!.github' ":!$SERVER/src")"
[ -z "$OUTSIDE" ] || { echo "Patched files outside $SERVER/src: $OUTSIDE" >&2; exit 1; }
FILES="$(git diff --name-only --relative="$SERVER/src/" "$BASE" HEAD -- "$SERVER/src" | grep -vE '__tests__|\.spec\.ts$')"
if grep -qE '(^|/)(migrations|upgrade-version-command)/|\.entity\.ts$' <<<"$FILES"; then
  echo "The patch touches the DB schema" >&2; exit 1
fi
[ -z "$(git diff --name-only --diff-filter=D "$BASE" HEAD -- "$SERVER/src")" ] || { echo "The patch deletes files" >&2; exit 1; }

(cd $SERVER && rm -rf dist && ../../node_modules/.bin/nest build --path ./tsconfig.build.json)

# The rest of our build must equal the official one, or the overlay is unsafe.
OFFICIAL="$(mktemp -d)"; CID="$(docker create "twentycrm/twenty:$VERSION")"
trap 'docker rm "$CID" >/dev/null; rm -rf "$OFFICIAL"' EXIT
docker cp -q "$CID:/app/$SERVER/dist" "$OFFICIAL/"
{ diff -rq "$OFFICIAL/dist" "$SERVER/dist" || true; } | grep -E '^Files .*\.js differ$|^Only in' \
  | sed -E "s#^Files .* and $SERVER/dist/(.*) differ\$#\1#; s#^Only in $SERVER/dist/?(.*): (.*)#\1/\2#" \
  | grep -vE '^Only in .*/(dist: front|assets: twenty-client-sdk)$|\.(map|d\.ts)$|^/packages$|/__tests__$|\.spec\.js$' \
  | sort > "$OFFICIAL/changed"
sed 's/\.ts$/.js/' <<<"$FILES" | sort > "$OFFICIAL/expected"
UNEXPECTED="$(comm -23 "$OFFICIAL/changed" "$OFFICIAL/expected")"
[ -z "$UNEXPECTED" ] || { echo "Build differs from the official image outside the patch: $UNEXPECTED" >&2; exit 1; }

rm -rf runa/.overlay
while read -r f; do
  js="${f%.ts}.js"; mkdir -p "runa/.overlay/$(dirname "$js")"
  cp "$SERVER/dist/$js" "$SERVER/dist/$js.map" "runa/.overlay/$(dirname "$js")/"
done <<<"$FILES"
echo "Overlay: $(find runa/.overlay -name '*.js' | wc -l | tr -d ' ') files on twentycrm/twenty:$VERSION"

docker buildx build -f runa/Dockerfile --build-arg "TWENTY_VERSION=$VERSION" \
  --build-arg "RUNA_REVISION=$(git rev-parse HEAD)" -t "$IMAGE" "$@" .
