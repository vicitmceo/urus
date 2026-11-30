#!/bin/bash
# Ubuntu VPS → self-host C2 for CFMD bots.
# Nginx reverse-proxies /bot/* to the panel. Agents talk to THIS server;
# the panel still shows them (jobs, explorer, screen).
#
# Usage:
#   curl -fsSL 'https://PANEL/bot/PATH/install.sh?k=TOKEN' | sudo bash
#   sudo bash install-bot-bridge.sh --upstream https://panel.example.com --path POOL_PATH [--domain bridge.example.com] [--email you@mail.com]
#
# Optional: --domain + --email → Let's Encrypt HTTPS on this VPS.
set -euo pipefail

UPSTREAM=""
ORIGIN=""
BOT_PATH=""
DOMAIN=""
EMAIL=""
SSL="auto"
ALL_BOTS=1
CLAIM_URL=""
CLAIM_TOKEN=""

usage() {
  sed -n '2,12p' "$0" | sed 's/^# \{0,1\}//'
  echo ""
  echo "Options:"
  echo "  --upstream URL   Public bridge host (Host header / install URL)"
  echo "  --origin URL     Direct panel origin for proxy_pass (http://IP, skips Cloudflare)"
  echo "  --path ID        stream_path from the Bots tab"
  echo "  --domain HOST    Domain of this VPS (certbot HTTPS; empty = IP:80)"
  echo "  --email ADDR     Let's Encrypt email (needed with --domain)"
  echo "  --claim-url URL  Panel auto-register URL (baked into panel install.sh)"
  echo "  --claim-token T  Secret sent as X-Cfmd-Bridge (baked into panel install.sh)"
  echo "  --no-ssl         HTTP :80 only"
  echo "  --pool-only      Proxy only /bot/PATH/* (default: all of /bot/)"
  echo "  -h, --help       This help"
}

log() { echo "[cfmd-bridge] $*"; }
die() { echo "[cfmd-bridge] ERROR: $*" >&2; exit 1; }
is_tty() { [ -t 0 ] && [ -t 1 ]; }

while [ $# -gt 0 ]; do
  case "$1" in
    --upstream) UPSTREAM="${2:-}"; shift 2 ;;
    --origin) ORIGIN="${2:-}"; shift 2 ;;
    --path) BOT_PATH="${2:-}"; shift 2 ;;
    --domain) DOMAIN="${2:-}"; shift 2 ;;
    --email) EMAIL="${2:-}"; shift 2 ;;
    --claim-url) CLAIM_URL="${2:-}"; shift 2 ;;
    --claim-token) CLAIM_TOKEN="${2:-}"; shift 2 ;;
    --no-ssl) SSL="no"; shift ;;
    --pool-only) ALL_BOTS=0; shift ;;
    -h|--help) usage; exit 0 ;;
    *) die "Unknown arg: $1 (use --help)" ;;
  esac
done

if [ "$(id -u)" -ne 0 ]; then
  die "Run as root: sudo bash $0 ..."
fi

if [ -z "$UPSTREAM" ]; then
  if is_tty; then
    read -r -p "Upstream panel URL (https://…): " UPSTREAM
  else
    die "Missing --upstream (use the command from the Bots tab)"
  fi
fi
if [ -z "$BOT_PATH" ]; then
  if is_tty; then
    read -r -p "Bot pool path from dashboard (/bot/…): " BOT_PATH
  else
    die "Missing --path"
  fi
fi
BOT_PATH="${BOT_PATH#/bot/}"
BOT_PATH="${BOT_PATH%%/*}"
BOT_PATH="$(echo "$BOT_PATH" | tr -cd 'a-zA-Z0-9_-')"
[ -n "$BOT_PATH" ] || die "Invalid --path"

