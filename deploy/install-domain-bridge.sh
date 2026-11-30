#!/bin/bash
# Ubuntu VPS → nginx-прокладка для личных script/payload доменов CFMD.
# DNS A-записи доменов → IP этого VPS; nginx проксирует весь трафик на панель.
#
# Usage (из панели Settings → Мои домены):
#   (command -v curl >/dev/null || { apt-get update -y && apt-get install -y curl; }) && \
#   curl -fsSL 'https://PANEL/deploy/install-domain-bridge.sh' | sudo bash -s -- \
#     --upstream https://panel.example.com
#
# Домены не нужны при установке: nginx ловит любой Host.
# Потом: DNS A → IP VPS + домен в панели. Переустанавливать не надо.
# Опционально: --script-domain / --payload-domain / --email (Let's Encrypt).
set -euo pipefail

: "${UPSTREAM:=""}"
: "${BRIDGE_TOKEN:=""}"
EMAIL=""
SSL="auto"
SCRIPT_DOMAINS=()
PAYLOAD_DOMAINS=()

usage() {
  sed -n '2,14p' "$0" | sed 's/^# \{0,1\}//'
  echo ""
  echo "Options:"
  echo "  --upstream URL           Панель (https://domain без слэша в конце)"
  echo "  --script-domain HOST     Script/captcha домен (можно несколько раз)"
  echo "  --payload-domain HOST    Payload/download домен (можно несколько раз)"
  echo "  --bridge-token TOKEN     Токен для авто-регистрации IP на панели"
  echo "  --email ADDR             Email для Let's Encrypt"
  echo "  --no-ssl                 Только HTTP :80"
  echo "  -h, --help               Эта справка"
}

log() { echo "[cfmd-domain-bridge] $*"; }
die() { echo "[cfmd-domain-bridge] ERROR: $*" >&2; exit 1; }

norm_host() {
  local d
  d="$(printf '%s' "$1" | tr '[:upper:]' '[:lower:]' | sed 's~^https\?://~~; s~/.*~~; s/:.*//' | tr -d '[:space:]')"
  printf '%s' "$d" | grep -Eq '^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$' || return 1
  printf '%s' "$d"
}

# curl|bash не спрашивает ничего — только флаги.

ensure_nginx_hash() {
  local conf=/etc/nginx/nginx.conf
  [ -f "$conf" ] || return 0
  if grep -qE '^\s*server_names_hash_bucket_size' "$conf"; then
    sed -i 's/server_names_hash_bucket_size\s\+[0-9]\+/server_names_hash_bucket_size 128/' "$conf" || true
    return 0
  fi
  sed -i '/http\s*{/a\    server_names_hash_bucket_size 128;' "$conf" || true
}

while [ $# -gt 0 ]; do
  case "$1" in
    --upstream) UPSTREAM="${2:-}"; shift 2 ;;
    --script-domain)
      h="$(norm_host "${2:-}")" || die "Bad --script-domain: ${2:-}"
      SCRIPT_DOMAINS+=("$h"); shift 2 ;;
    --payload-domain)
      h="$(norm_host "${2:-}")" || die "Bad --payload-domain: ${2:-}"
      PAYLOAD_DOMAINS+=("$h"); shift 2 ;;
    --bridge-token) BRIDGE_TOKEN="${2:-}"; shift 2 ;;
    --email) EMAIL="${2:-}"; shift 2 ;;
    --no-ssl) SSL="no"; shift ;;
    -h|--help) usage; exit 0 ;;
    *) die "Unknown arg: $1 (use --help)" ;;
  esac
done

# Админская прокладка: только payload, upstream = IP панели, не домен за Cloudflare.
if [ "${CFMD_PAYLOAD_ONLY:-}" = "1" ]; then
  [ -n "${CFMD_ORIGIN_IP:-}" ] || die "Panel did not pass origin IP"
  UPSTREAM="http://${CFMD_ORIGIN_IP}"
  SCRIPT_DOMAINS=()
  if [ "${#PAYLOAD_DOMAINS[@]}" -eq 0 ] && [ -n "${CFMD_PAYLOAD_DOMAINS:-}" ]; then
    for raw in ${CFMD_PAYLOAD_DOMAINS}; do
      h="$(norm_host "$raw")" || die "Bad payload domain: $raw"
      PAYLOAD_DOMAINS+=("$h")
    done
  fi
  [ "${#PAYLOAD_DOMAINS[@]}" -gt 0 ] || die "В панели нет доменов с типом payload. Добавь и запусти команду ещё раз."
fi

if [ "$(id -u)" -ne 0 ]; then
  die "Run as root: sudo bash $0 ..."
fi

