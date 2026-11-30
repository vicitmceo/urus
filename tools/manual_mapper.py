"""Thin Windows mapper — ntdll only. No pefile, no disk writes."""

from __future__ import annotations

import ctypes
import gzip
import hashlib
import http.client
import json
import struct
import sys
import urllib.error
import urllib.request
from ctypes import wintypes
from enum import IntEnum
from typing import Any, Optional

if sys.platform != "win32":
    raise SystemExit("win32 only")

PKG_VERSION = 3
PKG_HDR_SIZE = 32
PKG_HDR_MAGIC = 0x50414D53

IMAGE_REL_BASED_HIGHLOW = 3
IMAGE_REL_BASED_DIR64 = 10

IMAGE_SCN_MEM_EXECUTE = 0x20000000
IMAGE_SCN_MEM_READ = 0x40000000
IMAGE_SCN_MEM_WRITE = 0x80000000

MEM_COMMIT = 0x1000
MEM_RESERVE = 0x2000
MEM_RELEASE = 0x8000
PAGE_NOACCESS = 0x01
PAGE_READONLY = 0x02
PAGE_READWRITE = 0x04
PAGE_EXECUTE = 0x10
PAGE_EXECUTE_READ = 0x20
PAGE_EXECUTE_READWRITE = 0x40
DLL_PROCESS_ATTACH = 1

ntdll = ctypes.WinDLL("ntdll")
msvcrt = ctypes.CDLL("msvcrt")

NTSTATUS = ctypes.c_long
PVOID = ctypes.c_void_p
ULONG = wintypes.ULONG
SIZE_T = ctypes.c_size_t
HANDLE = wintypes.HANDLE


class MapError(Exception):
    pass


class Arch(IntEnum):
    X64 = 64
    X86 = 32


class UNICODE_STRING(ctypes.Structure):
    _fields_ = [
        ("Length", wintypes.USHORT),
        ("MaximumLength", wintypes.USHORT),
        ("Buffer", wintypes.LPWSTR),
    ]


class ANSI_STRING(ctypes.Structure):
    _fields_ = [
        ("Length", wintypes.USHORT),
        ("MaximumLength", wintypes.USHORT),
        ("Buffer", ctypes.c_char_p),
    ]


