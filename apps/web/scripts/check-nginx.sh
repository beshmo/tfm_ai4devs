#!/usr/bin/env bash
# Checks apps/web/nginx.conf against the same-origin-serving spec, using a throwaway
# nginx container plus a fake upstream named `api` (no API image or database needed).
# Usage: apps/web/scripts/check-nginx.sh
set -uo pipefail

root="$(cd "$(dirname "$0")/../../.." && pwd)"
conf="$root/apps/web/nginx.conf"
nginx_image="${NGINX_IMAGE:-nginx:1.29-alpine}"
suffix="$$"
network="check-nginx-$suffix"
web="check-nginx-web-$suffix"
upstream="check-nginx-api-$suffix"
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

if [ ! -f "$conf" ]; then
  echo "FAIL: $conf does not exist"
  exit 1
fi

mkdir -p "$tmp/html" && echo '<!doctype html><title>spa</title>' >"$tmp/html/index.html"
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
docker run -d --name "$web" --network "$network" \
  -v "$conf:/etc/nginx/conf.d/default.conf:ro" \
  -v "$tmp/html:/usr/share/nginx/html:ro" "$nginx_image" >/dev/null || exit 1

# Run curl from inside the network; the web container is addressed by name on 8080.
get() { docker run --rm --network "$network" curlimages/curl:8.11.1 -s -i "http://$web:8080$1"; }

for _ in $(seq 1 20); do
  get / 2>/dev/null | grep -q "200" && break
  sleep 0.5
done

docker exec "$web" nginx -t >/dev/null 2>&1 && pass "nginx -t accepts the configuration" || fail "nginx -t rejects the configuration"

root_res="$(get /)"
echo "$root_res" | head -1 | grep -q " 200" && echo "$root_res" | grep -q "<title>spa</title>" \
  && pass "GET / serves index.html" || fail "GET / does not serve index.html"

deep_res="$(get /tasks)"
echo "$deep_res" | head -1 | grep -q " 200" && echo "$deep_res" | grep -q "<title>spa</title>" \
  && pass "GET /tasks falls back to index.html" || fail "GET /tasks does not fall back to index.html"

health_res="$(get /api/health)"
echo "$health_res" | head -1 | grep -q " 200" && echo "$health_res" | grep -q '{"status":"ok"}' \
  && pass "GET /api/health reaches the API" || fail "GET /api/health does not reach the API"

unknown_res="$(get /api/nope)"
echo "$unknown_res" | head -1 | grep -q " 404" && ! echo "$unknown_res" | grep -q "<title>spa</title>" \
  && pass "unknown /api route is not masked by index.html" || fail "unknown /api route returns index.html or not 404"

if echo "$health_res$root_res" | grep -qi "access-control-allow"; then
  fail "CORS headers present"
else
  pass "no CORS headers"
fi

echo "$root_res" | grep -qi "x-content-type-options: nosniff" \
  && pass "X-Content-Type-Options set" || fail "X-Content-Type-Options missing"

if [ "$failures" -gt 0 ]; then
  echo "$failures check(s) failed"
  exit 1
fi
echo "all checks passed"
