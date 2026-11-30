#!/bin/bash
# Put the archive somewhere other than the site root, then:
#   mkdir -p /tmp/cfmd-pack && tar -xzf panel-pack.tar.gz -C /tmp/cfmd-pack
#   sudo bash /tmp/cfmd-pack/deploy/apply.sh
#
# Keeps MariaDB, storage, botlists and the current secrets.
# Does not print secret values.
set -euo pipefail

if [[ ${EUID} -ne 0 ]]; then
  echo "Run as root: sudo bash deploy/apply.sh"
  exit 1
fi

HERE="$(cd "$(dirname "$0")" && pwd)"
SRC="$(cd "$HERE/.." && pwd)"
DEST="/var/www/html"
STAMP="$(date +%Y%m%d%H%M%S)"
BACKUP="/var/backups/cfmd-${STAMP}"

if [[ "$SRC" == "$DEST" ]]; then
  echo "Unpack the archive outside ${DEST}, then run this script from there."
  exit 1
fi
if [[ ! -f "$SRC/app/config.php" || ! -f "$SRC/app/gate.php" ]]; then
  echo "This archive has no app/config.php. Unpack panel-pack.tar.gz first."
  exit 1
fi

echo "==> backup ${DEST} -> ${BACKUP}/html"
mkdir -p "$BACKUP"
if [[ -d "$DEST" ]]; then
  mv "$DEST" "$BACKUP/html"
fi
mkdir -p "$DEST"

restore() {
  echo "!! restore previous site from ${BACKUP}/html"
  rm -rf "$DEST"
  if [[ -d "$BACKUP/html" ]]; then
    mv "$BACKUP/html" "$DEST"
  fi
}
trap 'echo "!! apply failed"; restore' ERR

echo "==> copy code"
if command -v rsync >/dev/null 2>&1; then
  rsync -a \
    --exclude '.git/' \
    --exclude 'node_modules/' \
    --exclude 'ui/node_modules/' \
    --exclude 'storage/' \
    --exclude 'data/' \
    --exclude 'scratch/' \
    --exclude 'botlists/' \
    --exclude 'config.local.php' \
    --exclude 'app/config.local.php' \
    "$SRC/" "$DEST/"
else
  tar -C "$SRC" \
    --exclude '.git' \
    --exclude 'node_modules' \
    --exclude 'ui/node_modules' \
    --exclude 'storage' \
    --exclude 'data' \
    --exclude 'scratch' \
    --exclude 'botlists' \
    --exclude 'config.local.php' \
    --exclude 'app/config.local.php' \
    -cf - . | tar -C "$DEST" -xf -
fi

echo "==> keep live data"
if [[ -d "$BACKUP/html" ]]; then
  for name in storage data botlists crypt; do
    if [[ -e "$BACKUP/html/$name" ]]; then
      rm -rf "$DEST/$name"
      mv "$BACKUP/html/$name" "$DEST/$name"
    fi
  done
fi
mkdir -p "$DEST/storage" "$DEST/data" "$DEST/cron" /run/php-sessions
if [[ ! -f /etc/tmpfiles.d/cfmd-sessions.conf ]]; then
  echo 'd /run/php-sessions 1733 www-data www-data -' > /etc/tmpfiles.d/cfmd-sessions.conf
fi
chown www-data:www-data /run/php-sessions || true

echo "==> secrets"
LOCAL="$DEST/app/config.local.php"
if [[ -f "$BACKUP/config.local.php" ]]; then
  cp -a "$BACKUP/config.local.php" "$LOCAL"
  echo "secrets kept from previous config.local.php"
elif [[ -f "$BACKUP/html/app/config.local.php" ]]; then
  cp -a "$BACKUP/html/app/config.local.php" "$LOCAL"
  echo "secrets kept from previous app/config.local.php"
elif [[ -f "$BACKUP/html/config.php" ]]; then
  php "$DEST/deploy/pull-secrets.php" "$BACKUP/html/config.php" "$LOCAL"
