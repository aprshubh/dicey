#!/usr/bin/env bash
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
[[ -f .env ]] || { echo "Missing .env" >&2; exit 1; }
set -a
source .env
set +a
: "${MONGO_ROOT_USERNAME:?MONGO_ROOT_USERNAME is required}"
: "${MONGO_ROOT_PASSWORD:?MONGO_ROOT_PASSWORD is required}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT_DIR/backups/mongodb}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
BACKUP_FILE="$BACKUP_DIR/dicey-$STAMP.archive.gz"
mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR"
docker compose exec -T mongodb mongodump --username "$MONGO_ROOT_USERNAME" --password "$MONGO_ROOT_PASSWORD" --authenticationDatabase admin --db dicey --archive --gzip </dev/null > "$BACKUP_FILE"
chmod 600 "$BACKUP_FILE"

# Optional off-VM copy using the VM's OCI instance principal.
if [[ -n "${OCI_BUCKET_NAME:-}" ]]; then
  : "${OCI_NAMESPACE:?OCI_NAMESPACE is required when OCI_BUCKET_NAME is set}"
  command -v oci >/dev/null 2>&1 || {
    echo "OCI_BUCKET_NAME is set but the OCI CLI is not installed." >&2
    exit 1
  }
  oci os object put \
    --auth instance_principal \
    --namespace-name "$OCI_NAMESPACE" \
    --bucket-name "$OCI_BUCKET_NAME" \
    --name "dicey/mongodb/$(basename "$BACKUP_FILE")" \
    --file "$BACKUP_FILE" \
    --force
fi

find "$BACKUP_DIR" -type f -name 'dicey-*.archive.gz' -mtime +14 -delete
echo "Backup created: $BACKUP_FILE"
echo "Copy backups off this VM; same-volume backups are not disaster recovery."
