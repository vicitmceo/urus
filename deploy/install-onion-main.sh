#!/bin/bash
# Panel box — reverse onion. Сама выходит на REV.onion. Нет IP middle в конфиге.
# Сначала поставь middle, потом сюда ключ из middle --show.
#
#   curl -fsSL 'https://PANEL/deploy/install-onion-main.sh' | sudo bash -s -- \
#     --rev-onion REV.onion --rev-key-b64 '...'
#   sudo bash install-onion-main.sh --rev-onion REV.onion --rev-key-file /root/rev_id
set -euo pipefail

REV=""
KEY_B64=""
KEY_FILE=""
LOCAL_PORT=80

log() { echo "[cfmd-onion-main] $*"; }
die() { echo "[cfmd-onion-main] ERROR: $*" >&2; exit 1; }

norm_onion() {
  local o
  o="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')"
  printf '%s' "$o" | grep -Eq '^[a-z2-7]{16,56}\.onion$' || return 1
  printf '%s' "$o"
}

while [ $# -gt 0 ]; do
  case "$1" in
    --rev-onion) REV="$(norm_onion "${2:-}")" || die "bad --rev-onion"; shift 2 ;;
    --rev-key-b64) KEY_B64="${2:-}"; shift 2 ;;
    --rev-key-file) KEY_FILE="${2:-}"; shift 2 ;;
    --local-port) LOCAL_PORT="${2:-}"; shift 2 ;;
    -h|--help)
      sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) die "unknown: $1" ;;
  esac
done

[ "$(id -u)" -eq 0 ] || die "run as root"
[ -n "$REV" ] || die "--rev-onion from middle --show"
printf '%s' "$LOCAL_PORT" | grep -Eq '^[0-9]+$' || die "bad --local-port"

CONF_DIR=/etc/cfmd-onion
mkdir -p "$CONF_DIR"
chmod 700 "$CONF_DIR"

if [ -n "$KEY_FILE" ]; then
  [ -f "$KEY_FILE" ] || die "no key file: $KEY_FILE"
  cp -f "$KEY_FILE" "$CONF_DIR/rev_id"
elif [ -n "$KEY_B64" ]; then
  printf '%s' "$KEY_B64" | base64 -d > "$CONF_DIR/rev_id"
elif [ -f "$CONF_DIR/rev_id" ]; then
  log "using existing $CONF_DIR/rev_id"
else
  die "pass --rev-key-b64 or --rev-key-file"
fi
chmod 600 "$CONF_DIR/rev_id"
printf '%s\n' "$REV" > "$CONF_DIR/rev.onion"

# private key must start with OpenSSH header
head -1 "$CONF_DIR/rev_id" | grep -q 'BEGIN OPENSSH PRIVATE KEY\|BEGIN .* PRIVATE KEY' \
  || die "rev key is not an OpenSSH private key (check base64)"

export DEBIAN_FRONTEND=noninteractive
log "packages"
apt-get update -qq
apt-get install -y -qq tor autossh openssh-client netcat-openbsd >/dev/null

if ! grep -q 'cfmd-onion-main-begin' /etc/tor/torrc 2>/dev/null; then
  cat >> /etc/tor/torrc <<'EOF'

# cfmd-onion-main-begin
SocksPort 127.0.0.1:9050
# cfmd-onion-main-end
EOF
fi
systemctl enable tor
systemctl restart tor

cat > /etc/cfmd-onion/ssh-config <<EOF
Host cfmd-middle
    HostName ${REV}
    User cfmd-rev
    Port 22
    IdentityFile /etc/cfmd-onion/rev_id
    IdentitiesOnly yes
    ProxyCommand /usr/bin/nc -X 5 -x 127.0.0.1:9050 %h %p
    ServerAliveInterval 20
    ServerAliveCountMax 3
    ExitOnForwardFailure yes
    StrictHostKeyChecking accept-new
    UserKnownHostsFile /etc/cfmd-onion/known_hosts
EOF
chmod 600 /etc/cfmd-onion/ssh-config

cat > /etc/systemd/system/cfmd-onion-rev.service <<EOF
[Unit]
Description=CFMD reverse onion to middle
After=network-online.target tor.service
Wants=tor.service
StartLimitIntervalSec=0

[Service]
Type=simple
Environment=AUTOSSH_GATETIME=0
Environment=AUTOSSH_PORT=0
ExecStartPre=/bin/sleep 3
ExecStart=/usr/bin/autossh -M 0 -N -F /etc/cfmd-onion/ssh-config -R 127.0.0.1:18081:127.0.0.1:${LOCAL_PORT} cfmd-middle
Restart=always
RestartSec=5
NoNewPrivileges=yes

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable --now cfmd-onion-rev

log "waiting tor + reverse"
ok=0
for _ in $(seq 1 40); do
  if systemctl is-active --quiet cfmd-onion-rev && journalctl -u cfmd-onion-rev -n 20 --no-pager 2>/dev/null | grep -qiE 'forwarding|entered running|started'; then
    ok=1
    break
  fi
  sleep 3
done

echo ""
echo "════════════════════════════════════════════════════════════"
echo " main reverse onion"
echo "════════════════════════════════════════════════════════════"
echo ""
echo "  REV   ${REV}"
echo "  local 127.0.0.1:${LOCAL_PORT}  →  middle 127.0.0.1:18081"
echo "  logs  journalctl -u cfmd-onion-rev -f"
echo "  status $(systemctl is-active cfmd-onion-rev)"
echo ""
echo "  Panel 80/443 не трогал. Цепочка: edge → onion → middle → этот туннель."
echo ""
if [ "$ok" != 1 ]; then
  echo "  WARN: сервис ещё поднимается. Если error — ключ/onion с middle --show."
  echo ""
fi
