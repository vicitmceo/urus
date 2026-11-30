#!/bin/bash
# PANEL — Tor HS только для /dashboard. Не края, не payload.
# Заливай файлом, не curl с домена.
#
#   sudo bash /root/install-onion-dash.sh
#   sudo bash /root/install-onion-dash.sh --show
set -euo pipefail

SHOW=0
while [ $# -gt 0 ]; do
  case "$1" in
    --show) SHOW=1; shift ;;
    -h|--help)
      sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) echo "[cfmd-onion-dash] unknown: $1" >&2; exit 1 ;;
  esac
done

log() { echo "[cfmd-onion-dash] $*"; }
die() { echo "[cfmd-onion-dash] ERROR: $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "root"

CONF=/etc/cfmd-onion
SHOW_FILE="$CONF/dash-url.txt"
if [ "$SHOW" = 1 ]; then
  [ -f "$SHOW_FILE" ] || die "not installed"
  cat "$SHOW_FILE"
  exit 0
fi

export DEBIAN_FRONTEND=noninteractive
log "packages"
apt-get update -qq
apt-get install -y -qq tor nginx >/dev/null

mkdir -p "$CONF" /etc/nginx/sites-available /etc/nginx/sites-enabled
chmod 755 "$CONF"

if ! grep -q 'cfmd-onion-dash-begin' /etc/tor/torrc 2>/dev/null; then
  cat >> /etc/tor/torrc <<'EOF'

# cfmd-onion-dash-begin
HiddenServiceDir /var/lib/tor/cfmd-dash
HiddenServicePort 80 127.0.0.1:18090
# cfmd-onion-dash-end
EOF
fi

systemctl enable tor
systemctl restart tor

log "waiting for dash .onion"
ON=""
for _ in $(seq 1 90); do
  if [ -f /var/lib/tor/cfmd-dash/hostname ]; then
    ON="$(tr -d '[:space:]' </var/lib/tor/cfmd-dash/hostname)"
    [ -n "$ON" ] && break
  fi
  sleep 2
done
[ -n "$ON" ] || die "tor did not publish dash hostname (journalctl -u tor)"

printf '%s\n' "$ON" > "$CONF/dash.onion"
chmod 644 "$CONF/dash.onion"
if [ -d /var/www/html/storage ]; then
  printf '%s\n' "$ON" > /var/www/html/storage/dash.onion
  chown www-data:www-data /var/www/html/storage/dash.onion 2>/dev/null || true
  chmod 644 /var/www/html/storage/dash.onion
fi

cat > /etc/nginx/sites-available/cfmd-onion-dash <<NGX
server {
    listen 127.0.0.1:18090;
    server_name ${ON};
    client_max_body_size 16m;

    location = / {
        return 302 /dashboard;
    }

    location ^~ /dashboard {
        proxy_pass http://127.0.0.1:80;
        proxy_http_version 1.1;
        proxy_set_header Host ${ON};
        proxy_set_header X-Real-IP 127.0.0.1;
        proxy_set_header X-Forwarded-For 127.0.0.1;
        proxy_set_header X-Forwarded-Proto http;
        proxy_set_header X-Forwarded-Host ${ON};
        proxy_connect_timeout 4s;
        proxy_read_timeout 120s;
        proxy_hide_header X-Powered-By;
    }

    location / {
        default_type text/html;
        return 404 '<!DOCTYPE html><html><head><title>404 Not Found</title></head><body><center><h1>404 Not Found</h1></center><hr><center>nginx</center></body></html>';
    }
}
NGX

rm -f /etc/nginx/sites-enabled/default
ln -sf /etc/nginx/sites-available/cfmd-onion-dash /etc/nginx/sites-enabled/cfmd-onion-dash
# do not steal :80 from Apache
if grep -RqsE 'listen\s+80\b' /etc/nginx/sites-enabled/; then
  die "nginx still has a :80 server — abort so Apache keeps the panel"
fi
nginx -t
systemctl enable nginx
systemctl reload nginx

cat > "$SHOW_FILE" <<EOF
# Tor Browser only. reprint: sudo bash $0 --show

DASH_ONION=${ON}
URL=http://${ON}/dashboard

# keys: /var/lib/tor/cfmd-dash/  (do not copy to edges)
# nginx: 127.0.0.1:18090 → Apache :80 /dashboard only
EOF
chmod 644 "$SHOW_FILE"

echo ""
echo "════════════════════════════════════════════════════════════"
echo " dash onion ready — Tor Browser"
echo "════════════════════════════════════════════════════════════"
echo ""
echo "  http://${ON}/dashboard"
echo ""
echo "  reprint:  cat ${SHOW_FILE}"
echo "  local:    curl -sI -H 'Host: ${ON}' http://127.0.0.1:18090/dashboard"
echo ""
