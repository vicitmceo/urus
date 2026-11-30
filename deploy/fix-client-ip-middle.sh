#!/bin/bash
# Middle: forward client-IP headers as-is (do not append 127.0.0.1 / WG).
#   sudo bash fix-client-ip-middle.sh
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "root only"; exit 1; }

SNIP=/etc/nginx/snippets/cfmd-onion-up.conf
[ -f "$SNIP" ] || { echo "no $SNIP"; exit 1; }

python3 - <<'PY'
from pathlib import Path
p = Path("/etc/nginx/snippets/cfmd-onion-up.conf")
t = p.read_text()
t = t.replace(
    "proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;",
    "proxy_set_header X-CFMD-Client $http_x_cfmd_client;\nproxy_set_header CF-Connecting-IP $http_cf_connecting_ip;\nproxy_set_header True-Client-IP $http_true_client_ip;\nproxy_set_header X-Forwarded-For $http_x_forwarded_for;",
)
if "X-CFMD-Client" not in t:
    t = t.replace(
        "proxy_set_header X-Real-IP $http_x_real_ip;",
        "proxy_set_header X-Real-IP $http_x_real_ip;\nproxy_set_header X-CFMD-Client $http_x_cfmd_client;\nproxy_set_header CF-Connecting-IP $http_cf_connecting_ip;",
    )
p.write_text(t)
print("patched", p)
PY

nginx -t
systemctl reload nginx
echo "ok. middle forwards X-CFMD-Client / CF-Connecting-IP / X-Real-IP / XFF"
