#!/bin/bash
# PANEL — пустить дешёвый dash-proxy: Host=onion только с его IP.
#   sudo bash /root/allow-dash-onion.sh --onion xxx.onion --proxy-ip 1.2.3.4
set -euo pipefail

ON=""
PIP=""
log() { echo "[cfmd-dash-allow] $*"; }
die() { echo "[cfmd-dash-allow] ERROR: $*" >&2; exit 1; }

norm_onion() {
  local o
  o="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')"
  printf '%s' "$o" | grep -Eq '^[a-z2-7]{16,56}\.onion$' || return 1
  printf '%s' "$o"
}

while [ $# -gt 0 ]; do
  case "$1" in
    --onion) ON="$(norm_onion "${2:-}")" || die "bad --onion"; shift 2 ;;
    --proxy-ip) PIP="${2:-}"; shift 2 ;;
    -h|--help)
      sed -n '2,5p' "$0" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) die "unknown: $1" ;;
  esac
done

[ "$(id -u)" -eq 0 ] || die "root"
[ -n "$ON" ] || die "--onion"
if [ -z "$PIP" ]; then
  PIP="127.0.0.1"
fi
printf '%s' "$PIP" | grep -Eq '^[0-9.]+$|^[0-9a-fA-F:]+$' || die "--proxy-ip"

mkdir -p /etc/cfmd-onion /var/www/html/storage
printf '%s\n' "$ON" > /etc/cfmd-onion/dash.onion
printf '%s\n' "$ON" > /var/www/html/storage/dash.onion
printf '%s\n' "$PIP" > /etc/cfmd-onion/dash-proxy.ips
printf '%s\n' "$PIP" > /var/www/html/storage/dash-proxy.ips
chmod 644 /etc/cfmd-onion/dash.onion /etc/cfmd-onion/dash-proxy.ips
chown www-data:www-data /var/www/html/storage/dash.onion /var/www/html/storage/dash-proxy.ips 2>/dev/null || true
chmod 644 /var/www/html/storage/dash.onion /var/www/html/storage/dash-proxy.ips

if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -qi 'Status: active'; then
  ufw allow from "$PIP" to any port 80 proto tcp >/dev/null 2>&1 || true
  log "ufw: 80/tcp from $PIP"
fi

log "onion $ON"
log "proxy $PIP"
echo "ok. Tor Browser: http://${ON}/dashboard"
