"""Check PE before uploading to server: python validate_payload.py path/to/file.exe"""
from __future__ import annotations

import sys
from pathlib import Path

from pe_core import MapError, pack_package, prepare_pe, unpack_package, validate_pe


def check(path: Path) -> None:
    data = path.read_bytes()
    validate_pe(data)
    pkg = prepare_pe(data)
    blob = pack_package(pkg)
    unpack_package(blob)
    print(
        f"OK  {path.name}  arch={pkg.arch.name}  size={len(data)}  "
        f"image={pkg.size_of_image}  imports={len(pkg.meta.get('imports', []))}  "
        f"relocs={len(pkg.meta.get('relocs', []))}"
    )


def main() -> int:
    if len(sys.argv) != 2:
        print(f"usage: {sys.argv[0]} file.exe", file=sys.stderr)
        return 2
    path = Path(sys.argv[1])
    try:
        check(path)
    except MapError as exc:
        print(f"FAIL  {exc}", file=sys.stderr)
        return 1
    except Exception as exc:
        print(f"FAIL  {type(exc).__name__}: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
