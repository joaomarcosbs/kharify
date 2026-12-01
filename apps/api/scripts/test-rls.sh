#!/usr/bin/env bash
# Runs the tenant-isolation integration test against a throwaway Postgres container, using the
# same bootstrap order as the production Dockerfile (ensure-app-role.js, then migrate deploy).
# It never touches your real database or the docker-compose volume: every command below gets
# explicit URLs for the throwaway container.
set -euo pipefail
cd "$(dirname "$0")/.."

NAME=kharify-rls-test
PORT=${RLS_TEST_PORT:-5544}
trap 'docker rm -f $NAME >/dev/null 2>&1 || true' EXIT
docker rm -f $NAME >/dev/null 2>&1 || true
docker run -d --rm --name $NAME -e POSTGRES_PASSWORD=test -e POSTGRES_DB=rlstest -p 127.0.0.1:$PORT:5432 postgres:15-alpine >/dev/null

for _ in $(seq 1 30); do
  docker exec $NAME pg_isready -U postgres -d rlstest >/dev/null 2>&1 && break
  sleep 1
done

ADMIN="postgresql://postgres:test@localhost:$PORT/rlstest?schema=public"
APP="postgresql://kharify_app:app-test-pw@localhost:$PORT/rlstest?schema=public"

DATABASE_ADMIN_URL="$ADMIN" POSTGRES_APP_PASSWORD="app-test-pw" node scripts/ensure-app-role.js
DATABASE_URL="$ADMIN" npx prisma migrate deploy >/dev/null

# --forceExit: PrismaService keeps its pg Pool open, which would otherwise delay exit and
# print a "Connection terminated" error when the throwaway container is removed.
RLS_ADMIN_URL="$ADMIN" RLS_APP_URL="$APP" npx jest --config test/jest-rls.json --forceExit "$@"
