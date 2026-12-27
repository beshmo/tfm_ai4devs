#!/usr/bin/env bash
# Runs a command against a throwaway PostgreSQL container, with DATABASE_URL in its
# environment, and exits with the command's status (spec: ci-validation). The
# development database and `.env` are not used.
# Usage: apps/api/scripts/with-throwaway-postgres.sh <command> [args...]
set -uo pipefail

[ "$#" -gt 0 ] || {
  echo "usage: with-throwaway-postgres.sh <command> [args...]" >&2
  exit 2
}

fail() {
  echo "FAIL: $1" >&2
  exit 1
}

# Same PostgreSQL version as development: read it from the compose file.
compose_file="$(dirname "$0")/../../../deploy/compose/docker-compose.yml"
image="$(sed -nE 's/^[[:space:]]*image:[[:space:]]*(postgres:[^[:space:]#]+).*/\1/p' "$compose_file")"
if [ -z "$image" ] || [ "$(wc -l <<<"$image")" -ne 1 ]; then
  fail "expected exactly one 'image: postgres:...' line in $compose_file"
fi

# The image keeps its data in a different directory from PostgreSQL 18 on.
major="${image#postgres:}"
major="${major%%[!0-9]*}"
data_dir="/var/lib/postgresql"
if [ -n "$major" ] && [ "$major" -lt 18 ]; then
  data_dir="/var/lib/postgresql/data"
fi

random_hex() { od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'; }
name="diario-ci-postgres-$(random_hex 6)"
password="$(random_hex 24)"
user="diario_ci"
database="diario_ci"
timeout_seconds=60

# Registered before `docker run`, so an early interruption leaves nothing behind.
cleanup() {
  # A second Ctrl-C or SIGTERM must not interrupt the removal. Ignoring the signals is
  # not enough, the Docker CLI catches them again: run it outside this process group.
  # Without setsid (macOS) it is removed anyway, but a second signal can leave it.
  trap '' INT TERM
  local detach=""
  command -v setsid >/dev/null && detach="setsid -w"
  $detach docker rm -f -v "$name" >/dev/null 2>&1
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# The password is passed by variable name, never as an argument. Data lives in
# memory and Docker picks a free port, reachable only from this machine.
POSTGRES_PASSWORD="$password" docker run -d --name "$name" \
  -e POSTGRES_PASSWORD -e POSTGRES_USER="$user" -e POSTGRES_DB="$database" \
  -p 127.0.0.1::5432 --tmpfs "$data_dir" \
  "$image" >/dev/null || fail "could not start $image"

# Over TCP: while initialising, the image runs a temporary server that listens only
# on the Unix socket.
deadline=$((SECONDS + timeout_seconds))
until docker exec "$name" pg_isready -h 127.0.0.1 -U "$user" -d "$database" >/dev/null 2>&1; do
  if [ "$SECONDS" -ge "$deadline" ]; then
    echo "Last lines of the container log:" >&2
    docker logs --tail 20 "$name" >&2
    fail "PostgreSQL was not ready after ${timeout_seconds}s"
  fi
  sleep 1
done

address="$(docker port "$name" 5432/tcp | head -n 1)"
[ -n "$address" ] || fail "could not read the published port of $name"

DATABASE_URL="postgresql://$user:$password@127.0.0.1:${address##*:}/$database" "$@"
