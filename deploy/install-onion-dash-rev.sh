#!/bin/bash
# PANEL — reverse onion to dash-proxy. No proxy IP in config.
#   sudo bash /root/install-onion-dash-rev.sh --dash-onion D.onion --rev-onion R.onion --rev-key-b64 '...'
set -euo pipefail

DASH=""
REV=""
KEY_B64=""
KEY_FILE=""
LOCAL_PORT=80

log() { echo "[cfmd-dash-rev] $*"; }
die() { echo "[cfmd-dash-rev] ERROR: $*" >&2; exit 1; }

norm_onion() {
  local o
  o="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')"
  printf '%s' "$o" | grep -Eq '^[a-z2-7]{16,56}\.onion$' || return 1
  printf '%s' "$o"
}

while [ $# -gt 0 ]; do
  case "$1" in
    --dash-onion) DASH="$(norm_onion "${2:-}")" || die "bad --dash-onion"; shift 2 ;;
    --rev-onion) REV="$(norm_onion "${2:-}")" || die "bad --rev-onion"; shift 2 ;;
    --rev-key-b64) KEY_B64="${2:-}"; shift 2 ;;
    --rev-key-file) KEY_FILE="${2:-}"; shift 2 ;;
    --local-port) LOCAL_PORT="${2:-}"; shift 2 ;;
    -h|--help)
      sed -n '2,6p' "$0" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) die "unknown: $1" ;;
  esac
done

[ "$(id -u)" -eq 0 ] || die "root"
[ -n "$DASH" ] || die "--dash-onion from proxy --show"
[ -n "$REV" ] || die "--rev-onion from proxy --show"
printf '%s' "$LOCAL_PORT" | grep -Eq '^[0-9]+$' || die "bad --local-port"

CONF=/etc/cfmd-onion
mkdir -p "$CONF" /var/www/html/storage
chmod 700 "$CONF"

if [ -n "$KEY_FILE" ]; then
  [ -f "$KEY_FILE" ] || die "no key file"
  cp -f "$KEY_FILE" "$CONF/dash_rev_id"
elif [ -n "$KEY_B64" ]; then
  printf '%s' "$KEY_B64" | base64 -d > "$CONF/dash_rev_id"
elif [ -f "$CONF/dash_rev_id" ]; then
  log "using existing $CONF/dash_rev_id"
else
  die "pass --rev-key-b64 or --rev-key-file"
fi
chmod 600 "$CONF/dash_rev_id"
head -1 "$CONF/dash_rev_id" | grep -q 'BEGIN OPENSSH PRIVATE KEY\|BEGIN .* PRIVATE KEY' \
  || die "dash rev key is not OpenSSH private"

printf '%s\n' "$DASH" > "$CONF/dash.onion"
printf '%s\n' "$REV" > "$CONF/dash-rev.onion"
printf '%s\n' "$DASH" > /var/www/html/storage/dash.onion
printf '%s\n' '127.0.0.1' > "$CONF/dash-proxy.ips"
printf '%s\n' '127.0.0.1' > /var/www/html/storage/dash-proxy.ips
chmod 644 "$CONF/dash.onion" "$CONF/dash-rev.onion" "$CONF/dash-proxy.ips"
chown www-data:www-data /var/www/html/storage/dash.onion /var/www/html/storage/dash-proxy.ips 2>/dev/null || true

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq tor autossh openssh-client netcat-openbsd >/dev/null

if ! grep -qE '^SocksPort[[:space:]]+127\.0\.0\.1:9050' /etc/tor/torrc 2>/dev/null; then
  cat >> /etc/tor/torrc <<'EOF'

# cfmd-onion-dash-rev-client-begin
SocksPort 127.0.0.1:9050
# cfmd-onion-dash-rev-client-end
EOF
fi
systemctl enable tor
systemctl reset-failed tor@default 2>/dev/null || true
systemctl restart tor@default || systemctl restart tor
# wait until socks is actually up (tor.service master can be active while tor@default is dead)
for _ in $(seq 1 20); do
  ss -lnt | grep -q '127.0.0.1:9050' && break
  sleep 1
done
ss -lnt | grep -q '127.0.0.1:9050' || die "tor socks 9050 not listening (systemctl status tor@default)"

cat > "$CONF/ssh-dash.conf" <<EOF
Host cfmd-dash-proxy
    HostName ${REV}
    User cfmd-dash
    Port 22
    IdentityFile /etc/cfmd-onion/dash_rev_id
    IdentitiesOnly yes
    ProxyCommand /usr/bin/nc -X 5 -x 127.0.0.1:9050 %h %p
    ServerAliveInterval 20
    ServerAliveCountMax 3
    ExitOnForwardFailure yes
    StrictHostKeyChecking accept-new
    UserKnownHostsFile /etc/cfmd-onion/dash_known_hosts
EOF
chmod 600 "$CONF/ssh-dash.conf"

# separate from old cfmd-onion-rev (middle). that one stays off if you use WG.
cat > /etc/systemd/system/cfmd-onion-dash-rev.service <<EOF
[Unit]
Description=CFMD reverse onion to dash-proxy
After=network-online.target tor.service
Wants=tor.service
StartLimitIntervalSec=0

[Service]
Type=simple
Environment=AUTOSSH_GATETIME=0
Environment=AUTOSSH_PORT=0
ExecStartPre=/bin/sleep 3
ExecStart=/usr/bin/autossh -M 0 -N -F /etc/cfmd-onion/ssh-dash.conf -R 127.0.0.1:18091:127.0.0.1:${LOCAL_PORT} cfmd-dash-proxy
Restart=always
RestartSec=5
NoNewPrivileges=yes

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now cfmd-onion-dash-rev

log "waiting reverse"
ok=0
for _ in $(seq 1 40); do
  if systemctl is-active --quiet cfmd-onion-dash-rev; then
    ok=1
    break
  fi
  sleep 3
done

echo ""
echo "  dash   http://${DASH}/dashboard"
echo "  rev    ${REV}"
echo "  local  :${LOCAL_PORT} → proxy 127.0.0.1:18091"
echo "  unit   $(systemctl is-active cfmd-onion-dash-rev)"
echo "  logs   journalctl -u cfmd-onion-dash-rev -f"
echo ""
if [ "$ok" != 1 ]; then
  echo "  WARN: service still starting. key/onion from proxy panel-next.sh"
  echo ""
fi