UPSTREAM="${UPSTREAM%/}"
[[ "$UPSTREAM" =~ ^https?:// ]] || die "Upstream must start with http:// or https://"
CLAIM_TOKEN="$(echo "${CLAIM_TOKEN:-}" | tr -cd 'a-fA-F0-9')"

UP_HOST="${UPSTREAM#*://}"
UP_HOST="${UP_HOST%%/*}"
UP_SCHEME="${UPSTREAM%%://*}"
UP_BASE="$UPSTREAM"
if [ -n "$ORIGIN" ]; then
  ORIGIN="${ORIGIN%/}"
  [[ "$ORIGIN" =~ ^https?:// ]] || die "Origin must start with http:// or https://"
  PROXY_BASE="$ORIGIN"
else
  PROXY_BASE="$UP_BASE"
fi

if [ -z "$DOMAIN" ] && is_tty; then
  read -r -p "Domain for this bridge (Enter = IP only, HTTP): " DOMAIN || true
fi
DOMAIN="$(echo "${DOMAIN:-}" | tr '[:upper:]' '[:lower:]' | sed 's~^https\?://~~; s~/.*~~')"

if [ "$SSL" = "auto" ] && [ -n "$DOMAIN" ] && [ -z "$EMAIL" ]; then
  if is_tty; then
    read -r -p "Email for Let's Encrypt (Enter = skip HTTPS): " EMAIL || true
  fi
fi
[ -n "$DOMAIN" ] && [ -n "$EMAIL" ] && SSL="yes"
[ -n "$DOMAIN" ] && [ -z "$EMAIL" ] && SSL="no"

PUBLIC_IP="$(curl -4 -sf --max-time 8 ifconfig.me 2>/dev/null || curl -4 -sf --max-time 8 icanhazip.com 2>/dev/null || true)"
if [ -z "$PUBLIC_IP" ]; then
  PUBLIC_IP="$(hostname -I 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i !~ /:/) {print $i; exit}}')"
fi
[ -n "$PUBLIC_IP" ] || die "Could not detect public IPv4"

log "Upstream: $UP_BASE"
log "Origin:   $PROXY_BASE"
log "Bot path:  $BOT_PATH"
log "Public IP: $PUBLIC_IP"

log "Installing packages…"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq nginx curl ca-certificates >/dev/null

BRIDGE_NAME="cfmd-bot-bridge"
CONF="/etc/nginx/sites-available/${BRIDGE_NAME}"
ENABLED="/etc/nginx/sites-enabled/${BRIDGE_NAME}"

if [ "$ALL_BOTS" -eq 1 ]; then
  LOC_MATCH="/bot/"
  LOC_PASS="${PROXY_BASE}/bot/"
else
  LOC_MATCH="~ ^/bot/${BOT_PATH}(/|\$)"
  LOC_PASS="${PROXY_BASE}"
fi

SERVER_NAMES="_"
[ -n "$DOMAIN" ] && SERVER_NAMES="$DOMAIN"

# Heredoc (not a bash "..." string): nginx needs literal "" and quoted User-Agent.
# Double-quoted PROXY_COMMON ate Accept-Encoding "" → "invalid number of arguments" on Ubuntu nginx.
cat > "$CONF" <<EOF
# CFMD bot bridge — generated $(date -u +%Y-%m-%dT%H:%M:%SZ)
# Upstream: ${UP_BASE}
server {
    listen 80;
    listen [::]:80;
    server_name ${SERVER_NAMES};

    location = /cfmd-bridge-health {
        default_type text/plain;
        return 200 'ok ${PUBLIC_IP}\\n';
    }

    location ${LOC_MATCH} {
        proxy_pass ${LOC_PASS};
        proxy_ssl_server_name on;
        proxy_set_header Host ${UP_HOST};
        proxy_set_header User-Agent "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36";
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Cfmd-Client \$remote_addr;
        proxy_set_header X-Forwarded-Proto \$scheme;
EOF
if [ -n "$CLAIM_TOKEN" ]; then
  printf '        proxy_set_header X-Cfmd-Bridge %s;\n' "$CLAIM_TOKEN" >> "$CONF"
fi
cat >> "$CONF" <<EOF
        proxy_set_header Accept-Encoding "";
        gzip off;
        proxy_http_version 1.1;
        proxy_read_timeout 180s;
        proxy_send_timeout 180s;
        proxy_connect_timeout 30s;
        client_max_body_size 16m;
        client_body_timeout 120s;
    }

    location / {
        default_type text/plain;
        return 404 'cfmd bot bridge — use /bot/\\n';
    }
}
EOF

rm -f /etc/nginx/sites-enabled/default
ln -sf "$CONF" "$ENABLED"
nginx -t

if [ "$SSL" = "yes" ] && [ -n "$DOMAIN" ] && [ -n "$EMAIL" ]; then
  log "HTTPS via certbot for ${DOMAIN}…"
  apt-get install -y -qq certbot python3-certbot-nginx >/dev/null 2>&1 || apt-get install -y -qq certbot python3-certbot-nginx
  certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos -m "$EMAIL" --redirect || log "WARN: certbot failed — using HTTP only"
fi

systemctl enable nginx
systemctl reload nginx

if command -v ufw >/dev/null 2>&1; then
  ufw allow 80/tcp >/dev/null 2>&1 || true
  ufw allow 443/tcp >/dev/null 2>&1 || true
fi

BRIDGE_HOST="${DOMAIN:-$PUBLIC_IP}"
if [[ "$BRIDGE_HOST" == *:* ]] && [[ "$BRIDGE_HOST" != \[*\] ]]; then
  BRIDGE_HOST="[$BRIDGE_HOST]"
fi
if [ -n "$DOMAIN" ] && [ "$SSL" = "yes" ]; then
  BRIDGE_BASE="https://${DOMAIN}"
else
  BRIDGE_BASE="http://${BRIDGE_HOST}"
fi

BRIDGE_TXT="${BRIDGE_BASE}/bot/${BOT_PATH}/bridge.txt"
SYNC_URL="${BRIDGE_BASE}/bot/${BOT_PATH}/s"

log "Testing health…"
curl -sf "${BRIDGE_BASE}/cfmd-bridge-health" | head -1 || log "WARN: health check failed (DNS/firewall?)"

CLAIM_OK=0
if [ -n "$CLAIM_URL" ]; then
  log "Registering this VPS in the panel…"
  CLAIM_BODY="$(curl -sS -X POST "$CLAIM_URL" \
    --data-urlencode "ip=${PUBLIC_IP}" \
    --data-urlencode "host=${BRIDGE_HOST}" \
    --data-urlencode "base=${BRIDGE_BASE}" \
    --max-time 20 || true)"
  if echo "$CLAIM_BODY" | grep -q '"ok":1'; then
    CLAIM_OK=1
    log "Panel registered ${PUBLIC_IP}"
  else
    log "WARN: auto-register failed — add ${PUBLIC_IP} in Bots → Your server"
  fi
fi

echo ""
echo "════════════════════════════════════════════════════════════"
echo " CFMD bot server installed"
echo "════════════════════════════════════════════════════════════"
echo ""
if [ "$CLAIM_OK" -eq 1 ]; then
  echo "This VPS is linked to your panel."
  echo "Bots that connect here show up on the Bots tab."
  echo "In the panel: Build the agent so the .exe uses this server."
else
  echo "1) Panel → Bots → Your server → nginx/proxy IPs — add:"
  echo "     ${PUBLIC_IP}"
  echo ""
  echo "2) Then Build the agent in the Bots tab."
fi
echo ""
echo "Agents talk to:"
echo "     ${SYNC_URL}"
echo ""
echo "Discovery:"
echo "     ${BRIDGE_TXT}"
echo ""
echo "Health:"
echo "     curl -fsSL '${BRIDGE_BASE}/cfmd-bridge-health'"
echo ""
echo "Nginx: ${CONF}"
echo "Upstream: ${UP_BASE}"
echo "════════════════════════════════════════════════════════════"
