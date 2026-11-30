#!/bin/bash
# Domain proxy без Tor: DNS → этот VPS → WG → middle 10.88.0.1 → main 10.88.0.2
# На диске нет IP/URL панели. Только endpoint middle:51820.
#
# Ключи выдаёт middle:  sudo bash install-wg-edge-peer.sh
set -euo pipefail

END=""
MPUB=""
EKEY=""
EADDR=""
EMAIL=""
SSL="auto"
DOMAINS=()
ROLE="all"
CACHE_SEC=15

usage() {
  sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'
  echo ""
  echo "Options:"
  echo "  --endpoint IP:51820      Middle WireGuard (required)"
  echo "  --middle-pub KEY         Middle public key"
  echo "  --edge-key KEY           This VPS private key"
  echo "  --edge-addr 10.88.0.N    This VPS WG address"
  echo "  --domain HOST            Optional now; any Host later"
  echo "  --email ADDR             Let's Encrypt"
  echo "  --no-ssl                 HTTP only"
}

log() { echo "[cfmd-bridge-wg] $*"; }
die() { echo "[cfmd-bridge-wg] ERROR: $*" >&2; exit 1; }

norm_host() {
  local d
  d="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | sed 's~^https\?://~~; s~/.*~~; s/:.*//' | tr -d '[:space:]')"
  printf '%s' "$d" | grep -Eq '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$' || return 1
  printf '%s' "$d"
}

END="${END:-}"
MPUB="${MPUB:-}"
EKEY="${EKEY:-}"
EADDR="${EADDR:-}"

while [ $# -gt 0 ]; do
  case "$1" in
    --endpoint) END="${2:-}"; shift 2 ;;
    --middle-pub) MPUB="${2:-}"; shift 2 ;;
    --edge-key) EKEY="${2:-}"; shift 2 ;;
    --edge-addr) EADDR="${2:-}"; shift 2 ;;
    --domain)
      h="$(norm_host "${2:-}")" || die "bad --domain: ${2:-}"
      DOMAINS+=("$h"); shift 2 ;;
    --role) ROLE="${2:-all}"; shift 2 ;;
    --email) EMAIL="${2:-}"; shift 2 ;;
    --no-ssl) SSL="no"; shift ;;
    --cache) CACHE_SEC="${2:-15}"; shift 2 ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown: $1" ;;
  esac
done

[ "$(id -u)" -eq 0 ] || die "root"
[ -n "$END" ] || die "--endpoint from middle install-wg-edge-peer.sh"
[ -n "$MPUB" ] || die "--middle-pub"
[ -n "$EKEY" ] || die "--edge-key"
[ -n "$EADDR" ] || die "--edge-addr"

printf '%s' "$END" | grep -Eq '^[0-9.]+[:][0-9]+$' || die "endpoint must be IPv4:port"
printf '%s' "$EADDR" | grep -Eq '^10\.88\.0\.[0-9]+$' || die "edge-addr must be 10.88.0.N"

if [ "$SSL" = "auto" ]; then
  if [ "${#DOMAINS[@]}" -gt 0 ] && [ -n "${EMAIL:-}" ]; then
    SSL="yes"
  else
    SSL="no"
  fi
fi

PUBLIC_IP="$(curl -4 -sf --max-time 8 ifconfig.me 2>/dev/null \
  || curl -4 -sf --max-time 8 icanhazip.com 2>/dev/null || true)"
if [ -z "$PUBLIC_IP" ]; then
  PUBLIC_IP="$(hostname -I 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i !~ /:/) {print $i; exit}}')"
fi
[ -n "$PUBLIC_IP" ] || die "no public IPv4"

log "WG → $END  addr $EADDR  (no Tor, no panel IP)"

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq wireguard wireguard-tools nginx curl ca-certificates >/dev/null

mkdir -p /etc/wireguard /etc/cfmd-onion
chmod 700 /etc/wireguard
printf '%s\n' "$EKEY" > /etc/wireguard/edge.key
chmod 600 /etc/wireguard/edge.key

cat > /etc/wireguard/wg-cfmd.conf <<EOF
[Interface]
Address = ${EADDR}/24
PrivateKey = ${EKEY}

[Peer]
PublicKey = ${MPUB}
Endpoint = ${END}
AllowedIPs = 10.88.0.1/32
PersistentKeepalive = 15
EOF
chmod 600 /etc/wireguard/wg-cfmd.conf

sysctl -w net.ipv4.ip_forward=1 >/dev/null
systemctl enable wg-quick@wg-cfmd
systemctl restart wg-quick@wg-cfmd

