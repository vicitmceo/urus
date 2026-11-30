#!/usr/bin/env bash
# Восстановление из бэкапа (останови php-fpm / бота на время restore).
#
#   ./scripts/restore-db.sh backups/db/users_data-20260101-120000.db.gz

set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DB="${DB_PATH:-$ROOT/users_data.db}"
SRC="${1:-}"

if [[ -z "$SRC" || ! -f "$SRC" ]]; then
    echo "usage: $0 <backup.db|backup.db.gz>" >&2
    exit 1
fi

TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT

if [[ "$SRC" == *.gz ]]; then
    gunzip -c "$SRC" > "$TMP"
else
    cp "$SRC" "$TMP"
fi

if [[ -f "$DB" ]]; then
    cp "$DB" "${DB}.before-restore-$(date +%Y%m%d-%H%M%S)"
fi

cp "$TMP" "$DB"
echo "restored: $DB from $SRC"
