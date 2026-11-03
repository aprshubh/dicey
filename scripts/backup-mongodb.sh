#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
[[ -f server/.env ]] || { echo "Missing server/.env" >&2; exit 1; }
set -a
source server/.env
set +a
: "${MONGO_ROOT_USERNAME:?MONGO_ROOT_USERNAME is required}"
: "${MONGO_ROOT_PASSWORD:?MONGO_ROOT_PASSWORD is required}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups/mongodb}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
docker compose exec -T mongodb mongodump --username "$MONGO_ROOT_USERNAME" --password "$MONGO_ROOT_PASSWORD" --authenticationDatabase admin --db dicey --archive --gzip > "$BACKUP_DIR/dicey-$STAMP.archive.gz"
find "$BACKUP_DIR" -type f -name 'dicey-*.archive.gz' -mtime +14 -delete
echo "Backup created: $BACKUP_DIR/dicey-$STAMP.archive.gz"
echo "Copy backups off this VM; same-volume backups are not disaster recovery."
