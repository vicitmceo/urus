#!/bin/bash
# Panel host (Linux): Rust + MinGW linker so Bots → Build produces the Rust agent PE.
# Run as root on the dedi:
#   bash deploy/install-agent-toolchain.sh
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y cmake make curl build-essential g++-mingw-w64-x86-64 gcc-mingw-w64-x86-64 \
    python3 python3-pip python3-pefile
if ! python3 -c "import pefile" >/dev/null 2>&1; then
    pip3 install --break-system-packages pefile 2>/dev/null || pip3 install pefile
fi
if command -v update-alternatives >/dev/null 2>&1; then
  posix="$(update-alternatives --list x86_64-w64-mingw32-g++ 2>/dev/null | grep posix | head -1 || true)"
  if [ -n "${posix}" ]; then
    update-alternatives --set x86_64-w64-mingw32-g++ "${posix}" || true
  fi
  posix_gcc="$(update-alternatives --list x86_64-w64-mingw32-gcc 2>/dev/null | grep posix | head -1 || true)"
  if [ -n "${posix_gcc}" ]; then
    update-alternatives --set x86_64-w64-mingw32-gcc "${posix_gcc}" || true
  fi
fi
export CARGO_HOME="${CARGO_HOME:-/usr/local/cargo}"
export RUSTUP_HOME="${RUSTUP_HOME:-/usr/local/rustup}"
mkdir -p "${CARGO_HOME}" "${RUSTUP_HOME}"
if ! command -v rustup >/dev/null 2>&1 && [ ! -x "${CARGO_HOME}/bin/rustup" ]; then
  curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh -s -- -y --default-toolchain stable --profile minimal
fi
# shellcheck disable=SC1091
if [ -f "${CARGO_HOME}/env" ]; then
  . "${CARGO_HOME}/env"
fi
export PATH="${CARGO_HOME}/bin:${PATH}"
rustup default stable
rustup target add x86_64-pc-windows-gnu
mkdir -p "${CARGO_HOME}/registry" "${CARGO_HOME}/git"
chmod -R a+rX "${CARGO_HOME}" "${RUSTUP_HOME}" || true
chmod -R a+rwX "${CARGO_HOME}/registry" "${CARGO_HOME}/git" || true
if id www-data >/dev/null 2>&1; then
  mkdir -p /var/www/.cargo/registry /var/www/.cargo/git
  chown -R www-data:www-data /var/www/.cargo
  chmod -R ug+rwX /var/www/.cargo
fi
if [ -d /etc/php ]; then
  for ini in /etc/php/*/fpm/pool.d/www.conf; do
    [ -f "${ini}" ] || continue
    grep -q 'env\[CARGO_HOME\]' "${ini}" || printf '\nenv[CARGO_HOME] = %s\nenv[RUSTUP_HOME] = %s\n' "${CARGO_HOME}" "${RUSTUP_HOME}" >> "${ini}"
  done
fi
echo "cargo: $(command -v cargo)"
echo "rustc: $(command -v rustc)"
echo "g++: $(command -v x86_64-w64-mingw32-g++)"
echo "cmake: $(command -v cmake)"
echo "python3: $(command -v python3)"
python3 -c "import pefile; print('pefile', getattr(pefile, '__version__', 'ok'))"
x86_64-w64-mingw32-g++ -dumpmachine
cargo --version
rustc --version
echo "OK — Bots → Build uses Rust (MinGW fallback if cargo missing)"
