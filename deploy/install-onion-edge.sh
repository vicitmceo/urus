#!/bin/bash
# Edge VPS — публичный HTTPS/CF. На диске только .onion, не IP middle.
# Hit: nginx cache. Miss: Tor → A.onion, иначе B.onion.
#
#   curl -fsSL 'https://PANEL/deploy/install-onion-edge.sh' | sudo bash -s -- \
#     --role script --domain script.example --onion-a A.onion --onion-b B.onion
#   curl -fsSL 'https://PANEL/deploy/install-onion-edge.sh' | sudo bash -s -- \
#     --role file --domain file.example --onion-a A.onion --onion-b B.onion --email you@mail
set -euo pipefail

ROLE=""
DOMAIN=""
ON_A=""
ON_B=""
EMAIL=""
SSL="auto"

usage() { sed -n '2,10p' "$0" | sed 's/^# \{0,1\}//'; }

log() { echo "[cfmd-onion-edge] $*"; }
die() { echo "[cfmd-onion-edge] ERROR: $*" >&2; exit 1; }

norm_host() {
  local d
  d="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | sed 's~^https\?://~~; s~/.*~~; s/:.*//' | tr -d '[:space:]')"
  printf '%s' "$d" | grep -Eq '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$' || return 1
  printf '%s' "$d"
}

norm_onion() {
  local o
  o="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')"
  printf '%s' "$o" | grep -Eq '^[a-z2-7]{16,56}\.onion$' || return 1
  printf '%s' "$o"
}

while [ $# -gt 0 ]; do
  case "$1" in
    --role) ROLE="${2:-}"; shift 2 ;;
    --domain) DOMAIN="$(norm_host "${2:-}")" || die "bad --domain"; shift 2 ;;
    --onion-a) ON_A="$(norm_onion "${2:-}")" || die "bad --onion-a"; shift 2 ;;
    --onion-b) ON_B="$(norm_onion "${2:-}")" || die "bad --onion-b"; shift 2 ;;
    --email) EMAIL="${2:-}"; shift 2 ;;
    --no-ssl) SSL="no"; shift ;;
    -h|--help) usage; exit 0 ;;
    *) die "unknown: $1" ;;
  esac
done

[ "$(id -u)" -eq 0 ] || die "run as root"
[ "$ROLE" = "script" ] || [ "$ROLE" = "file" ] || die "--role script|file"
[ -n "$DOMAIN" ] || die "--domain"
[ -n "$ON_A" ] || die "--onion-a from middle --show"

if [ "$SSL" = "auto" ]; then
  if [ "$ROLE" = "file" ] || [ -n "$EMAIL" ]; then
    SSL="yes"
  else
    SSL="no"
  fi
fi

export DEBIAN_FRONTEND=noninteractive
log "packages"
apt-get update -qq
apt-get install -y -qq tor nginx curl ca-certificates python3 >/dev/null

CONF_DIR=/etc/cfmd-onion
mkdir -p "$CONF_DIR" /var/cache/nginx/cfmd
chown -R www-data:www-data /var/cache/nginx/cfmd

printf '%s\n' "$ON_A" > "$CONF_DIR/edge-a.onion"
printf '%s\n' "$ON_B" > "$CONF_DIR/edge-b.onion"
printf '%s\n' "$ROLE" > "$CONF_DIR/role"
printf '%s\n' "$DOMAIN" > "$CONF_DIR/domain"
chmod 755 "$CONF_DIR"
chmod 644 "$CONF_DIR/edge-a.onion" "$CONF_DIR/role" "$CONF_DIR/domain"
[ -n "$ON_B" ] && chmod 644 "$CONF_DIR/edge-b.onion"

if ! grep -q 'cfmd-onion-edge-begin' /etc/tor/torrc 2>/dev/null; then
  cat >> /etc/tor/torrc <<'EOF'

# cfmd-onion-edge-begin
SocksPort 127.0.0.1:9050
# cfmd-onion-edge-end
EOF
fi
systemctl enable tor
systemctl restart tor

cat > /usr/local/sbin/cfmd-onion-fwd <<'PY'
#!/usr/bin/env python3
import os, select, socket, struct, sys, threading

SOCKS = ("127.0.0.1", 9050)
LISTEN = ("127.0.0.1", 18080)
DST_PORT = 80


def onions():
    out = []
    for p in ("/etc/cfmd-onion/edge-a.onion", "/etc/cfmd-onion/edge-b.onion"):
        try:
            h = open(p, encoding="ascii").read().strip().lower()
        except OSError:
            continue
        if h.endswith(".onion"):
            out.append(h)
    return out


