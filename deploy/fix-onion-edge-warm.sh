#!/bin/bash
# Keep a warm Tor circuit on script-edge AND file-edge.
#   curl -fsSL 'https://interseqf.com/deploy/fix-onion-edge-warm.sh' | sudo bash
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "root only"; exit 1; }

BASE="${CFMD_PANEL:-https://interseqf.com}"
curl -fsSL "${BASE}/deploy/cfmd-onion-fwd.py" -o /usr/local/sbin/cfmd-onion-fwd
chmod 755 /usr/local/sbin/cfmd-onion-fwd

if ! grep -q 'cfmd-onion-warm' /etc/tor/torrc 2>/dev/null; then
  cat >> /etc/tor/torrc <<'EOF'

# cfmd-onion-warm
KeepalivePeriod 30
MaxCircuitDirtiness 1800
DormantCanceledByStartup 1
EOF
  systemctl reload tor || systemctl restart tor
fi

systemctl restart cfmd-onion-fwd
sleep 2
systemctl is-active cfmd-onion-fwd
echo "warm fwd up. first command after ~20s idle still pays HS; next ones use a ready circuit."
