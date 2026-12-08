#!/usr/bin/env bash
# Checks the runtime guarantees of the web image (spec: container-images).
# Usage: apps/web/scripts/check-image.sh <image>
set -uo pipefail

image="${1:?usage: check-image.sh <image>}"
nginx_image="${NGINX_IMAGE:-nginx:1.29-alpine}"
suffix="$$"
network="check-web-$suffix"
web="check-web-$suffix"
upstream="check-web-api-$suffix"
failures=0
tmp="$(mktemp -d)"

fail() {
  echo "FAIL: $1"
  failures=$((failures + 1))
}
pass() { echo "ok:   $1"; }

cleanup() {
  docker rm -f "$web" "$upstream" >/dev/null 2>&1
  docker network rm "$network" >/dev/null 2>&1
  rm -rf "$tmp"
}
trap cleanup EXIT

if ! docker image inspect "$image" >/dev/null 2>&1; then
  echo "FAIL: image '$image' does not exist"
  exit 1
fi

uid="$(docker run --rm --entrypoint id "$image" -u 2>/dev/null)"
if [ -n "$uid" ] && [ "$uid" != "0" ]; then pass "runs as non-root (uid $uid)"; else fail "process runs as root"; fi

if docker run --rm --entrypoint sh "$image" -c 'command -v node >/dev/null 2>&1 || test -e /app/node_modules'; then
  fail "node or node_modules found in the image"
else
  pass "no node or node_modules in the image"
fi

env_vars="$(docker image inspect "$image" --format '{{range .Config.Env}}{{println .}}{{end}}')"
history="$(docker history --no-trunc "$image" 2>/dev/null)"
if echo "$env_vars$history" | grep -Eq 'DATABASE_URL|SESSION_SECRET|SEED_USER[0-9]+_PASSWORD|POSTGRES_PASSWORD'; then
  fail "secret names found in the image ENV or history"
else
  pass "no secrets in the image"
fi

cat >"$tmp/upstream.conf" <<'CONF'
server {
  listen 3000;
  location = /api/health { default_type application/json; return 200 '{"status":"ok"}'; }
  location / { default_type application/json; return 404 '{"code":"NOT_FOUND"}'; }
}
CONF
docker network create "$network" >/dev/null || exit 1
docker run -d --name "$upstream" --network "$network" --network-alias api \
  -v "$tmp/upstream.conf:/etc/nginx/conf.d/default.conf:ro" "$nginx_image" >/dev/null || exit 1
docker run -d --name "$web" --network "$network" "$image" >/dev/null || exit 1

get() { docker run --rm --network "$network" curlimages/curl:8.11.1 -s -i "http://$web:8080$1"; }
for _ in $(seq 1 20); do get / 2>/dev/null | grep -q " 200" && break; sleep 0.5; done

get / | head -1 | grep -q " 200" && pass "GET / serves the SPA" || fail "GET / does not return 200"
tasks="$(get /tasks)"
echo "$tasks" | head -1 | grep -q " 200" && echo "$tasks" | grep -qi "<div id=\"root\">" \
  && pass "GET /tasks falls back to index.html" || fail "GET /tasks does not fall back to index.html"
get /api/health | grep -q '{"status":"ok"}' && pass "/api is proxied to api" || fail "/api is not proxied"

if [ "$failures" -gt 0 ]; then
  echo "$failures check(s) failed"
  exit 1
fi
echo "all checks passed"