def socks_connect(host: str) -> socket.socket:
    s = socket.create_connection(SOCKS, 8)
    s.settimeout(25)
    s.sendall(b"\x05\x01\x00")
    auth = s.recv(2)
    if auth != b"\x05\x00":
        s.close()
        raise OSError("socks auth")
    hb = host.encode("ascii")
    req = b"\x05\x01\x00\x03" + bytes([len(hb)]) + hb + struct.pack("!H", DST_PORT)
    s.sendall(req)
    hdr = s.recv(4)
    if len(hdr) < 4 or hdr[1] != 0:
        s.close()
        raise OSError("socks dest")
    atyp = hdr[3]
    if atyp == 1:
        s.recv(6)
    elif atyp == 4:
        s.recv(18)
    elif atyp == 3:
        n = s.recv(1)
        if not n:
            s.close()
            raise OSError("socks addr")
        s.recv(n[0] + 2)
    else:
        s.close()
        raise OSError("socks atyp")
    s.settimeout(None)
    return s


def pipe(a: socket.socket, b: socket.socket) -> None:
    try:
        while True:
            r, _, _ = select.select([a, b], [], [], 120)
            if not r:
                break
            for src in r:
                dst = b if src is a else a
                data = src.recv(65536)
                if not data:
                    return
                dst.sendall(data)
    except OSError:
        pass
    finally:
        try:
            a.close()
        except OSError:
            pass
        try:
            b.close()
        except OSError:
            pass


def handle(cs: socket.socket) -> None:
    up = None
    last = None
    for host in onions():
        try:
            up = socks_connect(host)
            break
        except OSError as e:
            last = e
            continue
    if up is None:
        try:
            cs.close()
        except OSError:
            pass
        if last:
            print("fwd fail", last, file=sys.stderr)
        return
    pipe(cs, up)


def main() -> None:
    if not onions():
        print("no onions in /etc/cfmd-onion", file=sys.stderr)
        sys.exit(1)
    ls = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    ls.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    ls.bind(LISTEN)
    ls.listen(128)
    print("listen", LISTEN, "via", onions(), flush=True)
    while True:
        cs, _ = ls.accept()
        t = threading.Thread(target=handle, args=(cs,), daemon=True)
        t.start()


if __name__ == "__main__":
    os.chdir("/")
    main()
PY
chmod 755 /usr/local/sbin/cfmd-onion-fwd

cat > /etc/systemd/system/cfmd-onion-fwd.service <<'EOF'
[Unit]
Description=CFMD onion edge forwarder
After=network.target tor.service
Wants=tor.service

[Service]
Type=simple
ExecStart=/usr/bin/python3 /usr/local/sbin/cfmd-onion-fwd
Restart=always
RestartSec=2
User=www-data
Group=www-data
NoNewPrivileges=yes

[Install]
WantedBy=multi-user.target
EOF

if ! grep -q 'proxy_cache_path /var/cache/nginx/cfmd' /etc/nginx/nginx.conf; then
  sed -i '/http\s*{/a\    proxy_cache_path /var/cache/nginx/cfmd levels=1:2 keys_zone=cfmd:32m max_size=512m inactive=2m use_temp_path=off;' /etc/nginx/nginx.conf
fi
if ! grep -qE '^\s*server_names_hash_bucket_size' /etc/nginx/nginx.conf; then
  sed -i '/http\s*{/a\    server_names_hash_bucket_size 128;' /etc/nginx/nginx.conf
fi
if ! grep -q 'map \$http_x_forwarded_proto \$cfmd_proto' /etc/nginx/nginx.conf; then
  sed -i '/http\s*{/a\    map $http_x_forwarded_proto $cfmd_proto { default $http_x_forwarded_proto; "" $scheme; }' /etc/nginx/nginx.conf
fi
if ! grep -q 'map \$http_cf_connecting_ip \$cfmd_cf_ip' /etc/nginx/nginx.conf; then
  sed -i '/http\s*{/a\    map $http_cf_connecting_ip $cfmd_cf_ip { default $http_cf_connecting_ip; "" $http_true_client_ip; }\n    map $cfmd_cf_ip $cfmd_client_ip { default $cfmd_cf_ip; "" $remote_addr; }' /etc/nginx/nginx.conf
fi

CACHE_SEC=20
if [ "$ROLE" = "file" ]; then
  CACHE_SEC=30
fi

mkdir -p /etc/nginx/snippets
cat > /etc/nginx/snippets/cfmd-onion-edge-up.conf <<EOF
proxy_pass http://127.0.0.1:18080;
proxy_http_version 1.1;
proxy_set_header Host \$host;
proxy_set_header X-Real-IP \$cfmd_client_ip;
proxy_set_header X-CFMD-Client \$cfmd_client_ip;
proxy_set_header CF-Connecting-IP \$cfmd_client_ip;
proxy_set_header X-Forwarded-For \$cfmd_client_ip;
proxy_set_header X-Forwarded-Proto \$cfmd_proto;
proxy_set_header X-Forwarded-Host \$host;
proxy_connect_timeout 8s;
proxy_read_timeout 120s;
proxy_send_timeout 120s;
proxy_buffering on;
proxy_cache cfmd;
proxy_cache_methods GET HEAD;
proxy_cache_key \$host\$uri;
proxy_cache_valid 200 204 ${CACHE_SEC}s;
proxy_cache_lock on;
proxy_cache_bypass \$arg_track \$arg_event \$arg_h \$arg_n;
proxy_no_cache \$arg_track \$arg_event \$arg_h \$arg_n;
proxy_ignore_headers Cache-Control Expires Set-Cookie;
proxy_hide_header Set-Cookie;
client_max_body_size 64m;
EOF

