#!/bin/bash
# Edge: pass the visitor IP in headers (CF-Connecting-IP → X-CFMD-Client).
#   sudo bash fix-client-ip-edge.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "root only"; exit 1; }

if ! grep -q 'map $http_cf_connecting_ip $cfmd_cf_ip' /etc/nginx/nginx.conf; then
  sed -i '/http\s*{/a\    map $http_cf_connecting_ip $cfmd_cf_ip { default $http_cf_connecting_ip; "" $http_true_client_ip; }\n    map $cfmd_cf_ip $cfmd_client_ip { default $cfmd_cf_ip; "" $remote_addr; }' /etc/nginx/nginx.conf
fi

SNIP=/etc/nginx/snippets/cfmd-onion-edge-up.conf
[ -f "$SNIP" ] || { echo "no $SNIP"; exit 1; }

python3 - <<'PY'
from pathlib import Path
p = Path("/etc/nginx/snippets/cfmd-onion-edge-up.conf")
t = p.read_text()
repl = [
    ("proxy_set_header X-Real-IP $remote_addr;",
     "proxy_set_header X-Real-IP $cfmd_client_ip;"),
    ("proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;",
     "proxy_set_header X-CFMD-Client $cfmd_client_ip;\nproxy_set_header CF-Connecting-IP $cfmd_client_ip;\nproxy_set_header X-Forwarded-For $cfmd_client_ip;"),
]
for a, b in repl:
    if a in t:
        t = t.replace(a, b)
if "X-CFMD-Client" not in t:
    t = t.replace(
        "proxy_set_header Host $host;",
        "proxy_set_header Host $host;\nproxy_set_header X-CFMD-Client $cfmd_client_ip;\nproxy_set_header CF-Connecting-IP $cfmd_client_ip;",
    )
p.write_text(t)
print("patched", p)
PY

nginx -t
systemctl reload nginx
echo "ok. edge now sends X-CFMD-Client / CF-Connecting-IP / X-Real-IP = visitor"
