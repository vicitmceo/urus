#!/bin/bash
# Fresh install on a dedicated VPS. Run as root from this directory, or:
#   bash install.sh [API_KEY] [PAYLOAD_KEY]
set -euo pipefail

API_KEY="${1:-$(openssl rand -hex 16)}"
PAYLOAD_KEY="${2:-$(openssl rand -hex 16)}"
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/.." && pwd)"
MAP="/opt/mapper"
TOOLS="$ROOT/tools"

echo "=== install ==="
apt-get update -qq
apt-get install -y python3 python3-pip python3-venv curl

echo "=== dirs ==="
mkdir -p "$MAP/payloads"

copy_if() {
  local src="$1" dest="$2"
  if [ -f "$src" ]; then
    cp -f "$src" "$dest"
    echo "copied $(basename "$src")"
  fi
}

copy_if "$TOOLS/mapper_server.py" "$MAP/mapper_server.py"
copy_if "$TOOLS/pe_core.py" "$MAP/pe_core.py"
copy_if "$TOOLS/manual_mapper.py" "$MAP/manual_mapper.py"
copy_if "$TOOLS/mapper_client.py" "$MAP/mapper_client.py"
copy_if "$TOOLS/manifest.json" "$MAP/manifest.json"
copy_if "$TOOLS/validate_payload.py" "$MAP/validate_payload.py"

for pe in "$TOOLS/Proliv4.exe" /tmp/Proliv4.exe "$ROOT/scripts/Proliv4.exe"; do
  if [ -f "$pe" ]; then
    cp -f "$pe" "$MAP/payloads/Proliv4.exe"
    echo "copied payload $(basename "$pe")"
    break
  fi
done

echo "=== deps ==="
pip3 install --break-system-packages pefile >/dev/null 2>&1 || pip3 install pefile

echo "=== manifest ==="
if [ ! -f "$MAP/manifest.json" ]; then
  cat > "$MAP/manifest.json" << 'EOF'
{
  "assets": {
    "main": { "file": "Proliv4.exe" }
  }
}
EOF
fi

if [ ! -f "$MAP/payloads/Proliv4.exe" ]; then
  echo "WARN: no payload at $MAP/payloads/Proliv4.exe — copy exe there then restart mapper"
fi

echo "=== pack test ==="
python3 - <<PY
import sys
sys.path.insert(0, "$MAP")
from pathlib import Path
from pe_core import pack_package, prepare_pe
pe = Path("$MAP/payloads/Proliv4.exe")
if pe.exists():
    pkg = prepare_pe(pe.read_bytes())
    pack_package(pkg)
    print("payload pack OK", pe.stat().st_size, "arch", pkg.arch.name)
else:
    print("skip pack test — no payload")
PY

echo "=== firewall ==="
ufw allow 8765/tcp >/dev/null 2>&1 || true

echo "=== systemd ==="
cat > /etc/systemd/system/mapper.service << EOF
[Unit]
Description=PE sync mapper server
After=network.target

[Service]
Type=simple
WorkingDirectory=$MAP
Environment=MAPPER_API_KEY=$API_KEY
Environment=MAPPER_PAYLOAD_KEY=$PAYLOAD_KEY
ExecStart=/usr/bin/python3 $MAP/mapper_server.py --dir $MAP/payloads --manifest $MAP/manifest.json --host 0.0.0.0 --port 8765
Restart=on-failure
RestartSec=3
StandardOutput=journal
StandardError=journal

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable mapper
systemctl restart mapper
sleep 1
systemctl --no-pager --full status mapper || true

echo ""
echo "=== KEYS (save these) ==="
echo "API_KEY=$API_KEY"
echo "PAYLOAD_KEY=$PAYLOAD_KEY"
echo ""
echo "=== local checks ==="
curl -sf http://127.0.0.1:8765/health && echo
curl -sf -H "Authorization: Bearer $API_KEY" http://127.0.0.1:8765/api/v1/client/manual_mapper.py | head -c 40 && echo " ..."
if [ -f "$MAP/payloads/Proliv4.exe" ]; then
  curl -sf -H "Authorization: Bearer $API_KEY" -H "Accept-Encoding: gzip" \
    "http://127.0.0.1:8765/api/v1/sync?asset=main" -o /tmp/sync.bin
  echo "sync OK $(wc -c </tmp/sync.bin) bytes"
fi
IP4="$(curl -4 -sf ifconfig.me || curl -4 -sf icanhazip.com || hostname -I | awk '{for(i=1;i<=NF;i++) if($i !~ /:/) {print $i; exit}}')"
IP6="$(curl -6 -sf ifconfig.me 2>/dev/null || true)"
echo ""
echo "Windows client (use IPv4 HOST, not IPv6):"
echo "  HOST=$IP4"
echo "  API_KEY=$API_KEY"
echo "  PAYLOAD_KEY=$PAYLOAD_KEY"
if [ -n "$IP6" ]; then
  echo "  (ignore IPv6: $IP6)"
fi
echo "  python mapper_client.py"
echo "DONE"
