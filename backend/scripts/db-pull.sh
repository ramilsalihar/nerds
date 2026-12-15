#!/usr/bin/env bash
# Copy the production database into the local dev database.
#
# Usage (from repo root):
#   PROD_DATABASE_URL='postgresql://...render.com/nerds' make db-pull
#
# PROD_DATABASE_URL is Render's *External* Database URL (Dashboard → nerds-db → Connect).
# Production is only read (pg_dump). The local database is dropped and replaced.
set -euo pipefail

PG_BIN="${PG_BIN:-/opt/homebrew/opt/postgresql@18/bin}"
cd "$(dirname "$0")/.."

if [ -z "${PROD_DATABASE_URL:-}" ]; then
  echo "PROD_DATABASE_URL is not set." >&2
  echo "Copy the External Database URL from Render (nerds-db → Connect) and run:" >&2
  echo "  PROD_DATABASE_URL='postgresql://...' make db-pull" >&2
  exit 1
fi

set -a; . ./.env; set +a
LOCAL_URL="${DATABASE_URL%%\?*}"   # psql/pg_dump reject Prisma's ?schema= param
PROD_URL="${PROD_DATABASE_URL%%\?*}"

# Never restore into anything that is not on this machine.
case "$LOCAL_URL" in
  *@localhost:*|*@localhost/*|*@127.0.0.1:*|*@127.0.0.1/*) ;;
  *) echo "Refusing: DATABASE_URL in backend/.env is not a localhost database." >&2; exit 1 ;;
esac
if [ "$LOCAL_URL" = "$PROD_URL" ]; then
  echo "Refusing: PROD_DATABASE_URL and DATABASE_URL are the same database." >&2
  exit 1
fi

LOCAL_DB="${LOCAL_URL##*/}"
if [ "${YES:-}" != "1" ]; then
  read -r -p "This replaces ALL data in local database '$LOCAL_DB' with production data. Continue? [y/N] " answer
  [ "$answer" = "y" ] || [ "$answer" = "Y" ] || { echo "Aborted."; exit 1; }
fi

mkdir -p .dumps
chmod 700 .dumps
DUMP=".dumps/prod-$(date +%Y%m%d-%H%M%S).sql"

echo "Dumping production (read-only)…"
umask 077
"$PG_BIN/pg_dump" "$PROD_URL" --no-owner --no-privileges -f "$DUMP"

echo "Recreating local database '$LOCAL_DB'…"
"$PG_BIN/dropdb" --if-exists --force "$LOCAL_DB"
"$PG_BIN/createdb" "$LOCAL_DB"

echo "Restoring…"
"$PG_BIN/psql" "$LOCAL_URL" -q -v ON_ERROR_STOP=1 -f "$DUMP" >/dev/null

echo "Applying any migrations newer than production…"
npx prisma migrate deploy

echo "Done. Local '$LOCAL_DB' now mirrors production. Dump kept at backend/$DUMP"
