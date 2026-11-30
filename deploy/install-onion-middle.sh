#!/bin/bash
# Middle VPS — onion HS. Нет публичного 80/443. Не знает IP панели.
# Края ходят на A.onion / B.onion. Панель сама выходит на REV.onion (reverse).
#
#   curl -fsSL 'https://PANEL/deploy/install-onion-middle.sh' | sudo bash
#   sudo bash install-onion-middle.sh --show
set -euo pipefail

SHOW=0
while [ $# -gt 0 ]; do
  case "$1" in
    --show) SHOW=1; shift ;;
    -h|--help)
      sed -n '2,8p' "$0" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) echo "[cfmd-onion-middle] unknown: $1" >&2; exit 1 ;;
  esac
done

log() { echo "[cfmd-onion-middle] $*"; }
die() { echo "[cfmd-onion-middle] ERROR: $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "run as root"

CONF_DIR=/etc/cfmd-onion
SHOW_FILE="$CONF_DIR/install-next.txt"
if [ "$SHOW" = 1 ]; then
  [ -f "$SHOW_FILE" ] || die "not installed yet"
  cat "$SHOW_FILE"
  exit 0
fi

export DEBIAN_FRONTEND=noninteractive
log "packages"
apt-get update -qq
apt-get install -y -qq tor openssh-server curl ca-certificates nginx >/dev/null

mkdir -p "$CONF_DIR" /etc/ssh/sshd_config.d

if [ ! -f "$CONF_DIR/rev_id" ]; then
  ssh-keygen -t ed25519 -f "$CONF_DIR/rev_id" -N '' -C cfmd-rev >/dev/null
  chmod 600 "$CONF_DIR/rev_id"
fi

if ! id cfmd-rev >/dev/null 2>&1; then
  useradd -r -s /usr/sbin/nologin -d /nonexistent cfmd-rev
fi

cat > /etc/ssh/sshd_config.d/cfmd-onion.conf <<'EOF'
Match User cfmd-rev
    AllowTcpForwarding yes
    GatewayPorts no
    PermitTTY no
    X11Forwarding no
    AllowAgentForwarding no
    PasswordAuthentication no
    PubkeyAuthentication yes
    AuthorizedKeysFile /etc/cfmd-onion/rev_id.pub
EOF
if sshd -t 2>/dev/null; then
  systemctl reload ssh || systemctl reload sshd || true
else
  log "WARN: sshd -t failed, wrote config without PermitListen"
  cat > /etc/ssh/sshd_config.d/cfmd-onion.conf <<'EOF'
Match User cfmd-rev
    AllowTcpForwarding yes
    GatewayPorts no
    PermitTTY no
    X11Forwarding no
    AllowAgentForwarding no
    PasswordAuthentication no
    PubkeyAuthentication yes
    AuthorizedKeysFile /etc/cfmd-onion/rev_id.pub
EOF
  sshd -t && { systemctl reload ssh || systemctl reload sshd || true; }
fi

# Tor: two edge HS (A/B) + reverse HS for main. Socks stays local.
if ! grep -q 'cfmd-onion-begin' /etc/tor/torrc 2>/dev/null; then
  cat >> /etc/tor/torrc <<'EOF'

# cfmd-onion-begin
SocksPort 127.0.0.1:9050
HiddenServiceDir /var/lib/tor/cfmd-edge-a
HiddenServicePort 80 127.0.0.1:18080
HiddenServiceDir /var/lib/tor/cfmd-edge-b
HiddenServicePort 80 127.0.0.1:18080
HiddenServiceDir /var/lib/tor/cfmd-rev
HiddenServicePort 22 127.0.0.1:22
# cfmd-onion-end
EOF
fi

systemctl enable tor
systemctl restart tor

log "waiting for .onion hostnames"
ON_A="" ON_B="" ON_R=""
for _ in $(seq 1 90); do
  [ -f /var/lib/tor/cfmd-edge-a/hostname ] && ON_A="$(tr -d '[:space:]' </var/lib/tor/cfmd-edge-a/hostname)"
  [ -f /var/lib/tor/cfmd-edge-b/hostname ] && ON_B="$(tr -d '[:space:]' </var/lib/tor/cfmd-edge-b/hostname)"
  [ -f /var/lib/tor/cfmd-rev/hostname ] && ON_R="$(tr -d '[:space:]' </var/lib/tor/cfmd-rev/hostname)"
  if [ -n "$ON_A" ] && [ -n "$ON_B" ] && [ -n "$ON_R" ]; then
    break
  fi
  sleep 2
done
[ -n "$ON_A" ] && [ -n "$ON_B" ] && [ -n "$ON_R" ] || die "tor did not publish hostnames (check journalctl -u tor)"

printf '%s\n' "$ON_A" > "$CONF_DIR/edge-a.onion"
printf '%s\n' "$ON_B" > "$CONF_DIR/edge-b.onion"
printf '%s\n' "$ON_R" > "$CONF_DIR/rev.onion"

mkdir -p /etc/nginx/snippets
cat > /etc/nginx/snippets/cfmd-onion-up.conf <<'EOF'
proxy_pass http://127.0.0.1:18081;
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

# Local ACL only — no public HTTP. Tunnel from main lands on 18081.
cat > /etc/nginx/sites-available/cfmd-onion-middle <<'NGX'
server {
    listen 127.0.0.1:18080;
    server_name _;
    client_max_body_size 64m;

    location = /cfmd-middle-health {
        default_type text/plain;
        return 200 'middle\n';
    }

    # script/captcha
    location ~ ^/[A-Za-z0-9_-]+/api(\.js)?/?$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ ^/[A-Za-z0-9_-]+/click/?$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    # payload/hex/execute
    location ~ ^/(hex|security|x)/ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ "^/[A-Za-z0-9_-]+/[a-fA-F0-9]{6,16}/?$" { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ ^/[A-Za-z0-9_-]+/(l|b|cmd)/?$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ ^/(l|b|cmd|p|hz|sz|ur)/?$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ "^/d/[A-Za-z0-9]{4,16}/?$" { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ ^/[A-Za-z0-9_-]+/url { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    # bot/agent sync, bridge, install, agent.exe
    location ~ ^/bot/[A-Za-z0-9_-]+/(s|bridge\.txt|install\.sh|agent\.exe)$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    location ~ ^/bot/[A-Za-z0-9_-]+/?$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    # shared stats/agent
    location ~ ^/(ss|ba)/[a-fA-F0-9]+/?$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }
    # track
    location ~ ^/[A-Za-z0-9_-]+/track/?$ { include /etc/nginx/snippets/cfmd-onion-up.conf; }

    location / { return 404; }
}
NGX

rm -f /etc/nginx/sites-enabled/default
ln -sf /etc/nginx/sites-available/cfmd-onion-middle /etc/nginx/sites-enabled/cfmd-onion-middle
nginx -t
systemctl enable nginx
systemctl reload nginx

# Do not open 80/443. Leave SSH as-is.
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -qi 'Status: active'; then
  ufw deny 80/tcp >/dev/null 2>&1 || true
  ufw deny 443/tcp >/dev/null 2>&1 || true
fi

KEY_B64="$(base64 -w0 "$CONF_DIR/rev_id" 2>/dev/null || base64 "$CONF_DIR/rev_id" | tr -d '\n')"

cat > "$SHOW_FILE" <<EOF
# onions (no IPs). reprint: sudo bash $0 --show

EDGE_ONION_A=${ON_A}
EDGE_ONION_B=${ON_B}
REV_ONION=${ON_R}

# ── MAIN: WG, not reverse onion. Keys after install-wg-middle.sh
# scp install-wg-main.sh root@PANEL:/root/
# sudo bash /root/install-wg-main.sh --endpoint MIDDLE_IP:51820 --middle-pub PUB --main-key PRIV

# ── SCRIPT EDGE (upload install-onion-edge.sh) ──
# sudo bash /root/install-onion-edge.sh --role script --domain script.example --onion-a ${ON_A} --onion-b ${ON_B}

# ── FILE EDGE ──
# sudo bash /root/install-onion-edge.sh --role file --domain file.example --onion-a ${ON_A} --onion-b ${ON_B} --email you@mail

# ── DOMAIN BRIDGE fast (WG, no Tor) ──
# sudo bash install-wg-edge-peer.sh
# then run the printed command on the domain VPS
# DNS A of script/payload domains → that VPS IP
EOF
chmod 600 "$SHOW_FILE" "$CONF_DIR/rev_id"

echo ""
echo "════════════════════════════════════════════════════════════"
echo " middle ready — chain is onions only"
echo "════════════════════════════════════════════════════════════"
echo ""
echo "  A   ${ON_A}"
echo "  B   ${ON_B}"
echo "  REV ${ON_R}"
echo ""
echo "  next commands:  cat ${SHOW_FILE}"
echo "  tunnel up when main is installed (ss -lnt | grep 18081)"
echo ""
