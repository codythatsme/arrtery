#!/usr/bin/env python3
"""A website that behaves badly on request, for web_tests.blood. It listens on this machine only.

It prints one line of JSON, its ports and the file of its certificate authority, and ends when its input closes, so
it cannot outlive the test that started it. The certificates are made anew each time and thrown away.
"""
import base64
import datetime
import gzip
import hashlib
import http.server
import json
import os
import pathlib
import socket
import socketserver
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse

DESK = """
[ca]
default_ca = desk
[desk]
database = {d}/index
serial = {d}/serial
new_certs_dir = {d}
certificate = {d}/ca.pem
private_key = {d}/ca.key
default_md = sha256
policy = any
unique_subject = no
[any]
commonName = supplied
[here]
subjectAltName = DNS:localhost, IP:127.0.0.1
extendedKeyUsage = serverAuth
[elsewhere]
subjectAltName = DNS:elsewhere.example
extendedKeyUsage = serverAuth
[req]
distinguished_name = name
[name]
[authority]
basicConstraints = critical, CA:TRUE
keyUsage = critical, keyCertSign, cRLSign
subjectKeyIdentifier = hash
"""


def certificates(d: str) -> dict:
    """Files with a certificate and its key: a good one, one out of date, one for another name, one nobody vouches for."""
    folder = pathlib.Path(d)
    (folder / "desk.cnf").write_text(DESK.format(d=d))
    (folder / "index").write_text("")
    (folder / "serial").write_text("1000\n")

    def openssl(*words: str) -> None:
        subprocess.run(["openssl", *words], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, cwd=d)

    def authority(name: str) -> None:
        openssl("req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", f"{name}.key", "-out", f"{name}.pem",
                "-days", "2", "-subj", f"/CN={name}", "-config", "desk.cnf", "-extensions", "authority")

    authority("ca")
    authority("stranger")
    openssl("req", "-newkey", "rsa:2048", "-nodes", "-keyout", "site.key", "-out", "site.csr", "-subj", "/CN=site",
            "-config", "desk.cnf")
    key = (folder / "site.key").read_text()
    today = datetime.datetime.now(datetime.timezone.utc)
    made = {}
    for name, section, first, last, more in [
        ("good", "here", -1, 2, []),
        ("old", "here", -9, -2, []),
        ("elsewhere", "elsewhere", -1, 2, []),
        ("stranger", "here", -1, 2, ["-cert", "stranger.pem", "-keyfile", "stranger.key"]),
    ]:
        day = [(today + datetime.timedelta(days=n)).strftime("%Y%m%d%H%M%SZ") for n in (first, last)]
        openssl("ca", "-config", "desk.cnf", "-batch", "-notext", "-in", "site.csr", "-out", f"{name}-site.pem",
                "-startdate", day[0], "-enddate", day[1], "-extensions", section, *more)
        both = folder / f"{name}-both.pem"
        both.write_text((folder / f"{name}-site.pem").read_text() + key)
        made[name] = str(both)
    return made


def fingerprint(d: str) -> str:
    """Of the key all of them have, by OpenSSL alone: the way "openssl pkey … | openssl dgst -sha256" makes it."""
    key = subprocess.run(["openssl", "pkey", "-in", "site.key", "-pubout", "-outform", "DER"], check=True, capture_output=True, cwd=d).stdout
    return "sha256//" + base64.b64encode(hashlib.sha256(key).digest()).decode()


class Page(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, *_: object) -> None:
        pass

    def reply(self, status: int, body: bytes = b"", **headers: str) -> None:
        self.send_response(status)
        for key, value in headers.items():
            self.send_header(key.replace("_", "-"), value)
        # These two have no body. Sent anyway, it would be taken for the start of the next answer.
        bare = status in (204, 304)
        if not bare:
            self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD" and not bare:
            self.wfile.write(body)

    def answer(self) -> None:
        size = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(size)
        url = urllib.parse.urlsplit(self.path)
        HEARD.append(self.path)
        ask = dict(urllib.parse.parse_qsl(url.query, keep_blank_values=True))
        what = url.path.strip("/")
        if what == "echo":
            seen = {"method": self.command, "path": self.path, "body": body.decode("latin-1"),
                    "headers": [{"key": k.lower(), "value": v} for k, v in self.headers.items()], "visits": self.server.visits}
            self.reply(200, json.dumps(seen).encode(), Content_Type="application/json", X_Empty="")
        elif what == "offered":
            self.reply(200, " ".join(sorted(OFFERED)).encode())
        elif what == "heard":
            self.reply(200, " ".join(HEARD).encode())
        elif what == "status":
            self.reply(int(ask["is"]), b"as you wish")
        elif what == "to":
            self.reply(int(ask.get("status", 302)), b"over there", Location=ask["url"])
        elif what == "hops":
            left, seconds = int(ask["left"]), ask.get("seconds", "0")
            time.sleep(float(seconds))
            self.reply(200, b"arrived") if left == 0 else self.reply(302, Location=f"/hops?left={left - 1}&seconds={seconds}")
        elif what == "slow":
            time.sleep(float(ask["seconds"]))
            self.reply(200, b"at last")
        elif what == "drip":  # never silent for long, and never done
            self.send_response(200)
            self.end_headers()
            while True:
                self.wfile.write(b".")
                time.sleep(0.05)
        elif what == "huge":
            self.send_response(200)
            self.end_headers()
            for _ in range(int(ask["mb"])):
                self.wfile.write(b"x" * 1048576)
            self.close_connection = True
        elif what == "packed":
            self.reply(200, gzip.compress(b"z" * int(ask["bytes"])), Content_Encoding="gzip", X_Kept="yes")
        elif what == "half":
            self.send_response(200)
            self.send_header("Content-Length", "1000")
            self.end_headers()
            self.wfile.write(b"only this")
            self.close_connection = True
        elif what == "nothing":
            self.close_connection = True
        elif what == "heads":  # more than anybody needs
            self.send_response(200)
            for i in range(90):
                self.send_header(f"X-{i}", "y" * 6000)
            self.end_headers()
        else:
            self.reply(404)

    do_GET = do_POST = do_PUT = do_DELETE = do_HEAD = do_PATCH = answer


