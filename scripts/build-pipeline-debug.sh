#!/usr/bin/env bash
# Debug build: console + -tags debug (диагностика на Windows).
# Usage: ./scripts/build-pipeline-debug.sh payload.exe [crypt-dir] [output.exe]

set -euo pipefail

INPUT="${1:-}"
ROOT="${2:-/var/www/html/crypt}"
OUTPUT="${3:-/tmp/test_debug.exe}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
WEB_ROOT="${WEB_ROOT:-$(cd "$SCRIPT_DIR/.." && pwd)}"
GOCACHE="${GOCACHE:-$WEB_ROOT/storage/.gocache}"
GOMODCACHE="${GOMODCACHE:-$WEB_ROOT/storage/.gomodcache}"
GOPATH="${GOPATH:-$WEB_ROOT/storage/.gopath}"
GOHOME="/tmp"

if [[ -x /usr/local/go/bin/go ]]; then
  GO="${GO:-/usr/local/go/bin/go}"
else
  GO="${GO:-go}"
fi

export PATH="/usr/local/go/bin:${PATH:-/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin}"

INPUT_ABS="$(cd "$(dirname "$INPUT")" && pwd)/$(basename "$INPUT")"
if [[ "$OUTPUT" == /* ]]; then
  OUTPUT_ABS="$(cd "$(dirname "$OUTPUT")" && pwd)/$(basename "$OUTPUT")"
else
  OUTPUT_ABS="$(cd "$ROOT" && pwd)/$OUTPUT"
fi

cd "$ROOT"

go_env() {
  env HOME="$GOHOME" GOCACHE="$GOCACHE" GOMODCACHE="$GOMODCACHE" GOPATH="$GOPATH" \
    GOARCH=amd64 CGO_ENABLED=0 "$@"
}

run_host() { echo ">>> $*"; go_env GOOS=linux "$@"; }
run_win()  { echo ">>> $*"; go_env GOOS=windows "$@"; }

echo "Go: $($GO version)"
run_host "$GO" run ./tools/encode_payload --input "$INPUT_ABS"
run_host "$GO" run ./tools/genpoly
run_host "$GO" run ./tools/strenc
run_host "$GO" run ./tools/genballast
run_win "$GO" build -tags debug -ldflags="-H windows -s -w" -o "$OUTPUT_ABS" main.go
echo "=== DEBUG: $OUTPUT_ABS ==="
