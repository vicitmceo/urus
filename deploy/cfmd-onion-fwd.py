#!/usr/bin/env python3
"""Edge → middle.onion. Keeps a warm HS circuit so 10KB is not a 20s rendezvous."""
import os, select, socket, struct, sys, threading, time

SOCKS = ("127.0.0.1", 9050)
LISTEN = ("127.0.0.1", 18080)
DST_PORT = 80
SPARES = 2
REFRESH = 18.0

_lock = threading.Lock()
_spares = []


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
    s.settimeout(20)
    s.sendall(b"\x05\x01\x00")
    if s.recv(2) != b"\x05\x00":
        s.close()
        raise OSError("socks auth")
    hb = host.encode("ascii")
    s.sendall(b"\x05\x01\x00\x03" + bytes([len(hb)]) + hb + struct.pack("!H", DST_PORT))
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


def connect_any():
    last = None
    for host in onions():
        try:
            return socks_connect(host)
        except OSError as e:
            last = e
    if last:
        raise last
    raise OSError("no onion")


def _close(s):
    try:
        s.close()
    except OSError:
        pass


def take_up():
    with _lock:
        while _spares:
            s = _spares.pop()
            try:
                s.setblocking(True)
                return s
            except OSError:
                _close(s)
    return connect_any()


def put_spare(s):
    with _lock:
        if len(_spares) >= SPARES:
            _close(s)
            return
        _spares.append(s)


def fill_spares():
    while True:
        with _lock:
            need = SPARES - len(_spares)
        for _ in range(max(0, need)):
            try:
                put_spare(connect_any())
            except OSError as e:
                print("warm fail", e, file=sys.stderr)
                break
        time.sleep(REFRESH)
        # drop and rebuild so the HS circuit stays dirty
        with _lock:
            old = list(_spares)
            _spares.clear()
        for s in old:
            _close(s)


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
        _close(a)
        _close(b)


def handle(cs: socket.socket) -> None:
    try:
        up = take_up()
    except OSError as e:
        print("fwd fail", e, file=sys.stderr)
        _close(cs)
        return
    threading.Thread(target=fill_now, daemon=True).start()
    pipe(cs, up)


def fill_now():
    try:
        put_spare(connect_any())
    except OSError:
        pass


def main() -> None:
    if not onions():
        print("no onions in /etc/cfmd-onion", file=sys.stderr)
        sys.exit(1)
    threading.Thread(target=fill_spares, daemon=True).start()
    ls = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    ls.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    ls.bind(LISTEN)
    ls.listen(128)
    print("listen", LISTEN, "via", onions(), "warm", SPARES, flush=True)
    while True:
        cs, _ = ls.accept()
        threading.Thread(target=handle, args=(cs,), daemon=True).start()


if __name__ == "__main__":
    os.chdir("/")
    main()
