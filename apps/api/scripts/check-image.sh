#!/usr/bin/env bash
# Checks the runtime guarantees of the api image (spec: container-images).
# Usage: apps/api/scripts/check-image.sh <image>
set -uo pipefail

image="${1:?usage: check-image.sh <image>}"
failures=0

fail() {
  echo "FAIL: $1"
  failures=$((failures + 1))
}
pass() { echo "ok:   $1"; }

if ! docker image inspect "$image" >/dev/null 2>&1; then
  echo "FAIL: image '$image' does not exist"
  exit 1
fi

uid="$(docker run --rm --entrypoint id "$image" -u 2>/dev/null)"
if [ -n "$uid" ] && [ "$uid" != "0" ]; then
  pass "runs as non-root (uid $uid)"
else
  fail "process runs as root"
fi

if docker run --rm --entrypoint sh "$image" -c 'test ! -e /app/src && test ! -e /app/tsconfig.json'; then
  pass "no TypeScript sources in the image"
else
  fail "TypeScript sources found in the image"
fi

if docker run --rm --entrypoint sh "$image" -c 'test ! -e /app/node_modules/typescript && test ! -e /app/node_modules/@nestjs/cli && test ! -e /app/node_modules/jest'; then
  pass "no development tooling in the image"
else
  fail "development tooling (typescript, @nestjs/cli or jest) found in the image"
fi

if docker run --rm --entrypoint node "$image" -e 'require("@diario/shared/contracts")' >/dev/null 2>&1; then
  pass "the shared contracts load inside the image"
else
  fail "require(\"@diario/shared/contracts\") fails inside the image"
fi

if docker run --rm --entrypoint node "$image" -e 'require("@diario/shared/kernel")' >/dev/null 2>&1; then
  pass "the shared kernel loads inside the image"
else
  fail "require(\"@diario/shared/kernel\") fails inside the image"
fi

if docker run --rm --entrypoint sh "$image" -c 'test ! -e /app/node_modules/@diario/shared/src'; then
  pass "no shared TypeScript sources in the image"
else
  fail "TypeScript sources of @diario/shared found in the image"
fi

env_vars="$(docker image inspect "$image" --format '{{range .Config.Env}}{{println .}}{{end}}')"
if echo "$env_vars" | grep -Eq '^(DATABASE_URL|SESSION_SECRET|SEED_USER[0-9]+_PASSWORD|POSTGRES_PASSWORD)='; then
  fail "secrets present in the image ENV"
else
  pass "no secrets in the image ENV"
fi

history="$(docker history --no-trunc "$image" 2>/dev/null)"
if echo "$history" | grep -Eq 'DATABASE_URL|SESSION_SECRET|SEED_USER[0-9]+_PASSWORD'; then
  fail "secret names found in the image history"
else
  pass "no secrets in the image history"
fi

if [ "$failures" -gt 0 ]; then
  echo "$failures check(s) failed"
  exit 1
fi
echo "all checks passed"
