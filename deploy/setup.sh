#!/bin/bash
###############################################################################
#  Panel — Ubuntu Server Setup
#
#  Запуск:
#    1) Загрузить архив panel_*.zip на сервер
#    2) unzip panel_*.zip -d /var/www/cfmd
#    3) cd /var/www/cfmd
#    4) sudo bash deploy/setup.sh your-domain.com
#
#  Или в один шаг (если архив уже на сервере):
#    sudo bash deploy/setup.sh your-domain.com
#
#  Аргументы:
#    $1 — домен (обязательно)  Пример: panel.example.com
#    $2 — email для Let's Encrypt (по умолчанию: admin@$1)
###############################################################################
set -euo pipefail

# ─── Colors ──────────────────────────────────────────────────────────────────
RED='\033[0;31m'; GRN='\033[0;32m'; YEL='\033[1;33m'; CYN='\033[0;36m'; NC='\033[0m'
ok()   { echo -e "  ${GRN}✓${NC} $*"; }
info() { echo -e "  ${CYN}→${NC} $*"; }
warn() { echo -e "  ${YEL}⚠${NC} $*"; }
fail() { echo -e "  ${RED}✗${NC} $*"; exit 1; }
section() { echo -e "\n${CYN}═══ $* ═══${NC}\n"; }

# ─── Validate ────────────────────────────────────────────────────────────────
[[ $EUID -ne 0 ]] && fail "Run as root: sudo bash $0 domain.com"

DOMAIN="${1:-}"
[[ -z "$DOMAIN" ]] && fail "Usage: sudo bash $0 your-domain.com [email]"
EMAIL="${2:-admin@$DOMAIN}"

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"

PHP_VER=""
DB_TYPE="sqlite"

section "System info"
info "OS: $(lsb_release -ds 2>/dev/null || cat /etc/os-release | grep PRETTY_NAME | cut -d= -f2 | tr -d '\"')"
info "Domain: $DOMAIN"
info "Panel root: $ROOT"

# ─── 1. System packages ─────────────────────────────────────────────────────
section "1/8  System packages"

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get upgrade -y -qq

apt-get install -y -qq \
    software-properties-common \
    curl wget unzip git ufw \
    cron logrotate

ok "Base packages installed"

# ─── 2. PHP ──────────────────────────────────────────────────────────────────
section "2/8  PHP"

add-apt-repository -y ppa:ondrej/php >/dev/null 2>&1 || true
apt-get update -qq

for v in 8.3 8.2 8.1; do
    if apt-cache show "php${v}-fpm" >/dev/null 2>&1; then
        PHP_VER="$v"
        break
    fi
done
[[ -z "$PHP_VER" ]] && fail "No PHP 8.1+ found in repos"

info "Installing PHP $PHP_VER ..."

apt-get install -y -qq \
    "php${PHP_VER}-fpm" \
    "php${PHP_VER}-cli" \
    "php${PHP_VER}-common" \
    "php${PHP_VER}-curl" \
    "php${PHP_VER}-mbstring" \
    "php${PHP_VER}-xml" \
    "php${PHP_VER}-zip" \
    "php${PHP_VER}-gd" \
    "php${PHP_VER}-sqlite3" \
    "php${PHP_VER}-mysql" \
    "php${PHP_VER}-opcache" \
    "php${PHP_VER}-intl" \
    "php${PHP_VER}-readline"

ok "PHP $PHP_VER installed"

# PHP config
PHP_INI="/etc/php/${PHP_VER}/fpm/conf.d/99-panel.ini"
cat > "$PHP_INI" <<'INI'
upload_max_filesize = 100M
post_max_size = 105M
max_execution_time = 120
max_input_time = 120
memory_limit = 256M
file_uploads = On
expose_php = Off
date.timezone = UTC
opcache.enable = 1
opcache.memory_consumption = 128
opcache.max_accelerated_files = 10000
opcache.revalidate_freq = 2
INI
ok "PHP config written to $PHP_INI"

systemctl restart "php${PHP_VER}-fpm"
systemctl enable  "php${PHP_VER}-fpm"
ok "php${PHP_VER}-fpm started"

# ─── 3. Nginx ────────────────────────────────────────────────────────────────
section "3/8  Nginx"

