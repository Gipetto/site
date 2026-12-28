#!/usr/bin/env bash
# Tweets-archive acceptance suite (AC1-AC7). Exits non-zero while any test fails.
# Owns its Docker php oracle container; safe to run twice in a row.
set -u
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../.." && pwd)"
NODE=/Users/shawn/.nix-profile/bin/node
IMAGE=php:8.4-cli
CONTAINER=tweets-acceptance-php
PORT="${TWEETS_TEST_PORT:-8080}"
SITE="$REPO/_site/tweets"

cleanup() { docker rm -f "$CONTAINER" >/dev/null 2>&1 || true; }
cleanup

fail() { echo "SUITE FAIL: $1"; cleanup; exit 1; }

echo "== ensuring $IMAGE"
docker image inspect "$IMAGE" >/dev/null 2>&1 || docker pull "$IMAGE" || fail "docker pull $IMAGE failed (see output above); no substitute method allowed"

echo "== static tests (AC1-AC2: build + deploy artifacts)"
"$NODE" "$HERE/static.test.mjs"
STATIC=$?

[ -d "$SITE" ] || echo "-- _site/tweets missing; HTTP tests run against src/tweets (entities checks need the live API)"

echo "== starting php oracle on :$PORT"
docker run -d --name "$CONTAINER" -p "$PORT:8080" -v "${TWEETS_HTTP_ROOT:-$SITE}:/app:ro" -w /app \
  "$IMAGE" php -S 0.0.0.0:8080 >/dev/null || fail "docker run failed"

ready=0
for _ in $(seq 1 30); do
  if curl -fsS -o /dev/null "http://127.0.0.1:$PORT/api.php?page=1" 2>/dev/null \
     || curl -fsS -o /dev/null "http://127.0.0.1:$PORT/" 2>/dev/null; then
    ready=1; break
  fi
  sleep 1
done
[ "$ready" = 1 ] || { docker logs "$CONTAINER" 2>&1 | tail -5; fail "php oracle never answered on :$PORT"; }

echo "== HTTP tests (AC3-AC7)"
"$NODE" "$HERE/api.test.mjs"
API=$?

cleanup

if [ "$STATIC" -ne 0 ] || [ "$API" -ne 0 ]; then
  echo "SUITE FAIL (static=$STATIC api=$API)"
  exit 1
fi
echo "SUITE PASS"
