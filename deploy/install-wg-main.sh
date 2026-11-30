#!/bin/bash
# Panel: reverse WireGuard to middle. Main initiates. SSH-over-onion выключаем.
#
#   sudo bash install-wg-main.sh --endpoint IP:51820 --middle-pub PUB --main-key PRIV
set -euo pipefail
END=""
MPUB=""
MKEY=""
LOCAL_PORT=80

log() { echo "[cfmd-wg-main] $*"; }
die() { echo "[cfmd-wg-main] ERROR: $*" >&2; exit 1; }

while [ $# -gt 0 ]; do
  case "$1" in
    --endpoint) END="${2:-}"; shift 2 ;;
    --middle-pub) MPUB="${2:-}"; shift 2 ;;
    --main-key) MKEY="${2:-}"; shift 2 ;;
    --local-port) LOCAL_PORT="${2:-}"; shift 2 ;;
    -h|--help)
      sed -n '2,6p' "$0" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) die "unknown: $1" ;;
  esac
done

[ "$(id -u)" -eq 0 ] || die "root"
[ -n "$END" ] || die "--endpoint"
[ -n "$MPUB" ] || die "--middle-pub"
[ -n "$MKEY" ] || die "--main-key"

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq wireguard wireguard-tools >/dev/null

mkdir -p /etc/wireguard
chmod 700 /etc/wireguard
printf '%s\n' "$MKEY" > /etc/wireguard/main.key
chmod 600 /etc/wireguard/main.key

cat > /etc/wireguard/wg-cfmd.conf <<EOF
[Interface]
Address = 10.88.0.2/24
PrivateKey = ${MKEY}

[Peer]
PublicKey = ${MPUB}
Endpoint = ${END}
AllowedIPs = 10.88.0.1/32
PersistentKeepalive = 15
EOF
chmod 600 /etc/wireguard/wg-cfmd.conf

systemctl enable wg-quick@wg-cfmd
systemctl restart wg-quick@wg-cfmd

# old reverse-onion SSH — off
systemctl disable --now cfmd-onion-rev 2>/dev/null || true

sleep 1
if ping -c 1 -W 2 10.88.0.1 >/dev/null 2>&1; then
  log "WG up  10.88.0.2 → 10.88.0.1"
else
  log "WG started, ping middle later (wg show)"
fi

echo ""
echo "  local :${LOCAL_PORT}  advertised as 10.88.0.2"
echo "  stop  systemctl stop cfmd-onion-rev  (already disabled)"
echo "  check wg show && ping -c1 10.88.0.1"
echo ""