apt-get install -y -qq nginx
systemctl enable nginx

ok "Nginx installed"

# ─── 4. SSL (Let's Encrypt) ─────────────────────────────────────────────────
section "4/8  SSL certificate"

apt-get install -y -qq certbot python3-certbot-nginx

ufw allow 80/tcp  >/dev/null 2>&1 || true
ufw allow 443/tcp >/dev/null 2>&1 || true

if [[ ! -d "/etc/letsencrypt/live/$DOMAIN" ]]; then
    info "Requesting certificate for $DOMAIN ..."
    certbot certonly --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" \
        || warn "Certbot failed — configure SSL manually later"
else
    ok "Certificate already exists for $DOMAIN"
fi

# ─── 5. Permissions & directories ───────────────────────────────────────────
section "5/8  File permissions"

mkdir -p "$ROOT/storage"
mkdir -p "$ROOT/storage/dash_cache"
mkdir -p "$ROOT/storage/bot_agents"
mkdir -p "$ROOT/storage/bot_rd"

chown -R www-data:www-data "$ROOT"
chmod -R 755 "$ROOT"
chmod -R 775 "$ROOT/storage"

ok "Permissions set (www-data owns $ROOT)"

# ─── 6. Nginx vhost ─────────────────────────────────────────────────────────
section "6/8  Nginx configuration"

NGINX_CONF="/etc/nginx/sites-available/panel"
cat > "$NGINX_CONF" <<NGINX
server {
    listen 80;
    server_name $DOMAIN;
    return 301 https://\$host\$request_uri;
}

server {
    listen 443 ssl http2;
    server_name $DOMAIN;

    ssl_certificate     /etc/letsencrypt/live/$DOMAIN/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/$DOMAIN/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    ssl_ciphers HIGH:!aNULL:!MD5;

    root $ROOT;
    index gate.php;
    server_tokens off;

    add_header X-Robots-Tag "noindex, nofollow, noarchive" always;
    add_header X-Content-Type-Options nosniff always;
    add_header X-Frame-Options SAMEORIGIN always;

    client_max_body_size 110M;

    # ── Dashboard routes ──
    location = /dashboard {
        rewrite ^ /dashboard.php last;
    }
    location = /dashboard/stats {
        rewrite ^ /stats.php last;
    }
    location = /dashboard/app.js {
        rewrite ^ /dash_asset.php?asset=js last;
    }

    # ── Block direct access to sensitive files ──
    location = /dashboard.js  { return 404; }
    location = /dashboard.css { return 404; }

    location ~ ^/tghook/[a-f0-9]{32}/?$ {
        rewrite ^ /tghook.php?secret=\$1 last;
    }

    include $ROOT/deploy/nginx-bridge-scripts.conf;

    # ── Block internal paths ──
    location ~ ^/(config|engine|cloak|i18n|totp|geo_update|build_runner|notify_execute|gate|bin_serve|router)\.php$ {
        return 404;
    }
    location ~ ^/(lib|deploy|agent|cron|scripts|tools|bin|templates|storage|bot|botlists|cp|native)/ {
        return 404;
    }
    location ~ \.(db|sqlite|sqlite3|bak|old|sql|log|ini|sh|bat|py|md)$ {
        return 404;
    }

    # ── PHP handler ──
    location ~ \.php$ {
        include snippets/fastcgi-php.conf;
        fastcgi_hide_header X-Powered-By;
        fastcgi_pass unix:/run/php/php${PHP_VER}-fpm.sock;
        fastcgi_param SCRIPT_FILENAME \$document_root\$fastcgi_script_name;
        include fastcgi_params;
    }

    location / {
        try_files \$uri \$uri/ /gate.php?\$query_string;
    }
}
NGINX

ln -sf "$NGINX_CONF" /etc/nginx/sites-enabled/panel
rm -f /etc/nginx/sites-enabled/default

nginx -t 2>&1 && ok "Nginx config OK" || warn "Nginx config test failed — check manually"

systemctl reload nginx
ok "Nginx reloaded"

# ─── 7. Cron jobs ────────────────────────────────────────────────────────────
section "7/8  Cron jobs"

CRON_FILE="/etc/cron.d/panel"
cat > "$CRON_FILE" <<CRON
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

