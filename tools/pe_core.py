"""PE prepare/pack — Linux server. Client unpacks without pefile."""

from __future__ import annotations

import json
import struct
from dataclasses import dataclass, field
from enum import IntEnum
from typing import Any

import pefile

IMAGE_REL_BASED_ABSOLUTE = 0
IMAGE_REL_BASED_HIGHLOW = 3
IMAGE_REL_BASED_DIR64 = 10

MACHINE_AMD64 = 0x8664
MACHINE_I386 = 0x014C

IMAGE_SCN_MEM_EXECUTE = 0x20000000
IMAGE_SCN_MEM_READ = 0x40000000
IMAGE_SCN_MEM_WRITE = 0x80000000

IMAGE_DIRECTORY_ENTRY_EXCEPTION = 3
IMAGE_ORDINAL_FLAG64 = 1 << 63
IMAGE_ORDINAL_FLAG32 = 1 << 31

PKG_VERSION = 3
PKG_HDR_SIZE = 32
PKG_HDR_MAGIC = 0x50414D53  # 'SMAP'


class MapError(Exception):
    pass


class Arch(IntEnum):
    X64 = 64
    X86 = 32


def validate_pe(data: bytes) -> None:
    if len(data) < 0x40 or data[:2] != b"MZ":
        raise MapError("Invalid PE: missing MZ header")
    e_lfanew = struct.unpack_from("<I", data, 0x3C)[0]
    if e_lfanew + 4 > len(data):
        raise MapError("Invalid PE: bad e_lfanew")
    if data[e_lfanew : e_lfanew + 4] != b"PE\0\0":
        raise MapError("Invalid PE: missing PE signature")


def _parse_pe(data: bytes) -> pefile.PE:
    pe = pefile.PE(data=data, fast_load=True)
    pe.parse_data_directories(
        directories=[
            pefile.DIRECTORY_ENTRY["IMAGE_DIRECTORY_ENTRY_IMPORT"],
            pefile.DIRECTORY_ENTRY["IMAGE_DIRECTORY_ENTRY_BASERELOC"],
            pefile.DIRECTORY_ENTRY["IMAGE_DIRECTORY_ENTRY_TLS"],
            pefile.DIRECTORY_ENTRY["IMAGE_DIRECTORY_ENTRY_DELAY_IMPORT"],
        ]
    )
    return pe


def _pe_arch(pe: pefile.PE) -> Arch:
    machine = pe.FILE_HEADER.Machine
    if machine == MACHINE_AMD64:
        return Arch.X64
    if machine == MACHINE_I386:
        return Arch.X86
    raise MapError(f"Unsupported machine: 0x{machine:04x}")


def _build_virtual_image(pe: pefile.PE) -> bytearray:
    image = bytearray(pe.OPTIONAL_HEADER.SizeOfImage)
    hdr = pe.get_data(0, pe.OPTIONAL_HEADER.SizeOfHeaders)
    image[: len(hdr)] = hdr
    for sec in pe.sections:
        vsize = sec.Misc_VirtualSize
        if vsize == 0:
            continue
        va = sec.VirtualAddress
        raw = sec.get_data()
        if raw:
            image[va : va + min(len(raw), vsize)] = raw[:vsize]
    return image


def _ptr_size(arch: Arch) -> int:
    return 8 if arch == Arch.X64 else 4


def _ordinal_flag(arch: Arch) -> int:
    return IMAGE_ORDINAL_FLAG64 if arch == Arch.X64 else IMAGE_ORDINAL_FLAG32


def _read_ptr(image: bytes, rva: int, arch: Arch) -> int:
    if arch == Arch.X64:
        return struct.unpack_from("<Q", image, rva)[0]
    return struct.unpack_from("<I", image, rva)[0]


