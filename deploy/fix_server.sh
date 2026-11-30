#!/bin/bash
# Run on VPS: bash fix_server.sh
set -e
B64="/root/mapper_server.b64"
OUT="/opt/mapper/mapper_server.py"
python3 - <<'PY'
import base64, pathlib
raw = pathlib.Path("/root/mapper_server.b64").read_text().strip()
pathlib.Path("/opt/mapper/mapper_server.py").write_bytes(base64.standard_b64decode(raw))
print("written", len(raw), "b64 chars")
PY
grep -q "api/v1/client" "$OUT"
echo "size:" $(wc -c < "$OUT")
systemctl restart mapper
sleep 1
curl -s -H "Authorization: Bearer test123" http://127.0.0.1:8765/api/v1/client/pe_core.py | head -1
echo
echo OK