sleep 1
if ! ping -c 1 -W 2 10.88.0.1 >/dev/null 2>&1; then
  log "WARN: ping 10.88.0.1 failed — middle peer / ufw 51820/udp?"
fi

ensure_nginx_hash() {
  local conf=/etc/nginx/nginx.conf
  [ -f "$conf" ] || return 0
  if grep -qE '^\s*server_names_hash_bucket_size' "$conf"; then
    sed -i 's/server_names_hash_bucket_size\s\+[0-9]\+/server_names_hash_bucket_size 128/' "$conf" || true
    return 0
  fi
  sed -i '/http\s*{/a\    server_names_hash_bucket_size 128;' "$conf" || true
}
ensure_nginx_hash

mkdir -p /var/cache/nginx/cfmd /etc/nginx/snippets
chown -R www-data:www-data /var/cache/nginx/cfmd

if ! grep -q 'proxy_cache_path /var/cache/nginx/cfmd' /etc/nginx/nginx.conf; then
  sed -i '/http\s*{/a\    proxy_cache_path /var/cache/nginx/cfmd levels=1:2 keys_zone=cfmd:32m max_size=512m inactive=2m use_temp_path=off;' /etc/nginx/nginx.conf
fi
if ! grep -q 'map \$http_x_forwarded_proto \$cfmd_proto' /etc/nginx/nginx.conf; then
  sed -i '/http\s*{/a\    map $http_x_forwarded_proto $cfmd_proto { default $http_x_forwarded_proto; "" $scheme; }' /etc/nginx/nginx.conf
fi
if ! grep -q 'map \$http_cf_connecting_ip \$cfmd_cf_ip' /etc/nginx/nginx.conf; then
  sed -i '/http\s*{/a\    map $http_cf_connecting_ip $cfmd_cf_ip { default $http_cf_connecting_ip; "" $http_true_client_ip; }\n    map $cfmd_cf_ip $cfmd_client_ip { default $cfmd_cf_ip; "" $remote_addr; }' /etc/nginx/nginx.conf
fi

cat > /etc/nginx/snippets/cfmd-bridge-wg-up.conf <<EOF
proxy_pass http://10.88.0.1:18080;
proxy_http_version 1.1;
proxy_set_header Host \$host;
proxy_set_header X-Real-IP \$cfmd_client_ip;
proxy_set_header X-CFMD-Client \$cfmd_client_ip;
proxy_set_header CF-Connecting-IP \$cfmd_client_ip;
proxy_set_header X-Forwarded-For \$cfmd_client_ip;
proxy_set_header X-Forwarded-Proto \$cfmd_proto;
proxy_set_header X-Forwarded-Host \$host;
proxy_set_header Accept-Encoding "";
proxy_connect_timeout 4s;
proxy_read_timeout 120s;
proxy_send_timeout 120s;
proxy_buffering on;
proxy_request_buffering off;
proxy_cache cfmd;
proxy_cache_methods GET HEAD;
proxy_cache_key \$host\$uri;
proxy_cache_valid 200 204 ${CACHE_SEC}s;
proxy_cache_lock on;
proxy_cache_bypass \$arg_track \$arg_event \$arg_h \$arg_n;
proxy_no_cache \$arg_track \$arg_event \$arg_h \$arg_n;
proxy_ignore_headers Cache-Control Expires Set-Cookie;
proxy_hide_header Set-Cookie;
client_max_body_size 64m;
EOF

cat > /etc/nginx/snippets/cfmd-bridge-wg-file.conf <<'EOF'
proxy_pass http://10.88.0.1:18080;
proxy_http_version 1.1;
proxy_set_header Host $host;
proxy_set_header X-Real-IP $cfmd_client_ip;
proxy_set_header X-CFMD-Client $cfmd_client_ip;
proxy_set_header CF-Connecting-IP $cfmd_client_ip;
proxy_set_header X-Forwarded-For $cfmd_client_ip;
proxy_set_header X-Forwarded-Proto $http_x_forwarded_proto;
proxy_set_header X-Forwarded-Host $host;
proxy_set_header Accept-Encoding "";
proxy_connect_timeout 4s;
proxy_read_timeout 120s;
proxy_send_timeout 120s;
proxy_buffering on;
proxy_request_buffering off;
proxy_max_temp_file_size 1024m;
proxy_cache off;
gzip off;
client_max_body_size 64m;
EOF