def _extract_thunks(pe: pefile.PE, image: bytes, lookup_rva: int, iat_rva: int, arch: Arch) -> list[dict[str, Any]]:
    thunks: list[dict[str, Any]] = []
    flag = _ordinal_flag(arch)
    mask = 0xFFFFFFFFFFFFFFFF if arch == Arch.X64 else 0xFFFFFFFF
    ps = _ptr_size(arch)
    idx = 0
    while True:
        off = lookup_rva + idx * ps
        if off + ps > len(image):
            break
        thunk = _read_ptr(image, off, arch)
        if thunk == 0:
            break
        item: dict[str, Any] = {"iat": iat_rva + idx * ps}
        if thunk & flag:
            item["ord"] = thunk & 0xFFFF
        else:
            name_rva = (thunk + 2) & mask
            raw = pe.get_string_at_rva(name_rva)
            if isinstance(raw, bytes):
                item["name"] = raw.decode("ascii", errors="ignore")
            else:
                item["name"] = str(raw)
        thunks.append(item)
        idx += 1
        if idx > 65535:
            break
    return thunks


def _extract_imports(pe: pefile.PE, image: bytes, arch: Arch) -> list[dict[str, Any]]:
    if not hasattr(pe, "DIRECTORY_ENTRY_IMPORT"):
        return []
    out: list[dict[str, Any]] = []
    for entry in pe.DIRECTORY_ENTRY_IMPORT:
        dll = entry.dll.decode("utf-8", errors="replace")
        desc = entry.struct
        lookup = desc.OriginalFirstThunk or desc.FirstThunk
        out.append(
            {
                "dll": dll,
                "thunks": _extract_thunks(pe, image, lookup, desc.FirstThunk, arch),
            }
        )
    return out


def _extract_delay_imports(pe: pefile.PE, image: bytes, arch: Arch) -> list[dict[str, Any]]:
    if not hasattr(pe, "DIRECTORY_ENTRY_DELAY_IMPORT"):
        return []
    out: list[dict[str, Any]] = []
    for entry in pe.DIRECTORY_ENTRY_DELAY_IMPORT:
        dll = entry.dll.decode("utf-8", errors="replace")
        desc = entry.struct
        lookup = desc.pINT
        iat = desc.pIAT
        if not lookup or not iat:
            continue
        item: dict[str, Any] = {
            "dll": dll,
            "thunks": _extract_thunks(pe, image, lookup, iat, arch),
        }
        if desc.phmod:
            item["hmod"] = desc.phmod
        out.append(item)
    return out


def _extract_relocs(pe: pefile.PE, arch: Arch) -> list[list[int]]:
    if not hasattr(pe, "DIRECTORY_ENTRY_BASERELOC"):
        return []
    want = IMAGE_REL_BASED_DIR64 if arch == Arch.X64 else IMAGE_REL_BASED_HIGHLOW
    out: list[list[int]] = []
    for block in pe.DIRECTORY_ENTRY_BASERELOC:
        for entry in block.entries:
            if entry.type == want:
                out.append([entry.rva, entry.type])
    return out


def _extract_sections(pe: pefile.PE) -> list[dict[str, int]]:
    out: list[dict[str, int]] = []
    for sec in pe.sections:
        vsz = sec.Misc_VirtualSize
        if vsz == 0:
            continue
        out.append(
            {
                "va": sec.VirtualAddress,
                "vsz": vsz,
                "ch": sec.Characteristics,
            }
        )
    return out


def _extract_tls(pe: pefile.PE) -> int:
    if not hasattr(pe, "DIRECTORY_ENTRY_TLS"):
        return 0
    cb_va = pe.DIRECTORY_ENTRY_TLS.struct.AddressOfCallBacks
    if not cb_va:
        return 0
    return int(cb_va - pe.OPTIONAL_HEADER.ImageBase)


def _extract_exceptions(pe: pefile.PE) -> tuple[int, int]:
    exc = pe.OPTIONAL_HEADER.DATA_DIRECTORY[IMAGE_DIRECTORY_ENTRY_EXCEPTION]
    return int(exc.VirtualAddress), int(exc.Size)


def _header_offsets(pe: pefile.PE, arch: Arch) -> tuple[int, int]:
    opt_off = pe.DOS_HEADER.e_lfanew + 24
    ib_off = opt_off + (24 if arch == Arch.X64 else 28)
    return int(opt_off), int(ib_off)