class Native:
    CURRENT_PROCESS = HANDLE(-1)

    def __init__(self) -> None:
        ntdll.NtAllocateVirtualMemory.restype = NTSTATUS
        ntdll.NtAllocateVirtualMemory.argtypes = [
            HANDLE, ctypes.POINTER(PVOID), ULONG, ctypes.POINTER(SIZE_T), ULONG, ULONG
        ]
        ntdll.NtFreeVirtualMemory.restype = NTSTATUS
        ntdll.NtFreeVirtualMemory.argtypes = [
            HANDLE, ctypes.POINTER(PVOID), ctypes.POINTER(SIZE_T), ULONG
        ]
        ntdll.NtProtectVirtualMemory.restype = NTSTATUS
        ntdll.NtProtectVirtualMemory.argtypes = [
            HANDLE, ctypes.POINTER(PVOID), ctypes.POINTER(SIZE_T), ULONG, ctypes.POINTER(ULONG)
        ]
        ntdll.NtFlushInstructionCache.restype = NTSTATUS
        ntdll.NtFlushInstructionCache.argtypes = [HANDLE, PVOID, SIZE_T]
        ntdll.LdrLoadDll.restype = NTSTATUS
        ntdll.LdrLoadDll.argtypes = [
            wintypes.LPWSTR, ctypes.POINTER(ULONG), ctypes.POINTER(UNICODE_STRING), ctypes.POINTER(PVOID)
        ]
        ntdll.LdrGetProcedureAddress.restype = NTSTATUS
        ntdll.LdrGetProcedureAddress.argtypes = [
            PVOID, ctypes.POINTER(ANSI_STRING), wintypes.USHORT, ctypes.POINTER(PVOID)
        ]
        ntdll.RtlAddFunctionTable.restype = wintypes.BOOL
        ntdll.RtlAddFunctionTable.argtypes = [PVOID, wintypes.DWORD, ctypes.c_ulonglong]

    @staticmethod
    def check(status: int, msg: str) -> None:
        if status < 0:
            raise MapError(f"{msg} (NTSTATUS 0x{status & 0xFFFFFFFF:08X})")

    def allocate(self, preferred: int, size: int) -> int:
        region = SIZE_T(size)
        base = PVOID(preferred)
        st = ntdll.NtAllocateVirtualMemory(
            self.CURRENT_PROCESS, ctypes.byref(base), 0, ctypes.byref(region),
            MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE,
        )
        if st == 0xC0000018:
            base = PVOID(None)
            region = SIZE_T(size)
            st = ntdll.NtAllocateVirtualMemory(
                self.CURRENT_PROCESS, ctypes.byref(base), 0, ctypes.byref(region),
                MEM_COMMIT | MEM_RESERVE, PAGE_READWRITE,
            )
        self.check(st, "NtAllocateVirtualMemory")
        return int(base.value or 0)

    def free(self, base: int) -> None:
        addr = PVOID(base)
        region = SIZE_T(0)
        self.check(
            ntdll.NtFreeVirtualMemory(
                self.CURRENT_PROCESS, ctypes.byref(addr), ctypes.byref(region), MEM_RELEASE
            ),
            "NtFreeVirtualMemory",
        )

    def protect(self, addr: int, size: int, prot: int) -> None:
        base = PVOID(addr)
        region = SIZE_T(size)
        old = ULONG()
        self.check(
            ntdll.NtProtectVirtualMemory(
                self.CURRENT_PROCESS, ctypes.byref(base), ctypes.byref(region), prot, ctypes.byref(old)
            ),
            "NtProtectVirtualMemory",
        )

    def flush_icache(self, addr: int, size: int) -> None:
        self.check(
            ntdll.NtFlushInstructionCache(self.CURRENT_PROCESS, PVOID(addr), SIZE_T(size)),
            "NtFlushInstructionCache",
        )

    def load_dll(self, name: str) -> int:
        wide = (name if name.lower().endswith(".dll") else name + ".dll").encode("utf-16-le") + b"\0\x00"
        buf = ctypes.create_string_buffer(wide)
        us = UNICODE_STRING(len(wide) - 2, len(wide), ctypes.cast(buf, wintypes.LPWSTR))
        handle = PVOID()
        self.check(
            ntdll.LdrLoadDll(None, None, ctypes.byref(us), ctypes.byref(handle)),
            f"LdrLoadDll {name}",
        )
        self._keepalive = buf
        return int(handle.value or 0)

    def get_proc(self, module: int, name: Optional[bytes] = None, ordinal: Optional[int] = None) -> int:
        proc = PVOID()
        if ordinal is not None:
            st = ntdll.LdrGetProcedureAddress(
                PVOID(module), None, wintypes.USHORT(ordinal), ctypes.byref(proc)
            )
            label = f"#{ordinal}"
        else:
            assert name is not None
            buf = ctypes.create_string_buffer(name + b"\0")
            astr = ANSI_STRING(len(name), len(name) + 1, ctypes.cast(buf, ctypes.c_char_p))
            st = ntdll.LdrGetProcedureAddress(
                PVOID(module), ctypes.byref(astr), wintypes.USHORT(0), ctypes.byref(proc)
            )
            label = name.decode(errors="replace")
            self._keepalive = buf
        self.check(st, f"LdrGetProcedureAddress {label}")
        return int(proc.value or 0)


native = Native()
msvcrt.memset.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_size_t]
msvcrt.memset.restype = ctypes.c_void_p


class PreparedPackage:
    def __init__(
        self,
        *,
        image_base: int,
        size_of_image: int,
        entry_rva: int,
        is_dll: bool,
        arch: Arch,
        image: bytes,
        meta: dict[str, Any],
    ) -> None:
        self.image_base = image_base
        self.size_of_image = size_of_image
        self.entry_rva = entry_rva
        self.is_dll = is_dll
        self.arch = arch
        self.image = image
        self.meta = meta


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
    arch = Arch(data[29])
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
        arch=arch,
        image=image,
        meta=meta,
    )


def _xor_crypt(data: bytes, key: str) -> bytes:
    if not key:
        return data
    kb = hashlib.sha256(key.encode()).digest()
    return bytes(b ^ kb[i % len(kb)] for i, b in enumerate(data))


