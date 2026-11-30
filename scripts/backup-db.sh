#!/usr/bin/env bash
# Бэкап users_data.db (SQLite, WAL-safe через .backup).
#
# Cron (каждые 6 часов):
#   0 */6 * * * /var/www/cfmd/scripts/backup-db.sh >> /var/log/cfmd-backup.log 2>&1
#
# Опционально — копия на второй свой сервер (раскомментируй REMOTE_*):
#   REMOTE_USER=backup REMOTE_HOST=10.0.0.2 REMOTE_DIR=/backups/cfmd

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="${DB_PATH:-$ROOT/users_data.db}"
BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups/db}"
RETAIN_DAYS="${RETAIN_DAYS:-14}"
STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="$BACKUP_DIR/users_data-$STAMP.db"

if [[ ! -f "$DB" ]]; then
    echo "[$(date -Iseconds)] skip: database not found: $DB"
    exit 0
fi

if ! command -v sqlite3 >/dev/null 2>&1; then
    echo "[$(date -Iseconds)] error: sqlite3 not installed" >&2
    exit 1
fi

mkdir -p "$BACKUP_DIR"
sqlite3 "$DB" ".backup '$OUT'"

# Сжатие экономит место; для restore: gunzip -c file.db.gz > users_data.db
if command -v gzip >/dev/null 2>&1; then
    gzip -f "$OUT"
    OUT="$OUT.gz"
fi

ln -sfn "$(basename "$OUT")" "$BACKUP_DIR/users_data-latest.db.gz" 2>/dev/null || true

find "$BACKUP_DIR" -name 'users_data-2*.db.gz' -mtime +"$RETAIN_DAYS" -delete 2>/dev/null || true
find "$BACKUP_DIR" -name 'users_data-2*.db' -mtime +"$RETAIN_DAYS" -delete 2>/dev/null || true

echo "[$(date -Iseconds)] ok: $OUT ($(du -h "$OUT" | cut -f1))"

if [[ -n "${REMOTE_HOST:-}" && -n "${REMOTE_DIR:-}" ]]; then
    REMOTE_USER="${REMOTE_USER:-root}"
    scp -q "$OUT" "${REMOTE_USER}@${REMOTE_HOST}:${REMOTE_DIR}/"
    echo "[$(date -Iseconds)] copied to ${REMOTE_HOST}:${REMOTE_DIR}/"
fi
