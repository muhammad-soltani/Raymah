#!/bin/sh
# Backs up the database and uploaded images; keeps the last KEEP_DAYS days.
#   ./deploy/backup.sh                 (from the project directory)
# Cron, daily at 03:30:
#   30 3 * * * cd /opt/raymah && ./deploy/backup.sh >> backups/backup.log 2>&1
set -eu
# Git Bash on Windows rewrites /container/paths into C:/... — disable that (no effect on Linux).
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")/.."

BACKUP_DIR=${BACKUP_DIR:-./backups}
KEEP_DAYS=${KEEP_DAYS:-14}
STAMP=$(date +%Y%m%d-%H%M%S)
mkdir -p "$BACKUP_DIR"

# Database: custom-format dump (compressed, restorable with pg_restore).
docker compose exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom' > "$BACKUP_DIR/db-$STAMP.dump.tmp"
mv "$BACKUP_DIR/db-$STAMP.dump.tmp" "$BACKUP_DIR/db-$STAMP.dump"

# Uploaded images (WebP files in the uploads volume).
docker compose exec -T app tar czf - -C /app/uploads . > "$BACKUP_DIR/uploads-$STAMP.tar.gz.tmp"
mv "$BACKUP_DIR/uploads-$STAMP.tar.gz.tmp" "$BACKUP_DIR/uploads-$STAMP.tar.gz"

# Retention.
find "$BACKUP_DIR" -name 'db-*.dump' -mtime +"$KEEP_DAYS" -delete
find "$BACKUP_DIR" -name 'uploads-*.tar.gz' -mtime +"$KEEP_DAYS" -delete

echo "$(date '+%Y-%m-%d %H:%M:%S') backup ok: db-$STAMP.dump ($(du -h "$BACKUP_DIR/db-$STAMP.dump" | cut -f1)), uploads-$STAMP.tar.gz ($(du -h "$BACKUP_DIR/uploads-$STAMP.tar.gz" | cut -f1))"
