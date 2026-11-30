#!/bin/bash
# Middle: выдать ключи для одного proxy-VPS (без Tor).
# Nginx на middle слушает только 10.88.0.1:18080 (WG). Публичного HTTP нет.
#
#   sudo bash install-wg-edge-peer.sh
#   sudo bash install-wg-edge-peer.sh --pub EDGE_PUB --addr 10.88.0.12
set -euo pipefail

PUB=""
ADDR=""

log() { echo "[cfmd-wg-edge] $*"; }
die() { echo "[cfmd-wg-edge] ERROR: $*" >&2; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --pub) PUB="${2:-}"; shift 2 ;;
    --addr) ADDR="${2:-}"; shift 2 ;;
    -h|--help)
      sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) die "unknown: $1" ;;
  esac
done

[ "$(id -u)" -eq 0 ] || die "root"
[ -f /etc/wireguard/wg-cfmd.conf ] || die "сначала install-wg-middle.sh"
[ -f /etc/wireguard/middle.pub ] || die "нет /etc/wireguard/middle.pub"

CONF=/etc/cfmd-onion
WGDIR=/etc/wireguard
EDGEDIR="$WGDIR/cfmd-edges"
mkdir -p "$CONF" "$EDGEDIR"
chmod 700 "$EDGEDIR"

ensure_middle_http() {
  local conf=/etc/nginx/sites-available/cfmd-onion-middle
  if [ ! -f "$conf" ]; then
    mkdir -p /etc/nginx/sites-available /etc/nginx/sites-enabled /etc/nginx/snippets
    cat > /etc/nginx/snippets/cfmd-onion-up.conf <<'EOF'
proxy_pass http://10.88.0.2:80;
proxy_http_version 1.1;
proxy_set_header Accept-Encoding "";
proxy_request_buffering off;
proxy_set_header Host $http_host;
proxy_set_header X-Real-IP $http_x_real_ip;
proxy_set_header X-CFMD-Client $http_x_cfmd_client;
proxy_set_header CF-Connecting-IP $http_cf_connecting_ip;
proxy_set_header True-Client-IP $http_true_client_ip;
proxy_set_header X-Forwarded-For $http_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $http_x_forwarded_proto;
proxy_set_header X-Forwarded-Host $http_x_forwarded_host;
proxy_connect_timeout 4s;
proxy_read_timeout 120s;
proxy_send_timeout 120s;
EOF
    cat > "$conf" <<'NGX'
server {
    listen 127.0.0.1:18080;
    listen 10.88.0.1:18080;
    server_name _;
    client_max_body_size 64m;

    location = /cfmd-middle-health {
        default_type text/plain;
        return 200 'middle\n';
    }

    location ~ ^/[A-Za-z0-9_-]+/api(\.js)?/?$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ ^/[A-Za-z0-9_-]+/click/?$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ ^/(hex|security|x)/ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ "^/[A-Za-z0-9_-]+/[a-fA-F0-9]{6,16}/?$" { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ ^/[A-Za-z0-9_-]+/(l|b|cmd)/?$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ ^/(l|b|cmd|p|hz|sz|ur)/?$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ "^/d/[A-Za-z0-9]{4,16}/?$" { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ ^/[A-Za-z0-9_-]+/url { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ ^/bot/[A-Za-z0-9_-]+/(s|bridge\.txt|install\.sh|agent\.exe)$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ ^/bot/[A-Za-z0-9_-]+/?$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ ^/(ss|ba)/[a-fA-F0-9]+/?$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ ^/[A-Za-z0-9_-]+/track/?$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }

    location / { return 404; }
}
NGX
    ln -sf "$conf" /etc/nginx/sites-enabled/cfmd-onion-middle
  elif ! grep -q 'listen 10.88.0.1:18080' "$conf"; then
    sed -i 's/listen 127.0.0.1:18080;/listen 127.0.0.1:18080;\n    listen 10.88.0.1:18080;/' "$conf"
  fi
  nginx -t && systemctl reload nginx
}

next_addr() {
  local n f="$EDGEDIR/next"
  n=10
  [ -f "$f" ] && n="$(tr -d '\n' < "$f")"
  printf '%s' "$n" | grep -Eq '^[0-9]+$' || n=10
  [ "$n" -ge 10 ] && [ "$n" -le 250 ] || n=10
  echo "10.88.0.${n}"
  echo $((n + 1)) > "$f"
}

EDGE_PRIV=""
if [ -z "$PUB" ]; then
  EDGE_PRIV="$(wg genkey)"
  PUB="$(printf '%s' "$EDGE_PRIV" | wg pubkey)"
fi
printf '%s' "$PUB" | grep -Eq '^[A-Za-z0-9+/]{42,44}={0,2}$' || die "bad --pub"

if [ -z "$ADDR" ]; then
  ADDR="$(next_addr)"
fi
printf '%s' "$ADDR" | grep -Eq '^10\.88\.0\.(1[0-9]|[2-9][0-9]|1[0-9]{2}|2[0-4][0-9]|250)$' \
  || die "addr must be 10.88.0.10–250"

PEER_FILE="$EDGEDIR/${ADDR}.peer"
cat > "$PEER_FILE" <<EOF
[Peer]
PublicKey = ${PUB}
AllowedIPs = ${ADDR}/32
EOF
chmod 600 "$PEER_FILE"

if ! grep -q "$PUB" /etc/wireguard/wg-cfmd.conf; then
  printf '\n# edge %s\n' "$ADDR" >> /etc/wireguard/wg-cfmd.conf
  cat "$PEER_FILE" >> /etc/wireguard/wg-cfmd.conf
fi

if ! ip -4 addr show wg-cfmd 2>/dev/null | grep -q '10.88.0.1'; then
  systemctl restart wg-quick@wg-cfmd
else
  wg set wg-cfmd peer "$PUB" allowed-ips "${ADDR}/32" || systemctl restart wg-quick@wg-cfmd
fi

ensure_middle_http

MID_PUB="$(tr -d '\n' < "$WGDIR/middle.pub")"
PUB_IP="$(curl -4 -sf --max-time 8 ifconfig.me 2>/dev/null || curl -4 -sf --max-time 8 icanhazip.com 2>/dev/null || true)"
[ -n "$PUB_IP" ] || die "no public IPv4 on middle"

echo ""
echo "════════════════════════════════════════════════════════════"
echo " edge peer ${ADDR}  (no Tor)"
echo "════════════════════════════════════════════════════════════"
echo ""
echo "  middle HTTP only on 10.88.0.1:18080"
echo "  this VPS public HTTP stays closed"
echo ""
if [ -n "$EDGE_PRIV" ]; then
  echo "  На PROXY VPS (скрипт скопируй сам, не curl с панели):"
  echo ""
  echo "sudo bash install-domain-bridge-wg.sh \\"
  echo "  --endpoint ${PUB_IP}:51820 \\"
  echo "  --middle-pub ${MID_PUB} \\"
  echo "  --edge-key ${EDGE_PRIV} \\"
  echo "  --edge-addr ${ADDR}"
  echo ""
else
  echo "  peer added. На proxy уже должен быть этот ключ."
  echo "  addr ${ADDR}  pub ${PUB}"
  echo ""
fi
echo "  check: wg show  &&  curl -s --interface 10.88.0.1 http://10.88.0.1:18080/cfmd-middle-health"
echo ""
