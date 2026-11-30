#!/bin/bash
# File-edge: no gzip, no cache, raw bytes. Run on grateful-day.
#   curl -fsSL 'https://interseqf.com/deploy/fix-onion-file-edge.sh' | sudo bash
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "root only"; exit 1; }

cat > /etc/nginx/snippets/cfmd-onion-edge-up.conf <<'EOF'
proxy_pass http://127.0.0.1:18080;
proxy_http_version 1.1;
proxy_set_header Host $host;
proxy_set_header X-Real-IP $cfmd_client_ip;
proxy_set_header X-CFMD-Client $cfmd_client_ip;
proxy_set_header CF-Connecting-IP $cfmd_client_ip;
proxy_set_header X-Forwarded-For $cfmd_client_ip;
proxy_set_header X-Forwarded-Proto $http_x_forwarded_proto;
proxy_set_header X-Forwarded-Host $host;
proxy_set_header Accept-Encoding "";
proxy_connect_timeout 8s;
proxy_read_timeout 120s;
proxy_send_timeout 120s;
proxy_buffering on;
proxy_request_buffering off;
proxy_max_temp_file_size 1024m;
proxy_cache off;
gzip off;
client_max_body_size 64m;
EOF

nginx -t
systemctl reload nginx
echo "ok. gzip/cache off. binaries stay MZ."
