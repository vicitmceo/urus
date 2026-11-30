#!/bin/bash
# CHEAP VPS — dash onion + reverse SSH HS. IP панели не знает.
#   sudo bash /root/install-onion-dash-proxy.sh
#   sudo bash /root/install-onion-dash-proxy.sh --show
set -euo pipefail

SHOW=0
log() { echo "[cfmd-dash-proxy] $*"; }
die() { echo "[cfmd-dash-proxy] ERROR: $*" >&2; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --show) SHOW=1; shift ;;
    -h|--help)
      sed -n '2,6p' "$0" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) die "unknown: $1" ;;
  esac
done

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
apt-get install -y -qq tor nginx openssh-server >/dev/null

mkdir -p "$CONF" /etc/nginx/sites-available /etc/nginx/sites-enabled /etc/ssh/sshd_config.d
chmod 755 "$CONF"

if [ ! -f "$CONF/dash_rev_id" ]; then
  ssh-keygen -t ed25519 -f "$CONF/dash_rev_id" -N '' -C cfmd-dash-rev >/dev/null
fi
chmod 600 "$CONF/dash_rev_id"
chmod 644 "$CONF/dash_rev_id.pub"

if ! id cfmd-dash >/dev/null 2>&1; then
  useradd -r -s /usr/sbin/nologin -d /nonexistent cfmd-dash
fi

cat > /etc/ssh/sshd_config.d/cfmd-dash-rev.conf <<'EOF'
Match User cfmd-dash
    AllowTcpForwarding yes
    GatewayPorts no
    PermitTTY no
    X11Forwarding no
    AllowAgentForwarding no
    PasswordAuthentication no
    PubkeyAuthentication yes
    AuthorizedKeysFile /etc/cfmd-onion/dash_rev_id.pub
EOF
sshd -t
systemctl reload ssh || systemctl reload sshd || true

if ! grep -q 'cfmd-onion-dash-begin' /etc/tor/torrc 2>/dev/null; then
  cat >> /etc/tor/torrc <<'EOF'

# cfmd-onion-dash-begin
HiddenServiceDir /var/lib/tor/cfmd-dash
HiddenServicePort 80 127.0.0.1:18090
# cfmd-onion-dash-end
EOF
fi
if ! grep -q 'cfmd-onion-dash-rev-begin' /etc/tor/torrc 2>/dev/null; then
  cat >> /etc/tor/torrc <<'EOF'

# cfmd-onion-dash-rev-begin
HiddenServiceDir /var/lib/tor/cfmd-dash-rev
HiddenServicePort 22 127.0.0.1:22
# cfmd-onion-dash-rev-end
EOF
fi

systemctl enable tor
systemctl restart tor

log "waiting for .onion"
ON="" REV=""
for _ in $(seq 1 90); do
  [ -f /var/lib/tor/cfmd-dash/hostname ] && ON="$(tr -d '[:space:]' </var/lib/tor/cfmd-dash/hostname)"
  [ -f /var/lib/tor/cfmd-dash-rev/hostname ] && REV="$(tr -d '[:space:]' </var/lib/tor/cfmd-dash-rev/hostname)"
  if [ -n "$ON" ] && [ -n "$REV" ]; then
    break
  fi
  sleep 2
done
[ -n "$ON" ] && [ -n "$REV" ] || die "tor did not publish dash/rev hostnames (journalctl -u tor)"

printf '%s\n' "$ON" > "$CONF/dash.onion"
printf '%s\n' "$REV" > "$CONF/dash-rev.onion"
chmod 644 "$CONF/dash.onion" "$CONF/dash-rev.onion"

cat > /etc/nginx/sites-available/cfmd-onion-dash <<NGX
server {
    listen 127.0.0.1:18090;
    server_name ${ON};
    client_max_body_size 16m;

    location = / { return 302 /dashboard; }

    location ^~ /dashboard {
        proxy_pass http://127.0.0.1:18091;
        proxy_http_version 1.1;
        proxy_set_header Host ${ON};
        proxy_set_header X-Real-IP 127.0.0.1;
        proxy_set_header X-Forwarded-For 127.0.0.1;
        proxy_set_header X-Forwarded-Proto http;
        proxy_set_header X-Forwarded-Host ${ON};
        proxy_connect_timeout 8s;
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
if grep -RqsE 'listen\s+(\[::\]:)?80\b' /etc/nginx/sites-enabled/; then
  die "nginx still listens on :80"
fi
nginx -t
systemctl enable nginx
systemctl reload nginx

if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -qi 'Status: active'; then
  ufw deny 80/tcp >/dev/null 2>&1 || true
  ufw deny 443/tcp >/dev/null 2>&1 || true
fi

KEY_B64="$(base64 -w0 "$CONF/dash_rev_id" 2>/dev/null || base64 "$CONF/dash_rev_id" | tr -d '\n')"

cat > "$CONF/panel-next.sh" <<EOF
#!/bin/bash
# run on PANEL — upload install-onion-dash-rev.sh yourself
sudo bash /root/install-onion-dash-rev.sh \\
  --dash-onion ${ON} \\
  --rev-onion ${REV} \\
  --rev-key-b64 ${KEY_B64}
EOF
chmod 600 "$CONF/panel-next.sh"

cat > "$SHOW_FILE" <<EOF
DASH_ONION=${ON}
REV_ONION=${REV}
URL=http://${ON}/dashboard

# on PANEL (no IP of this box):
#   cat /etc/cfmd-onion/panel-next.sh
EOF
chmod 644 "$SHOW_FILE"

echo ""
echo "════════════════════════════════════════════════════════════"
echo " dash-proxy reverse-onion ready"
echo "════════════════════════════════════════════════════════════"
echo ""
echo "  dash  http://${ON}/dashboard"
echo "  rev   ${REV}"
echo "  next  cat /etc/cfmd-onion/panel-next.sh"
echo "  this box has NO panel IP"
echo ""
echo "  tunnel up when panel runs install-onion-dash-rev.sh"
echo "  ss -lnt | grep 18091"
echo ""