class Site(socketserver.ThreadingTCPServer):
    """Not Python's own HTTPServer: it asks for the full name of this machine, which can take half a minute on a Mac."""
    allow_reuse_address = True
    daemon_threads = True
    request_queue_size = 64  # python waits for five, and turns the sixth away
    visits = 0

    def finish_request(self, request: socket.socket, address: object) -> None:
        self.visits += 1
        try:
            super().finish_request(request, address)
        except OSError:
            pass  # they left, which is what most of these tests are about

    def handle_error(self, *_: object) -> None:
        pass


class SafeSite(Site):
    context: ssl.SSLContext

    def finish_request(self, request: socket.socket, address: object) -> None:
        try:
            request = self.context.wrap_socket(request, server_side=True)
        except OSError:
            return
        super().finish_request(request, address)


HEARD = []  # every address that was asked for, whoever asked
OFFERED = []  # the versions of TLS that whoever came to "eavesdrop" last was ready to speak


def eavesdrop(door: socket.socket) -> None:
    """Reads how somebody begins to speak TLS, and hangs up. RFC 8446, 4.1.2 and 4.2.1."""
    while True:
        guest, _ = door.accept()
        with guest:
            hello = guest.recv(65536)[5:]
        at = 4 + 2 + 32
        at += 1 + hello[at]  # the session
        at += 2 + int.from_bytes(hello[at:at + 2], "big")  # the ciphers
        at += 1 + hello[at]  # the ways to pack
        at += 2
        OFFERED[:] = [hello[4:6].hex()]
        while at + 4 <= len(hello):
            kind, size = (int.from_bytes(hello[at + k:at + k + 2], "big") for k in (0, 2))
            if kind == 43:
                all_of = hello[at + 5:at + 4 + size]
                # Some offer versions that do not exist, to keep servers honest: 0x?a?a.
                OFFERED[:] = [v.hex() for v in (all_of[k:k + 2] for k in range(0, len(all_of), 2)) if v[0] & 15 != 10]
            at += 4 + size


def gibberish(door: socket.socket) -> None:
    while True:
        guest, _ = door.accept()
        guest.recv(1000)
        guest.sendall(b"220 mail.example ready, and no website at all\r\n")
        guest.close()


def main() -> None:
    with tempfile.TemporaryDirectory() as d:
        tls = "--plain" not in sys.argv
        ports = dict(good=0, old=0, elsewhere=0, stranger=0)

        def open_site(name: str, site: Site) -> None:
            ports[name] = site.server_address[1]
            threading.Thread(target=site.serve_forever, daemon=True).start()

        open_site("plain", Site(("127.0.0.1", 0), Page))
        open_site("other", Site(("127.0.0.1", 0), Page))
        for name, file in (certificates(d) if tls else {}).items():
            site = SafeSite(("127.0.0.1", 0), Page)
            site.context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            site.context.load_cert_chain(file)
            open_site(name, site)
        door = socket.create_server(("127.0.0.1", 0))
        ports["gibberish"] = door.getsockname()[1]
        threading.Thread(target=gibberish, args=(door,), daemon=True).start()
        ear = socket.create_server(("127.0.0.1", 0))
        ports["eavesdrop"] = ear.getsockname()[1]
        threading.Thread(target=eavesdrop, args=(ear,), daemon=True).start()
        mute = socket.create_server(("127.0.0.1", 0))  # it takes connections and never says a word
        ports["mute"] = mute.getsockname()[1]
        with socket.socket() as shut:  # a port where nobody listens
            shut.bind(("127.0.0.1", 0))
            ports["shut"] = shut.getsockname()[1]
            print(json.dumps({**ports, "trust": f"{d}/ca.pem" if tls else "", "print": fingerprint(d) if tls else ""}), flush=True)
            sys.stdin.read()
    os._exit(0)  # its threads still listen, and Python must not trip over one that is just saying something


main()
