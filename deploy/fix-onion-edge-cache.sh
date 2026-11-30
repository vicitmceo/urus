#!/bin/bash
# Edge: gzip + cache HIT. Run on script-edge (ful-fire).
#   curl -fsSL 'https://interseqf.com/deploy/fix-onion-edge-cache.sh' | sudo bash
set -euo pipefail
[ "$(id -u)" -eq 0 ] || { echo "root only"; exit 1; }

mkdir -p /var/cache/nginx/cfmd /etc/nginx/snippets
chown -R www-data:www-data /var/cache/nginx/cfmd

if ! grep -q 'proxy_cache_path /var/cache/nginx/cfmd' /etc/nginx/nginx.conf; then
  sed -i '/http\s*{/a\    proxy_cache_path /var/cache/nginx/cfmd levels=1:2 keys_zone=cfmd:32m max_size=512m inactive=2m use_temp_path=off;' /etc/nginx/nginx.conf
fi
if ! grep -q 'gzip_types' /etc/nginx/nginx.conf; then
  sed -i '/http\s*{/a\    gzip on;\n    gzip_min_length 256;\n    gzip_types application/javascript application/json text/plain text/css text/javascript;' /etc/nginx/nginx.conf
fi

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
proxy_connect_timeout 8s;
proxy_read_timeout 120s;
proxy_send_timeout 120s;
proxy_buffering on;
proxy_cache cfmd;
proxy_cache_methods GET HEAD;
proxy_cache_key $host$uri;
proxy_cache_valid 200 204 45s;
proxy_cache_lock on;
proxy_cache_bypass $arg_track $arg_event $arg_h $arg_n;
proxy_no_cache $arg_track $arg_event $arg_h $arg_n;
proxy_ignore_headers Cache-Control Expires Set-Cookie Vary;
proxy_hide_header Set-Cookie;
proxy_hide_header Pragma;
add_header X-Cache-Status $upstream_cache_status always;
client_max_body_size 64m;
gzip on;
gzip_types application/javascript text/javascript application/json text/plain;
EOF

nginx -t
systemctl reload nginx
echo "ok. check: curl -sI -H 'Host: imagedah.com' http://127.0.0.1/ebfbov3h1w/api | grep -i cache"
echo "first = MISS, second = HIT. HIT must be <100ms."
