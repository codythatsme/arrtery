#!/usr/bin/env python3
"""A news server that only knows one post and hands it out as fast as this machine can: something to weigh the engine with.

    server.py MEGABYTES FILE.nzb [CERTIFICATE.pem]

It prints its port and writes the list, and ends when its input does. With a third name it speaks TLS, and leaves a
certificate for this machine there.

All articles have the same bytes in them, so that nothing has to be made while somebody waits.
"""
import re
import socket
import ssl
import subprocess
import sys
import threading
import zlib

ARTICLE = 716800
FILE = 100 * ARTICLE


def encoded(raw):
    out, line = bytearray(), bytearray()
    for b in raw:
        c = (b + 42) & 255
        if c in (0, 10, 13, 61):
            line += bytes((61, (c + 64) & 255))
        else:
            if not line and c == 46:
                line += b"."
            line.append(c)
        if len(line) >= 128:
            out += line + b"\r\n"
            line = bytearray()
    return bytes(out + (line + b"\r\n" if line else b""))


def main():
    megabytes, path = int(sys.argv[1]), sys.argv[2]
    # Not random, so that it can be made in a second: a run of bytes that has all of them in it.
    raw = bytes((i * 31 + (i >> 8) * 17) & 255 for i in range(ARTICLE))
    body, crc = encoded(raw), zlib.crc32(raw)
    parts = max(1, megabytes * 1000000 // ARTICLE)
    files = [min(100, parts - at) for at in range(0, parts, 100)]
    with open(path, "w") as f:
        f.write('<?xml version="1.0" encoding="UTF-8"?>\n<nzb xmlns="http://www.newzbin.com/DTD/2003/nzb">')
        for i, n in enumerate(files):
            f.write('<file date="1700000000" subject="&quot;weighed.{:03d}.mkv&quot; yEnc (1/{})"><groups><group>a.b</group></groups><segments>'.format(i, n))
            for k in range(n):
                f.write('<segment bytes="{}" number="{}">{}.{}.{}@weighed.example</segment>'.format(len(body), k + 1, i, k, n))
            f.write("</segments></file>")
        f.write("</nzb>")

    def serve(guest):
        guest.sendall(b"200 as fast as it goes\r\n")
        held = b""
        while True:
            some = guest.recv(65536)
            if not some:
                return
            held += some
            *lines, held = held.split(b"\r\n")
            for line in lines:
                word = line.split(b" ")[0]
                if word == b"AUTHINFO":
                    guest.sendall(b"281 welcome\r\n")
                elif word == b"STAT":
                    guest.sendall(b"223 0 <x>\r\n")
                elif word == b"BODY":
                    i, k, n = (int(x) for x in re.match(rb"BODY <(\d+)\.(\d+)\.(\d+)@", line).groups())
                    guest.sendall("222 0 <x>\r\n=ybegin part={0} total={1} line=128 size={2} name=weighed.{3:03d}.mkv\r\n=ypart begin={4} end={5}\r\n".format(k + 1, n, n * ARTICLE, i, k * ARTICLE + 1, (k + 1) * ARTICLE).encode())
                    guest.sendall(body)
                    guest.sendall("=yend size={} part={} pcrc32={:08x}\r\n.\r\n".format(ARTICLE, k + 1, crc).encode())
                elif word == b"QUIT":
                    return

    guard = None
    if len(sys.argv) > 3:
        pem = sys.argv[3]
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", pem + ".key", "-out", pem, "-days", "2", "-subj", "/CN=localhost",
                        "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1"], check=True, stderr=subprocess.DEVNULL)
        guard = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        guard.load_cert_chain(pem, pem + ".key")
    door = socket.create_server(("127.0.0.1", 0), backlog=64)
    print(door.getsockname()[1], flush=True)

    def answer():
        while True:
            guest, _ = door.accept()
            threading.Thread(target=lambda g: serve(guard.wrap_socket(g, server_side=True) if guard else g), args=(guest,), daemon=True).start()
    threading.Thread(target=answer, daemon=True).start()
    sys.stdin.read()


main()
