#!/bin/bash
# Update mapper files on VPS. Run as root from deploy/: bash fix_all.sh
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$DIR/.." && pwd)"
MAP="/opt/mapper"
TOOLS="$ROOT/tools"

mkdir -p "$MAP/payloads"

if [ -d "$TOOLS" ]; then
  for f in mapper_server.py pe_core.py manual_mapper.py mapper_client.py validate_payload.py manifest.json; do
    if [ -f "$TOOLS/$f" ]; then
      cp -f "$TOOLS/$f" "$MAP/$f"
      echo "copied $f -> $MAP/$f"
    fi
  done
else
  decode() {
    python3 - <<PY
import base64, pathlib
raw = pathlib.Path("$1").read_text().strip()
pathlib.Path("$2").write_bytes(base64.standard_b64decode(raw))
print("written $2", pathlib.Path("$2").stat().st_size, "bytes")
PY
  }
  for f in mapper_server.py pe_core.py; do
    if [ -f "$DIR/${f%.py}.b64" ]; then
      decode "$DIR/${f%.py}.b64" "$MAP/$f"
    fi
  done
fi

python3 - <<'PY'
import sys
sys.path.insert(0, "/opt/mapper")
from pathlib import Path
from pe_core import pack_package, prepare_pe
pe = Path("/opt/mapper/payloads/Proliv4.exe")
if pe.exists():
    pack_package(prepare_pe(pe.read_bytes()))
    print("payload pack OK", pe)
else:
    print("WARN: no payloads/Proliv4.exe — skip pack test")
PY

systemctl restart mapper
sleep 1
curl -sf http://127.0.0.1:8765/health && echo " health OK"
KEY="$(systemctl show mapper -p Environment --value | tr ' ' '\n' | awk -F= '/MAPPER_API_KEY/{print $2}')"
if [ -n "$KEY" ]; then
  curl -sf -H "Authorization: Bearer $KEY" http://127.0.0.1:8765/api/v1/client/manual_mapper.py | head -c 20 >/dev/null
  echo "client module OK"
  curl -sf -H "Authorization: Bearer $KEY" -H "Accept-Encoding: gzip" \
    "http://127.0.0.1:8765/api/v1/sync?asset=main" -o /tmp/sync.bin
  echo "sync OK $(wc -c </tmp/sync.bin) bytes"
fi
echo DONE
