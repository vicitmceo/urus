#!/bin/bash
# Middle: WireGuard listen. Main сам коннектится (reverse WG).
# Onion HS для краёв не трогаем. Nginx → 10.88.0.2:80 (панель по WG).
#
#   curl -fsSL 'https://interseqf.com/deploy/install-wg-middle.sh' | sudo bash
#   cat /etc/cfmd-onion/wg-main.sh
set -euo pipefail
log() { echo "[cfmd-wg-middle] $*"; }
die() { echo "[cfmd-wg-middle] ERROR: $*" >&2; exit 1; }
[ "$(id -u)" -eq 0 ] || die "root"

CONF=/etc/cfmd-onion
WGDIR=/etc/wireguard
mkdir -p "$CONF" "$WGDIR"
chmod 700 "$CONF"

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq wireguard wireguard-tools curl >/dev/null

if [ ! -f "$WGDIR/middle.key" ]; then
  wg genkey | tee "$WGDIR/middle.key" | wg pubkey > "$WGDIR/middle.pub"
fi
if [ ! -f "$WGDIR/main.key" ]; then
  wg genkey | tee "$WGDIR/main.key" | wg pubkey > "$WGDIR/main.pub"
fi
chmod 600 "$WGDIR/middle.key" "$WGDIR/main.key"

MID_PRIV="$(tr -d '\n' < "$WGDIR/middle.key")"
MID_PUB="$(tr -d '\n' < "$WGDIR/middle.pub")"
MAIN_PRIV="$(tr -d '\n' < "$WGDIR/main.key")"
MAIN_PUB="$(tr -d '\n' < "$WGDIR/main.pub")"

PUB_IP="$(curl -4 -sf --max-time 8 ifconfig.me 2>/dev/null || curl -4 -sf --max-time 8 icanhazip.com 2>/dev/null || true)"
[ -n "$PUB_IP" ] || die "no public IPv4"

cat > "$WGDIR/wg-cfmd.conf" <<EOF
[Interface]
Address = 10.88.0.1/24
ListenPort = 51820
PrivateKey = ${MID_PRIV}

[Peer]
PublicKey = ${MAIN_PUB}
AllowedIPs = 10.88.0.2/32
EOF
chmod 600 "$WGDIR/wg-cfmd.conf"

cat > /etc/nginx/snippets/cfmd-onion-up.conf <<'EOF'
proxy_pass http://10.88.0.2:80;
proxy_http_version 1.1;
proxy_set_header Host $http_host;
proxy_set_header X-Real-IP $http_x_real_ip;
proxy_set_header X-CFMD-Client $http_x_cfmd_client;
proxy_set_header CF-Connecting-IP $http_cf_connecting_ip;
proxy_set_header True-Client-IP $http_true_client_ip;
proxy_set_header X-Forwarded-For $http_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $http_x_forwarded_proto;
proxy_set_header X-Forwarded-Host $http_x_forwarded_host;
proxy_set_header Accept-Encoding "";
proxy_connect_timeout 4s;
proxy_read_timeout 120s;
proxy_send_timeout 120s;
proxy_request_buffering off;
EOF

if [ -f /etc/nginx/sites-available/cfmd-onion-middle ]; then
  if ! grep -q 'listen 10.88.0.1:18080' /etc/nginx/sites-available/cfmd-onion-middle; then
    sed -i 's/listen 127.0.0.1:18080;/listen 127.0.0.1:18080;\n    listen 10.88.0.1:18080;/' \
      /etc/nginx/sites-available/cfmd-onion-middle || true
  fi
  nginx -t && systemctl reload nginx
fi

sysctl -w net.ipv4.ip_forward=1 >/dev/null
systemctl enable wg-quick@wg-cfmd
systemctl restart wg-quick@wg-cfmd

if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -qi 'Status: active'; then
  ufw allow 51820/udp >/dev/null 2>&1 || true
fi

cat > "$CONF/wg-main.sh" <<EOF
#!/bin/bash
# run on PANEL — upload install-wg-main.sh yourself, do not curl from domain
#   scp install-wg-main.sh root@PANEL:/root/
sudo bash /root/install-wg-main.sh \\
  --endpoint ${PUB_IP}:51820 \\
  --middle-pub ${MID_PUB} \\
  --main-key ${MAIN_PRIV}
EOF
chmod 600 "$CONF/wg-main.sh"

echo ""
echo "════════════════════════════════════════════════════════════"
echo " middle WG listen :51820"
echo " nginx → 10.88.0.2:80 (after main connects)"
echo " onion for edges unchanged"
echo "════════════════════════════════════════════════════════════"
echo ""
echo "  endpoint  ${PUB_IP}:51820"
echo "  next:     cat /etc/cfmd-onion/wg-main.sh"
echo "  peer:     wg show"
echo "  proxy:    sudo bash install-wg-edge-peer.sh   # без Tor, ключи для domain VPS"
echo ""