else
  echo "No old config.php and no config.local.php. Copy app/config.local.example.php and fill it in."
  restore
  exit 1
fi
chown root:www-data "$LOCAL"
chmod 640 "$LOCAL"

echo "==> php and apache"
export DEBIAN_FRONTEND=noninteractive
if ! command -v php >/dev/null 2>&1 || ! systemctl is-active --quiet php8.3-fpm; then
  apt-get update -qq
  apt-get install -y -qq \
    apache2 \
    php8.3-fpm php8.3-cli php8.3-mysql php8.3-sqlite3 php8.3-mbstring \
    php8.3-xml php8.3-curl php8.3-zip php8.3-gd php8.3-opcache php8.3-apcu \
    mariadb-server rsync unzip
fi
a2enmod rewrite headers proxy proxy_fcgi setenvif >/dev/null
a2enconf php8.3-fpm >/dev/null || true

POOL="/etc/php/8.3/fpm/pool.d/panel.conf"
if [[ ! -f "$POOL" ]]; then
  cat > "$POOL" <<'EOF'
[panel]
user = www-data
group = www-data
listen = /run/php/php8.3-fpm-panel.sock
listen.owner = www-data
listen.group = www-data
listen.mode = 0660
pm = ondemand
pm.max_children = 8
pm.process_idle_timeout = 10s
pm.max_requests = 200
request_terminate_timeout = 600
EOF
fi
PANEL_CONF="/etc/apache2/conf-available/panel-fpm.conf"
if [[ ! -f "$PANEL_CONF" ]]; then
  cat > "$PANEL_CONF" <<'EOF'
<FilesMatch "^(dashboard|stats|dash_asset)\.php$">
    SetHandler "proxy:unix:/run/php/php8.3-fpm-panel.sock|fcgi://localhost"
</FilesMatch>
EOF
  a2enconf panel-fpm >/dev/null
fi

FPM_INI="/etc/php/8.3/fpm/conf.d/99-cfmd-upload.ini"
if [[ ! -f "$FPM_INI" ]]; then
  cat > "$FPM_INI" <<'EOF'
memory_limit = 512M
upload_max_filesize = 220M
post_max_size = 230M
max_execution_time = 0
expose_php = Off
date.timezone = UTC
EOF
fi

echo "==> cron"
chmod +x "$DEST/cron/cleanup_old_stats.sh" "$DEST/cron/rebuild_domain_agg.sh" || true
sed -i 's/\r$//' "$DEST/cron/"*.sh "$DEST/deploy/apply.sh" 2>/dev/null || true
CRON_TMP="$(mktemp)"
crontab -l 2>/dev/null | grep -v 'rebuild_domain_agg' | grep -v 'cleanup_old_stats' > "$CRON_TMP" || true
echo "15 4 * * * /var/www/html/cron/cleanup_old_stats.sh" >> "$CRON_TMP"
crontab "$CRON_TMP"
rm -f "$CRON_TMP"
if [[ -f /etc/cron.d/cfmd ]]; then
  grep -v 'rebuild_domain_agg' /etc/cron.d/cfmd > /etc/cron.d/cfmd.new || true
  mv /etc/cron.d/cfmd.new /etc/cron.d/cfmd
else
  cat > /etc/cron.d/cfmd <<'EOF'
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
MAILTO=""
17 * * * * root /usr/bin/php /var/www/html/cron/geo_backfill.php > /var/log/cfmd-geo.log 2>&1
EOF
fi

echo "==> permissions"
chown -R www-data:www-data "$DEST/storage" "$DEST/data"
find "$DEST" -type d -exec chmod 755 {} \;
find "$DEST" -type f -exec chmod 644 {} \;
chmod 640 "$LOCAL"
chmod 755 "$DEST/cron/"*.sh "$DEST/deploy/"*.sh 2>/dev/null || true

echo "==> reload"
systemctl reload php8.3-fpm
systemctl reload apache2
trap - ERR

echo
echo "Ready. Previous site is in ${BACKUP}/html"
echo "Open /dashboard on the same host as before."
echo "Database cfmd was not touched."