if [ "$ROLE" = "file" ]; then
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
fi

if [ "$ROLE" = "script" ]; then
  LOCS=$(cat <<'LOC'
    location ~ ^/[A-Za-z0-9_-]+/api(\.js)?/?$ { include /etc/nginx/snippets/cfmd-onion-edge-up.conf; }
    location ~ ^/[A-Za-z0-9_-]+/click/?$ { include /etc/nginx/snippets/cfmd-onion-edge-up.conf; }
LOC
)
else
  LOCS=$(cat <<'LOC'
    location ~ ^/(hex|security|x)/ { include /etc/nginx/snippets/cfmd-onion-edge-up.conf; }
    location ~ "^/[A-Za-z0-9_-]+/[a-fA-F0-9]{6,16}/?$" { include /etc/nginx/snippets/cfmd-onion-edge-up.conf; }
    location ~ ^/[A-Za-z0-9_-]+/(l|b|cmd)/?$ { include /etc/nginx/snippets/cfmd-onion-edge-up.conf; }
    location ~ ^/(l|b|cmd|p|hz|sz|ur)/?$ { include /etc/nginx/snippets/cfmd-onion-edge-up.conf; }
    location ~ "^/d/[A-Za-z0-9]{4,16}/?$" { include /etc/nginx/snippets/cfmd-onion-edge-up.conf; }
    location ~ ^/[A-Za-z0-9_-]+/url { include /etc/nginx/snippets/cfmd-onion-edge-up.conf; }
LOC
)
fi

cat > /etc/nginx/sites-available/cfmd-onion-edge <<EOF
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;
    default_type text/plain;
    location = /cfmd-edge-health { return 200 'edge ${ROLE}\\n'; }
    location / { return 404; }
}

server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};

    location = /cfmd-edge-health {
        default_type text/plain;
        return 200 'edge ${ROLE} ${DOMAIN}\\n';
    }

${LOCS}

    location / { return 404; }
}
EOF

rm -f /etc/nginx/sites-enabled/default
ln -sf /etc/nginx/sites-available/cfmd-onion-edge /etc/nginx/sites-enabled/cfmd-onion-edge
nginx -t

systemctl daemon-reload
systemctl enable --now cfmd-onion-fwd
systemctl enable nginx
systemctl reload nginx

if [ "$SSL" = "yes" ]; then
  log "certbot ${DOMAIN}"
  apt-get install -y -qq certbot python3-certbot-nginx >/dev/null
  REDIR="--redirect"
  [ "$ROLE" = "script" ] && REDIR="--no-redirect"
  if [ -n "$EMAIL" ]; then
    certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" "$REDIR" \
      || log "WARN: certbot failed — DNS A must point here"
  else
    certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email "$REDIR" \
      || log "WARN: certbot failed — DNS A must point here"
  fi
fi

if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -qi 'Status: active'; then
  ufw allow 80/tcp >/dev/null 2>&1 || true
  ufw allow 443/tcp >/dev/null 2>&1 || true
fi

log "waiting tor bootstrap"
ok=0
for _ in $(seq 1 30); do
  if curl -sf --max-time 4 --socks5-hostname 127.0.0.1:9050 "http://${ON_A}/cfmd-middle-health" >/dev/null 2>&1; then
    ok=1
    break
  fi
  sleep 2
done
if [ "$ok" != 1 ]; then
  log "WARN: middle onion not reachable yet (main reverse may be down — that is ok)"
fi

echo ""
echo "════════════════════════════════════════════════════════════"
echo " edge ${ROLE} ready"
echo "════════════════════════════════════════════════════════════"
echo ""
echo "  domain  ${DOMAIN}"
echo "  A       ${ON_A}"
echo "  B       ${ON_B:-"(none)"}"
echo "  cache   ${CACHE_SEC}s GET"
if [ "$ROLE" = "script" ]; then
  echo "  CF: orange cloud, SSL Full. Origin = this VPS. --no-ssl = HTTP :80"
  echo "  blob / F[] / pluginChainHost = ${DOMAIN}"
else
  echo "  no CF WAF. grey cloud or raw DNS. TRACK / hex / download = ${DOMAIN}"
fi
echo "  health  http://${DOMAIN}/cfmd-edge-health"
echo ""