# Geo update — every 6 hours
0 */6 * * *  www-data  php $ROOT/cron/geo_update.php >> $ROOT/storage/cron_geo.log 2>&1

# Stats aggregation backfill — every 10 min
*/10 * * * *  www-data  php $ROOT/cron/stats_agg_backfill.php >> $ROOT/storage/cron_stats.log 2>&1

# Notify bots — every minute
* * * * *  www-data  php $ROOT/cron/notify_bots.php >> $ROOT/storage/cron_notify.log 2>&1

# Notify execute — every minute
* * * * *  www-data  php $ROOT/cron/notify_execute.php >> $ROOT/storage/cron_exec.log 2>&1

# Botlists update — every 4 hours
0 */4 * * *  www-data  php $ROOT/cron/update_botlists.php >> $ROOT/storage/cron_botlists.log 2>&1

# Crypt cron — every 5 min
*/5 * * * *  www-data  php $ROOT/cron/crypt_cron.php >> $ROOT/storage/cron_crypt.log 2>&1

# Bot agent build worker — every 2 min
*/2 * * * *  www-data  php $ROOT/cron/bot_agent_build_worker.php >> $ROOT/storage/cron_build.log 2>&1

# SSL cert renewal — twice a day
0 3,15 * * *  root  certbot renew --quiet --deploy-hook "systemctl reload nginx"

CRON

chmod 644 "$CRON_FILE"
ok "Cron jobs installed at $CRON_FILE"

# ─── 8. Log rotation ────────────────────────────────────────────────────────
section "8/8  Log rotation"

cat > /etc/logrotate.d/panel <<LOGR
$ROOT/storage/*.log {
    weekly
    missingok
    rotate 4
    compress
    delaycompress
    notifempty
    create 0644 www-data www-data
}
LOGR

ok "Logrotate configured"

# ─── Firewall ────────────────────────────────────────────────────────────────
section "Firewall"

ufw allow ssh   >/dev/null 2>&1 || true
ufw allow 80    >/dev/null 2>&1 || true
ufw allow 443   >/dev/null 2>&1 || true
ufw --force enable >/dev/null 2>&1 || true
ok "UFW enabled (SSH + HTTP + HTTPS)"

# ─── DB init test ────────────────────────────────────────────────────────────
section "Verify"

info "Testing PHP ..."
php -r "echo 'PHP '.PHP_VERSION.' OK'.PHP_EOL;" && ok "PHP CLI works"

info "Testing panel bootstrap ..."
cd "$ROOT"
php -r "
    require_once '$ROOT/config.php';
    \$pdo = open_stats_pdo();
    echo 'DB driver: '.DB_DRIVER.PHP_EOL;
    echo 'DB connection OK'.PHP_EOL;
" && ok "Panel DB connection works" || warn "DB init failed — check config.php"

# ─── Summary ─────────────────────────────────────────────────────────────────
section "DONE"

echo -e "  ${GRN}Panel is deployed!${NC}"
echo ""
echo "  Domain:    https://$DOMAIN"
echo "  Dashboard: https://$DOMAIN/dashboard"
echo "  Root:      $ROOT"
echo "  PHP:       $PHP_VER"
echo "  Nginx:     /etc/nginx/sites-available/panel"
echo "  Cron:      /etc/cron.d/panel"
echo "  Logs:      $ROOT/storage/*.log"
echo ""
echo "  ┌─────────────────────────────────────────────┐"
echo "  │  IMPORTANT: Edit $ROOT/config.php       │"
echo "  │                                             │"
echo "  │  • DASHBOARD_PASSWORD — change from default │"
echo "  │  • TELEGRAM_BOT_TOKEN — set your bot token  │"
echo "  │  • TELEGRAM_ADMIN_CHAT — set your chat ID   │"
echo "  │  • For MySQL: create config.local.php with  │"
echo "  │    DB_DRIVER, MYSQL_HOST/DB/USER/PASS        │"
echo "  └─────────────────────────────────────────────┘"
echo ""
echo "  To switch from SQLite to MySQL later:"
echo "    bash $ROOT/deploy/install-mysql.sh"
echo "    php  $ROOT/deploy/migrate-sqlite-to-mysql.php"
echo ""
