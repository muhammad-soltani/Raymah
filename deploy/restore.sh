#!/bin/sh
# Restores a backup made by deploy/backup.sh. REPLACES the current database and images.
#   ./deploy/restore.sh backups/db-20261003-033000.dump [backups/uploads-20261003-033000.tar.gz]
set -eu
# Git Bash on Windows rewrites /container/paths into C:/... — disable that (no effect on Linux).
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/.."

DB_FILE=${1:?Usage: restore.sh <db-dump> [uploads-archive]}
UPLOADS_FILE=${2:-}
[ -f "$DB_FILE" ] || { echo "Not found: $DB_FILE"; exit 1; }

printf 'This replaces the live database%s. Type "restore" to continue: ' "${UPLOADS_FILE:+ and uploaded images}"
read -r answer
[ "$answer" = "restore" ] || { echo "Cancelled."; exit 1; }

# Stop the app so nothing writes during the restore.
docker compose stop app

docker compose exec -T db sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists --no-owner' < "$DB_FILE"

if [ -n "$UPLOADS_FILE" ]; then
  [ -f "$UPLOADS_FILE" ] || { echo "Not found: $UPLOADS_FILE"; exit 1; }
  docker compose run --rm --no-deps --entrypoint sh app -c 'rm -rf /app/uploads/* && tar xzf - -C /app/uploads' < "$UPLOADS_FILE"
fi

docker compose start app
echo "Restore complete."