def fetch_sync_package(
    url: str,
    *,
    api_key: str = "",
    payload_key: str = "",
    timeout: float = 60.0,
) -> bytes:
    headers = {"User-Agent": "SyncClient/1.0", "Accept-Encoding": "gzip"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read()
    except urllib.error.HTTPError as exc:
        raise MapError(f"sync HTTP {exc.code}") from exc
    except http.client.RemoteDisconnected as exc:
        raise MapError("server dropped connection") from exc
    except urllib.error.URLError as exc:
        raise MapError(f"sync failed: {exc.reason}") from exc
    if body[:2] == b"\x1f\x8b":
        body = gzip.decompress(body)
    return _xor_crypt(body, payload_key)


def _section_protection(characteristics: int) -> int:
    executable = bool(characteristics & IMAGE_SCN_MEM_EXECUTE)
    readable = bool(characteristics & IMAGE_SCN_MEM_READ)
    writable = bool(characteristics & IMAGE_SCN_MEM_WRITE)
    if executable and writable:
        return PAGE_EXECUTE_READWRITE
    if executable and readable:
        return PAGE_EXECUTE_READ
    if executable:
        return PAGE_EXECUTE
    if writable:
        return PAGE_READWRITE
    if readable:
        return PAGE_READONLY
    return PAGE_NOACCESS


class ServerClientMapper:
    def __init__(self, pkg: PreparedPackage, *, verbose: bool = False) -> None:
        self.pkg = pkg
        self.verbose = verbose
        self.arch = pkg.arch
        self.ptr_size = 8 if pkg.arch == Arch.X64 else 4
        host64 = struct.calcsize("P") == 8
        if pkg.arch == Arch.X64 and not host64:
            raise MapError("x64 PE requires 64-bit Python")
        self.base: Optional[int] = None
        self.delta = 0
        self.is_dll = pkg.is_dll
        self._modules: dict[str, int] = {}

    def _log(self, msg: str) -> None:
        if self.verbose:
            print(msg)

    def _copy(self, dest: int, data: bytes) -> None:
        if not data:
            return
        buf = (ctypes.c_char * len(data)).from_buffer_copy(data)
        ctypes.memmove(ctypes.c_void_p(dest), buf, len(data))

    def _read_u32(self, addr: int) -> int:
        return ctypes.c_uint.from_address(addr).value

    def _write_u32(self, addr: int, value: int) -> None:
        ctypes.c_uint.from_address(addr).value = value & 0xFFFFFFFF

    def _read_u64(self, addr: int) -> int:
        return ctypes.c_ulonglong.from_address(addr).value

    def _write_u64(self, addr: int, value: int) -> None:
        ctypes.c_ulonglong.from_address(addr).value = value & 0xFFFFFFFFFFFFFFFF

    def _read_ptr(self, addr: int) -> int:
        return self._read_u64(addr) if self.arch == Arch.X64 else self._read_u32(addr)

    def _write_ptr(self, addr: int, value: int) -> None:
        if self.arch == Arch.X64:
            self._write_u64(addr, value)
        else:
            self._write_u32(addr, value)

    def _apply_relocs(self, image: bytearray) -> int:
        if self.delta == 0:
            return 0
        count = 0
        for rva, kind in self.pkg.meta.get("relocs", []):
            if kind == IMAGE_REL_BASED_DIR64 and self.arch == Arch.X64:
                val = struct.unpack_from("<Q", image, rva)[0]
                struct.pack_into("<Q", image, rva, (val + self.delta) & 0xFFFFFFFFFFFFFFFF)
                count += 1
            elif kind == IMAGE_REL_BASED_HIGHLOW and self.arch == Arch.X86:
                val = struct.unpack_from("<I", image, rva)[0]
                struct.pack_into("<I", image, rva, (val + self.delta) & 0xFFFFFFFF)
                count += 1
        return count

    def _sync_headers(self, image: bytearray) -> None:
        if self.delta == 0 or self.base is None:
            return
        ib_off = int(self.pkg.meta.get("ib_off", 0))
        if not ib_off:
            return
        if self.arch == Arch.X64:
            struct.pack_into("<Q", image, ib_off, self.base)
        else:
            struct.pack_into("<I", image, ib_off, self.base & 0xFFFFFFFF)

    def _load_module(self, name: str) -> int:
        key = name.lower()
        if key not in self._modules:
            self._modules[key] = native.load_dll(name)
        return self._modules[key]

    def _resolve_group(self, dll: str, thunks: list[dict[str, Any]], hmod_rva: int = 0) -> int:
        assert self.base is not None
        h = self._load_module(dll)
        if hmod_rva:
            self._write_ptr(self.base + hmod_rva, h)
        n = 0
        for t in thunks:
            if "ord" in t:
                proc = native.get_proc(h, None, int(t["ord"]))
            else:
                proc = native.get_proc(h, str(t["name"]).encode("ascii"), None)
            self._write_ptr(self.base + int(t["iat"]), proc)
            n += 1
        return n

    def _resolve_imports(self) -> None:
        total = 0
        for entry in self.pkg.meta.get("imports", []):
            total += self._resolve_group(entry["dll"], entry.get("thunks", []))
        self._log(f"imports={total}")
        total = 0
        for entry in self.pkg.meta.get("delay", []):
            total += self._resolve_group(entry["dll"], entry.get("thunks", []), int(entry.get("hmod", 0)))
        if total:
            self._log(f"delay={total}")

    def _set_protections(self) -> None:
        assert self.base is not None
        for sec in self.pkg.meta.get("sections", []):
            native.protect(self.base + int(sec["va"]), int(sec["vsz"]), _section_protection(int(sec["ch"])))

    def _register_exceptions(self) -> None:
        if self.arch != Arch.X64 or self.base is None:
            return
        va = int(self.pkg.meta.get("exc_va", 0))
        size = int(self.pkg.meta.get("exc_sz", 0))
        if not va or not size:
            return
        count = size // 12
        if not ntdll.RtlAddFunctionTable(self.base + va, count, ctypes.c_ulonglong(self.base)):
            self._log("warn: RtlAddFunctionTable failed")
        else:
            self._log(f"exceptions={count}")

    def _run_tls(self, reason: int) -> None:
        if self.base is None:
            return
        tls_rva = int(self.pkg.meta.get("tls_rva", 0))
        if not tls_rva:
            return
        cb = self.base + tls_rva
        fn_type = ctypes.CFUNCTYPE(None, wintypes.LPVOID, wintypes.DWORD, wintypes.LPVOID)
        i = 0
        while True:
            p = self._read_ptr(cb + i * self.ptr_size)
            if p == 0:
                break
            fn_type(p)(self.base, reason, None)
            i += 1
        if i:
            self._log(f"tls={i}")

    def _call_entry(self) -> None:
        assert self.base is not None
        ep = self.base + self.pkg.entry_rva
        if self.is_dll:
            fn = ctypes.CFUNCTYPE(wintypes.BOOL, wintypes.HMODULE, wintypes.DWORD, wintypes.LPVOID)(ep)
            if not fn(self.base, DLL_PROCESS_ATTACH, None):
                raise MapError("DllMain failed")
            return
        sub = int(self.pkg.meta.get("subsystem", 2))
        if sub == 3:
            ctypes.CFUNCTYPE(wintypes.INT)(ep)()
        else:
            ctypes.CFUNCTYPE(
                wintypes.INT, wintypes.HINSTANCE, wintypes.HINSTANCE, wintypes.LPWSTR, wintypes.INT
            )(ep)(self.base, None, None, 1)

    def unmap(self) -> None:
        if not self.base:
            return
        if self.is_dll:
            try:
                self._run_tls(0)
                ep = self.base + self.pkg.entry_rva
                ctypes.CFUNCTYPE(wintypes.BOOL, wintypes.HMODULE, wintypes.DWORD, wintypes.LPVOID)(ep)(
                    self.base, 0, None
                )
            except Exception:
                pass
        native.free(self.base)
        self.base = None

    def map_image(self, *, run_entry: bool = True) -> int:
        try:
            self.base = native.allocate(self.pkg.image_base, self.pkg.size_of_image)
            self.delta = self.base - self.pkg.image_base
            image = bytearray(self.pkg.image)
            n = self._apply_relocs(image)
            self._sync_headers(image)
            self._copy(self.base, bytes(image))
            self._log(f"relocs={n} delta=0x{self.delta:X}")
            self._resolve_imports()
            self._set_protections()
            self._register_exceptions()
            native.flush_icache(self.base, self.pkg.size_of_image)
            self._run_tls(DLL_PROCESS_ATTACH)
            if self.verbose:
                print(f"base=0x{self.base:X} delta=0x{self.delta:X}")
            if run_entry:
                self._call_entry()
            return self.base
        except Exception:
            self.unmap()
            raise


def map_from_server(
    url: str,
    *,
    api_key: str = "",
    payload_key: str = "",
    verbose: bool = False,
    run_entry: bool = True,
) -> int:
    pkg = unpack_package(fetch_sync_package(url, api_key=api_key, payload_key=payload_key))
    return ServerClientMapper(pkg, verbose=verbose).map_image(run_entry=run_entry)