def build_meta(pe: pefile.PE, image: bytes, arch: Arch) -> dict[str, Any]:
    exc_va, exc_sz = _extract_exceptions(pe)
    _opt_off, ib_off = _header_offsets(pe, arch)
    return {
        "imports": _extract_imports(pe, image, arch),
        "delay": _extract_delay_imports(pe, image, arch),
        "relocs": _extract_relocs(pe, arch),
        "sections": _extract_sections(pe),
        "tls_rva": _extract_tls(pe),
        "exc_va": exc_va,
        "exc_sz": exc_sz,
        "ib_off": ib_off,
        "subsystem": int(pe.OPTIONAL_HEADER.Subsystem),
    }


@dataclass
class PreparedPackage:
    image_base: int
    size_of_image: int
    entry_rva: int
    is_dll: bool
    arch: Arch
    image: bytes
    meta: dict[str, Any] = field(default_factory=dict)
    pe_raw: bytes = b""


def prepare_pe(pe_raw: bytes) -> PreparedPackage:
    validate_pe(pe_raw)
    pe = _parse_pe(pe_raw)
    arch = _pe_arch(pe)
    image = _build_virtual_image(pe)
    return PreparedPackage(
        image_base=pe.OPTIONAL_HEADER.ImageBase,
        size_of_image=pe.OPTIONAL_HEADER.SizeOfImage,
        entry_rva=pe.OPTIONAL_HEADER.AddressOfEntryPoint,
        is_dll=bool(pe.FILE_HEADER.Characteristics & 0x2000),
        arch=arch,
        image=bytes(image),
        meta=build_meta(pe, bytes(image), arch),
        pe_raw=pe_raw,
    )


def pack_package(pkg: PreparedPackage) -> bytes:
    meta_blob = json.dumps(pkg.meta, separators=(",", ":")).encode("utf-8")
    if len(meta_blob) > 0xFFFFFFFF:
        raise MapError("meta too large")
    hdr = bytearray(PKG_HDR_SIZE)
    struct.pack_into("<I", hdr, 0, PKG_HDR_MAGIC)
    struct.pack_into("<H", hdr, 4, PKG_VERSION)
    struct.pack_into("<I", hdr, 8, len(meta_blob))
    struct.pack_into("<I", hdr, 12, pkg.size_of_image)
    struct.pack_into("<Q", hdr, 16, pkg.image_base)
    struct.pack_into("<I", hdr, 24, pkg.entry_rva)
    hdr[28] = int(pkg.is_dll)
    hdr[29] = int(pkg.arch)
    return bytes(hdr) + pkg.image + meta_blob


def unpack_package(data: bytes) -> PreparedPackage:
    if len(data) < PKG_HDR_SIZE:
        raise MapError("Invalid package")
    magic = struct.unpack_from("<I", data, 0)[0]
    if magic != PKG_HDR_MAGIC:
        raise MapError("Invalid package")
    version = struct.unpack_from("<H", data, 4)[0]
    if version != PKG_VERSION:
        raise MapError("Unsupported package version — update mapper on VPS")
    meta_len = struct.unpack_from("<I", data, 8)[0]
    size_of_image = struct.unpack_from("<I", data, 12)[0]
    image_base = struct.unpack_from("<Q", data, 16)[0]
    entry_rva = struct.unpack_from("<I", data, 24)[0]
    is_dll = bool(data[28])
    arch_val = data[29]
    off = PKG_HDR_SIZE
    image = data[off : off + size_of_image]
    off += size_of_image
    meta_raw = data[off : off + meta_len]
    if len(image) != size_of_image or len(meta_raw) != meta_len:
        raise MapError("Truncated package")
    try:
        meta = json.loads(meta_raw.decode("utf-8"))
    except (ValueError, UnicodeDecodeError) as exc:
        raise MapError("Invalid package meta") from exc
    return PreparedPackage(
        image_base=image_base,
        size_of_image=size_of_image,
        entry_rva=entry_rva,
        is_dll=is_dll,
        arch=Arch(arch_val),
        image=image,
        meta=meta,
    )