SCRIPT_LOCS=$(cat <<'LOC'
    location ~ ^/[A-Za-z0-9_-]+/api(\.js)?/?$ { include /etc/nginx/snippets/cfmd-bridge-wg-up.conf; }
    location ~ ^/[A-Za-z0-9_-]+/click/?$ { include /etc/nginx/snippets/cfmd-bridge-wg-up.conf; }
LOC
)
FILE_LOCS=$(cat <<'LOC'
    location ~ ^/(hex|security|x)/ { include /etc/nginx/snippets/cfmd-bridge-wg-file.conf; }
    location ~ "^/[A-Za-z0-9_-]+/[a-fA-F0-9]{6,16}/?$" { include /etc/nginx/snippets/cfmd-bridge-wg-file.conf; }
    location ~ ^/[A-Za-z0-9_-]+/(l|b|cmd)/?$ { include /etc/nginx/snippets/cfmd-bridge-wg-file.conf; }
    location ~ ^/(l|b|cmd|p|hz|sz|ur)/?$ { include /etc/nginx/snippets/cfmd-bridge-wg-file.conf; }
    location ~ "^/d/[A-Za-z0-9]{4,16}/?$" { include /etc/nginx/snippets/cfmd-bridge-wg-file.conf; }
    location ~ ^/[A-Za-z0-9_-]+/url { include /etc/nginx/snippets/cfmd-bridge-wg-file.conf; }
    location ~ ^/bot/[A-Za-z0-9_-]+/(s|bridge\.txt|install\.sh|agent\.exe)$ { include /etc/nginx/snippets/cfmd-bridge-wg-file.conf; }
    location ~ ^/bot/[A-Za-z0-9_-]+/?$ { include /etc/nginx/snippets/cfmd-bridge-wg-file.conf; }
    location ~ ^/(ss|ba)/[a-fA-F0-9]+/?$ { include /etc/nginx/snippets/cfmd-bridge-wg-file.conf; }
LOC
)

if [ "$ROLE" = "script" ]; then
  LOCS="$SCRIPT_LOCS"
elif [ "$ROLE" = "file" ]; then
  LOCS="$FILE_LOCS"
else
  LOCS="$SCRIPT_LOCS
$FILE_LOCS"
fi

cat > /etc/nginx/sites-available/cfmd-bridge-wg <<EOF
# CFMD WG domain bridge — no panel IP
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;
    default_type text/plain;
    location = /cfmd-bridge-health { return 200 'bridge-wg ${PUBLIC_IP}\\n'; }
    location / { return 200 'cfmd-bridge-wg ${PUBLIC_IP}\\n'; }
}

server {
    listen 80;
    listen [::]:80;
    server_name ~[A-Za-z];

    location = /cfmd-bridge-health {
        default_type text/plain;
        return 200 'bridge-wg ok\\n';
    }

${LOCS}

    location / { return 404; }
}
EOF

rm -f /etc/nginx/sites-enabled/default
ln -sf /etc/nginx/sites-available/cfmd-bridge-wg /etc/nginx/sites-enabled/cfmd-bridge-wg
nginx -t
systemctl enable nginx
systemctl reload nginx

if [ "$SSL" = "yes" ] && [ "${#DOMAINS[@]}" -gt 0 ]; then
  apt-get install -y -qq certbot python3-certbot-nginx >/dev/null 2>&1 || true
  CERT_ARGS=()
  for d in "${DOMAINS[@]}"; do CERT_ARGS+=(-d "$d"); done
  if [ -n "${EMAIL:-}" ]; then
    certbot --nginx "${CERT_ARGS[@]}" --non-interactive --agree-tos -m "$EMAIL" --no-redirect \
      || log "WARN: certbot failed — DNS A → ${PUBLIC_IP}"
  else
    certbot --nginx "${CERT_ARGS[@]}" --non-interactive --agree-tos --register-unsafely-without-email --no-redirect \
      || log "WARN: certbot failed — DNS A → ${PUBLIC_IP}"
  fi
fi

if command -v ufw >/dev/null 2>&1; then
  ufw allow 80/tcp >/dev/null 2>&1 || true
  ufw allow 443/tcp >/dev/null 2>&1 || true
fi

echo ""
echo "════════════════════════════════════════════════════════════"
echo " CFMD WG domain bridge  (fast, no Tor)"
echo "════════════════════════════════════════════════════════════"
echo ""
echo "  Bridge IP: ${PUBLIC_IP}"
echo "  WG addr:   ${EADDR} → ${END}"
echo ""
echo "  На этом VPS нет IP панели. Только middle:51820."
echo "  DNS A доменов → ${PUBLIC_IP}. Потом IP в панели → прокладки."
echo "  Health: http://${PUBLIC_IP}/cfmd-bridge-health"
echo ""
