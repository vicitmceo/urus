#!/usr/bin/env bash
# Server-side crypt build diagnostics (run on Ubuntu as root or via sudo).
# Usage:
#   sudo bash scripts/crypt-preflight.sh
#   sudo bash scripts/crypt-preflight.sh /var/www/html/storage/123/crypt/abc.exe

set -u

WEB_ROOT="${WEB_ROOT:-/var/www/html}"
CRYPT_ROOT="${CRYPT_ROOT:-$WEB_ROOT/crypt}"
PAYLOAD="${1:-}"
WWW_USER="${WWW_USER:-www-data}"

red()  { printf '\033[31m%s\033[0m\n' "$*"; }
grn()  { printf '\033[32m%s\033[0m\n' "$*"; }
yel()  { printf '\033[33m%s\033[0m\n' "$*"; }
info() { printf '==> %s\n' "$*"; }

fail=0
check() {
  local label="$1"
  shift
  if "$@"; then
    grn "OK  $label"
  else
    red "FAIL $label"
    fail=1
  fi
}

info "Host: $(hostname)  user: $(whoami)"
info "CRYPT_ROOT=$CRYPT_ROOT"

check "crypt dir exists" test -d "$CRYPT_ROOT"
check "go.mod exists" test -f "$CRYPT_ROOT/go.mod"
check "go in PATH" command -v go
GO_BIN="/usr/local/go/bin/go"
if [[ -x "$GO_BIN" ]]; then
  grn "    using $GO_BIN: $($GO_BIN version)"
else
  yel "    WARN: $GO_BIN missing — install Go 1.23+ to /usr/local/go"
  GO_BIN="$(command -v go || true)"
fi

check "payload/ exists" test -d "$CRYPT_ROOT/payload"
check "payload/ writable by $WWW_USER" sudo -u "$WWW_USER" test -w "$CRYPT_ROOT/payload"

for d in "$WEB_ROOT/storage/.gocache" "$WEB_ROOT/storage/.gomodcache" "$WEB_ROOT/storage/.gopath"; do
  sudo mkdir -p "$d" 2>/dev/null || true
  check "writable: $d" sudo -u "$WWW_USER" test -w "$d"
done

if [[ -z "$PAYLOAD" ]]; then
  PAYLOAD="$(find "$WEB_ROOT/storage" -path '*/crypt/*.exe' -type f 2>/dev/null | head -1 || true)"
  if [[ -n "$PAYLOAD" ]]; then
    yel "Auto-picked payload: $PAYLOAD"
  else
    yel "No payload exe found under storage/*/crypt/ — upload one in panel or pass path as arg"
  fi
fi

if [[ -n "$PAYLOAD" ]]; then
  check "payload file exists" test -f "$PAYLOAD"
  check "payload readable by $WWW_USER" sudo -u "$WWW_USER" test -r "$PAYLOAD"
  ls -la "$PAYLOAD" 2>/dev/null || true

  info "Running encode_payload as $WWW_USER (same as php-fpm build)..."
  set +e
  out="$(sudo -u "$WWW_USER" env \
    HOME=/tmp \
    PATH="/usr/local/go/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin" \
    GOCACHE="$WEB_ROOT/storage/.gocache" \
    GOMODCACHE="$WEB_ROOT/storage/.gomodcache" \
    GOPATH="$WEB_ROOT/storage/.gopath" \
    GOOS=linux GOARCH=amd64 CGO_ENABLED=0 \
    bash -c "cd '$CRYPT_ROOT' && ${GO_BIN:-go} run ./tools/encode_payload --input '$PAYLOAD'" 2>&1)"
  code=$?
  set -e
  echo "$out"
  if [[ $code -eq 0 ]]; then
    grn "encode_payload exit 0"
  else
    red "encode_payload exit $code"
    fail=1
  fi
fi

echo
if [[ $fail -eq 0 ]]; then
  grn "All checks passed — panel build should work."
else
  red "Fix FAIL items, then retry build in panel."
  yel "Common fix: sudo chown -R www-data:www-data $CRYPT_ROOT $WEB_ROOT/storage"
fi
exit $fail