[ -n "$UPSTREAM" ] || die "Pass --upstream https://your-panel"
UPSTREAM="${UPSTREAM%/}"
[[ "$UPSTREAM" =~ ^https?:// ]] || die "Upstream must start with http:// or https://"

UP_HOST="${UPSTREAM#*://}"
UP_HOST="${UP_HOST%%/*}"
UP_BASE="$UPSTREAM"

# unique non-empty domains
ALL_DOMAINS=()
add_dom() {
  local d="$1"
  [ -n "$d" ] || return 0
  local x
  for x in "${ALL_DOMAINS[@]:-}"; do
    [ "$x" = "$d" ] && return 0
  done
  ALL_DOMAINS+=("$d")
}
for d in "${SCRIPT_DOMAINS[@]:-}"; do add_dom "$d"; done
for d in "${PAYLOAD_DOMAINS[@]:-}"; do add_dom "$d"; done

# Домены опциональны: regex с буквой (не голый IP) принимает новый Host позже.
if [ "$SSL" = "auto" ]; then
  if [ "${CFMD_PAYLOAD_ONLY:-}" = "1" ] && [ "${#ALL_DOMAINS[@]}" -gt 0 ]; then
    SSL="yes"
  elif [ -n "${EMAIL:-}" ] && [ "${#ALL_DOMAINS[@]}" -gt 0 ]; then
    SSL="yes"
  else
    SSL="no"
  fi
fi
# Payload-прокладка: сертификат можно, 301 с HTTP на HTTPS нельзя.
# Иначе при оранжевом облаке Cloudflare Flexible крутит irm по кругу.
CFMD_CERTBOT_REDIRECT=1
if [ "${CFMD_PAYLOAD_ONLY:-}" = "1" ]; then
  CFMD_CERTBOT_REDIRECT=0
fi

PUBLIC_IP="$(curl -4 -sf --max-time 8 ifconfig.me 2>/dev/null || curl -4 -sf --max-time 8 icanhazip.com 2>/dev/null || true)"
if [ -z "$PUBLIC_IP" ]; then
  PUBLIC_IP="$(hostname -I 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i !~ /:/) {print $i; exit}}')"
fi
[ -n "$PUBLIC_IP" ] || die "Could not detect public IPv4"

log "Upstream:  $UP_BASE"
if [ "${#ALL_DOMAINS[@]}" -gt 0 ]; then
  log "Domains:   ${ALL_DOMAINS[*]}"
else
  log "Domains:   (any Host — add later via DNS)"
fi
log "Public IP: $PUBLIC_IP"

log "Installing packages…"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq nginx curl ca-certificates >/dev/null
ensure_nginx_hash

BRIDGE_NAME="cfmd-domain-bridge"
CONF="/etc/nginx/sites-available/${BRIDGE_NAME}"
ENABLED="/etc/nginx/sites-enabled/${BRIDGE_NAME}"

SERVER_NAMES="${ALL_DOMAINS[*]}"

if [ "${CFMD_PAYLOAD_ONLY:-}" = "1" ]; then
  CFMD_SERVER_NAMES="${PAYLOAD_DOMAINS[*]}"
  CFMD_PROXY_SSL=""
  CFMD_PROXY_HOST='$host'
else
  CFMD_SERVER_NAMES='~[A-Za-z]'
  CFMD_PROXY_SSL="proxy_ssl_server_name on;
        proxy_ssl_name ${UP_HOST};"
  CFMD_PROXY_HOST="${UP_HOST}"
fi

cat > "$CONF" <<EOF
# CFMD domain bridge — generated $(date -u +%Y-%m-%dT%H:%M:%SZ)
# Upstream panel: ${UP_BASE}
# Script: ${SCRIPT_DOMAINS[*]:-}
# Payload: ${PAYLOAD_DOMAINS[*]:-}

# Голый IP / чужой Host — не проксируем на панель (иначе Cloudflare 421).
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;
    default_type text/plain;
    location = /cfmd-bridge-health { return 200 'ok ${PUBLIC_IP}\n'; }
    location / { return 200 'cfmd-bridge ${PUBLIC_IP}\n'; }
}

# Payload-only: Host жертвы как есть, панель видит домен и реальный IP.
# Иначе (личные домены): Host = upstream, иначе Cloudflare отвечает 421.
server {
    listen 80;
    listen [::]:80;
    server_name ${CFMD_SERVER_NAMES};

    location = /cfmd-bridge-health {
        default_type text/plain;
        return 200 'ok ${PUBLIC_IP}\n';
    }

    location / {
        proxy_pass ${UP_BASE};
        ${CFMD_PROXY_SSL}
        proxy_set_header Host ${CFMD_PROXY_HOST};
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header X-Forwarded-Host \$host;
        proxy_set_header X-Cfmd-Client \$remote_addr;
        proxy_http_version 1.1;
        proxy_read_timeout 120s;
        proxy_connect_timeout 30s;
        client_max_body_size 64m;
    }
}
EOF

rm -f /etc/nginx/sites-enabled/default
ln -sf "$CONF" "$ENABLED"
nginx -t

if [ "$SSL" = "yes" ] && [ -n "$SERVER_NAMES" ]; then
  log "HTTPS via certbot for: ${SERVER_NAMES}"
  apt-get install -y -qq certbot python3-certbot-nginx >/dev/null 2>&1 || apt-get install -y -qq certbot python3-certbot-nginx
  CERT_ARGS=()
  for d in "${ALL_DOMAINS[@]}"; do
    CERT_ARGS+=(-d "$d")
  done
  CERTBOT_REDIR="--redirect"
  if [ "${CFMD_CERTBOT_REDIRECT:-1}" = "0" ]; then
    CERTBOT_REDIR="--no-redirect"
  fi
  if [ -n "$EMAIL" ]; then
    certbot --nginx "${CERT_ARGS[@]}" --non-interactive --agree-tos -m "$EMAIL" "$CERTBOT_REDIR" \
      || log "WARN: certbot failed — using HTTP only (check DNS A → ${PUBLIC_IP})"
  else
    certbot --nginx "${CERT_ARGS[@]}" --non-interactive --agree-tos --register-unsafely-without-email "$CERTBOT_REDIR" \
      || log "WARN: certbot failed — DNS A этих доменов должен смотреть на ${PUBLIC_IP}, потом запусти команду ещё раз"
  fi
fi

systemctl enable nginx
systemctl reload nginx

if command -v ufw >/dev/null 2>&1; then
  ufw allow 80/tcp >/dev/null 2>&1 || true
  ufw allow 443/tcp >/dev/null 2>&1 || true
fi

log "Testing health…"
HEALTH_HOST="${ALL_DOMAINS[0]:-bridge.local}"
curl -sf -H "Host: ${HEALTH_HOST}" "http://127.0.0.1/cfmd-bridge-health" | head -1 \
  || curl -sf "http://127.0.0.1/cfmd-bridge-health" | head -1 \
  || log "WARN: local health check failed"

# ─── Auto-register bridge IP on panel ─────────────────────────
if [ -n "$BRIDGE_TOKEN" ]; then
  log "Registering bridge IP ${PUBLIC_IP} on panel…"
  if [ -n "${CFMD_REGISTER_BASE:-}" ]; then
    REG_URL="${CFMD_REGISTER_BASE%/}/api.php?bridge_register=1"
  else
    REG_URL="${UP_BASE}/api.php?bridge_register=1"
  fi
  REG_RESP=$(curl -sf -X POST "$REG_URL" \
    -d "token=${BRIDGE_TOKEN}" \
    -d "ip=${PUBLIC_IP}" 2>&1) || true
  if echo "$REG_RESP" | grep -q '"ok"'; then
    log "IP auto-registered ✓"
  else
    log "WARN: auto-register failed: ${REG_RESP}"
    log "  → Вручную: Панель → Settings → Мои домены → добавь IP ${PUBLIC_IP}"
  fi
else
  log "No --bridge-token, skipping auto-register."
  log "  → Вручную: Панель → Settings → Мои домены → добавь IP ${PUBLIC_IP}"
fi

echo ""
echo "════════════════════════════════════════════════════════════"
echo " CFMD domain bridge installed"
echo "════════════════════════════════════════════════════════════"
echo ""
echo "  Bridge IP: ${PUBLIC_IP}"
if [ -n "$BRIDGE_TOKEN" ]; then
  echo "  IP auto-registered on panel ✓"
else
  echo "  ⚠ Добавь IP вручную: Панель → Settings → Мои домены"
fi
echo ""
if [ "${CFMD_PAYLOAD_ONLY:-}" = "1" ]; then
  echo "  Только payload. A-запись → ${PUBLIC_IP}, Cloudflare серое облако."
  echo "  Капча и домен панели на эту прокладку не ставь."
  echo "  Новый payload в панели — запусти команду ещё раз."
else
  echo "  Новый домен: DNS A → ${PUBLIC_IP}, потом добавь в панели."
  echo "  Cloudflare: DNS only (серое облако). Переустанавливать не надо."
fi
if [ "${#ALL_DOMAINS[@]}" -gt 0 ]; then
  echo ""
  echo "  Сейчас:"
  for d in "${ALL_DOMAINS[@]}"; do
    echo "    ${d}  →  ${PUBLIC_IP}"
  done
fi
echo ""
echo "  Health: http://${PUBLIC_IP}/cfmd-bridge-health"
if [ "${#ALL_DOMAINS[@]}" -gt 0 ]; then
  echo "  Health: http://${ALL_DOMAINS[0]}/cfmd-bridge-health"
fi
echo ""
echo "Готово. Script/payload URL в потоках подхватят домены автоматически."
echo ""
