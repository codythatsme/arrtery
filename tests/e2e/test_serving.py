"""The app itself: the right bytes with the right headers, to browsers near and phones far away."""
import concurrent.futures
import gzip
import hashlib
import http.client
import json
import os
import socket
import time
import unittest

from harness import E2E, call

PAGE = b"<!DOCTYPE html><title>arrtery</title>" + b"<p>hello</p>" * 100
CODE = b"export default 7;" * 1000


def make_site(folder, **more):
    """What ui/build.py makes, but small. The .br are not real brotli: nobody here unpacks them."""
    os.makedirs(folder)
    rows = []
    for name, body in {"index.html": PAGE, "app.0123456789ab.js": CODE, "app.0123456789ab.wasm": b"\0asm" + b"\1" * 5000, "icon.0123456789ab.png": b"png", **more}.items():
        row = {"name": name, "bytes": len(body), "forever": name != "index.html"}
        with open(os.path.join(folder, name), "wb") as f:
            f.write(body)
        if not name.endswith((".png", ".bin")):
            for end, small in ((".gz", gzip.compress(body)), (".br", b"brotli:" + hashlib.sha256(body).digest())):
                with open(os.path.join(folder, name + end), "wb") as f:
                    f.write(small)
                row[end[1:]] = len(small)
        rows.append(row)
    with open(os.path.join(folder, "files.json"), "w") as f:
        json.dump({"scripts": ["sha256-abc="], "files": rows}, f)


class WithTheApp(E2E):
    starts = False
    more = {}

    def setUp(self):
        super().setUp()
        self.web = os.path.join(self.folder, "web")
        make_site(self.web, **self.more)
        self.server.env["ARRTERY_WEB"] = self.web
        self.server.start()

    def get(self, path, method="GET", **headers):
        return call(self.server.port, method, path, headers={k.replace("_", "-"): v for k, v in headers.items()})


class Serving(WithTheApp):
    def test_the_page(self):
        a = self.get("/")
        self.assertEqual((a.status, a.body), (200, PAGE))
        self.assertEqual(a.headers["Content-Type"], "text/html; charset=utf-8")
        self.assertEqual(a.headers["Cache-Control"], "no-cache")
        self.assertIn("'sha256-abc='", a.headers["Content-Security-Policy"])
        self.assertIn("frame-ancestors 'none'", a.headers["Content-Security-Policy"])
        self.assertEqual(a.headers["X-Content-Type-Options"], "nosniff")
        self.assertEqual(self.get("/index.html").body, PAGE)

    def test_the_smallest_copy_a_browser_takes(self):
        for name, kind in (("app.0123456789ab.wasm", "application/wasm"), ("app.0123456789ab.js", "text/javascript; charset=utf-8")):
            br, gz, plain = (self.get("/" + name, Accept_Encoding=e) for e in ("gzip, deflate, br, zstd", "gzip", "identity"))
            self.assertTrue(br.body.startswith(b"brotli:"))
            self.assertEqual(gzip.decompress(gz.body), plain.body)
            self.assertEqual([a.headers["Content-Encoding"] for a in (br, gz, plain)], ["br", "gzip", None])
            for a in (br, gz, plain):
                self.assertEqual((a.headers["Content-Type"], a.headers["Vary"]), (kind, "Accept-Encoding"))
                self.assertIn("immutable", a.headers["Cache-Control"])
                self.assertEqual(int(a.headers["Content-Length"]), len(a.body))
            self.assertEqual(len({a.headers["ETag"] for a in (br, gz, plain)}), 3)

    def test_nothing_is_sent_twice(self):
        for path in ("/", "/app.0123456789ab.wasm"):
            first = self.get(path, Accept_Encoding="br")
            again = self.get(path, Accept_Encoding="br", If_None_Match=first.headers["ETag"])
            self.assertEqual((again.status, again.body, again.headers["ETag"]), (304, b"", first.headers["ETag"]))
            self.assertEqual(self.get(path, Accept_Encoding="gzip", If_None_Match=first.headers["ETag"]).status, 200)

    def test_only_the_head(self):
        a = self.get("/app.0123456789ab.wasm", method="HEAD")
        self.assertEqual((a.status, a.body, a.headers["Content-Length"]), (200, b"", "5004"))

    def test_only_what_belongs_to_the_app(self):
        with open(os.path.join(self.folder, "secret"), "w") as f:
            f.write("secret")
        for path in ("/files.json", "/app.0123456789ab.js.br", "/secret", "/../secret", "/%2e%2e/secret", "/..%2fsecret", "/js", "//secret"):
            with self.subTest(path):
                a = self.get(path)
                self.assertIn(a.status, (400, 404))
                self.assertNotIn(b"secret", a.body)

    def test_a_file_that_goes_away_is_one_line_in_the_log(self):
        os.remove(os.path.join(self.web, "app.0123456789ab.js"))
        self.assertEqual(self.get("/app.0123456789ab.js").status, 500)
        self.assertEqual(len([line for line in self.server.tail().splitlines() if "problem: " in line and "app.0123456789ab.js" in line]), 1)
        self.assertEqual(self.get("/").status, 200)


class WithoutTheApp(E2E):
    starts = False

    def test_everything_else_works(self):
        self.server.env["ARRTERY_WEB"] = os.path.join(self.folder, "nowhere")
        self.server.start()
        self.assertEqual(self.api("GET", "/api/state")["setup"], "owner")
        self.assertEqual(call(self.server.port, "GET", "/").status, 503)
        self.assertIn("problem: The app is not in", self.server.tail())


class FarAway(WithTheApp):
    """Blood would cut an answer off after 30 seconds, or at 16 megabytes. This one is larger and takes longer."""
    big = os.urandom(1 << 20) * 20
    more = {"big.0123456789ab.bin": big}

    def all_of_it(self, times):
        with concurrent.futures.ThreadPoolExecutor(times) as pool:
            for a in pool.map(lambda _: self.get("/big.0123456789ab.bin"), range(times)):
                self.assertEqual((a.status, len(a.body)), (200, len(self.big)), a if len(a.body) < 1000 else "")
                self.assertEqual(hashlib.sha256(a.body).digest(), hashlib.sha256(self.big).digest())

    def test_a_slow_phone_gets_everything_and_holds_nobody_up(self):
        line = socket.create_connection(("127.0.0.1", self.server.port), 60)
        self.addCleanup(line.close)
        line.sendall(b"GET /api/events HTTP/1.1\r\nHost: x\r\n\r\n")
        s = socket.socket()
        self.addCleanup(s.close)
        s.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, 32768)       # or the kernel takes most of it at once
        s.settimeout(30)
        s.connect(("127.0.0.1", self.server.port))
        # Kept open, as a browser does. With "Connection: close" Blood only minds a reader that has stopped altogether.
        s.sendall(b"GET /big.0123456789ab.bin HTTP/1.1\r\nHost: x\r\n\r\n")
        began, got, slowest = time.monotonic(), bytearray(), 0
        while time.monotonic() - began < 33:                           # 100 kB a second
            got += s.recv(10000)
            asked = time.monotonic()
            if len(got) % 10 == 0:
                self.api("GET", "/api/state")
                slowest = max(slowest, time.monotonic() - asked)
            time.sleep(0.1)
        # Whatever the kernel holds on its way is far less than what is left, so the server is still at it.
        self.assertLess(len(got), len(self.big) // 2)
        whole = got.index(b"\r\n\r\n") + 4 + len(self.big)
        while len(got) < whole:
            more = s.recv(1 << 16)
            if not more:
                break
            got += more
        head, _, body = bytes(got).partition(b"\r\n\r\n")
        self.assertIn(b"200 OK", head)
        self.assertEqual(len(body), len(self.big))
        self.assertEqual(hashlib.sha256(body).digest(), hashlib.sha256(self.big).digest())
        self.assertLess(slowest, 5)
        line.settimeout(5)
        said = line.recv(65536)
        self.assertIn(b"text/event-stream", said)
        self.assertRegex(said.partition(b"\r\n\r\n")[2], rb"(?m)^:", "a silent line needs a sign of life, or a proxy ends it")

    def test_a_phone_that_stops_reading_does_not_keep_it_from_stopping(self):
        s = socket.create_connection(("127.0.0.1", self.server.port), 10)
        self.addCleanup(s.close)
        s.sendall(b"GET /big.0123456789ab.bin HTTP/1.1\r\nHost: x\r\n\r\n")
        s.recv(1000)
        began = time.monotonic()
        self.server.stop()
        self.assertLess(time.monotonic() - began, 8)

    def test_when_the_network_has_no_memory_an_answer_is_cut_and_never_wrong(self):
        """A busy Mac fails like this now and then. Whoever sends the rest again sends some of it twice."""
        self.server.stop()
        self.server.on_a_sick_host()
        self.server.start()
        whole = cut = 0
        for _ in range(8):
            try:
                a = self.get("/big.0123456789ab.bin")
                self.assertEqual(hashlib.sha256(a.body).digest(), hashlib.sha256(self.big).digest())
                whole += 1
            except (http.client.IncompleteRead, ConnectionResetError):
                cut += 1
        said = [line for line in self.server.tail().splitlines() if "problem:" in line]
        self.assertGreater(cut, 0)
        self.assertEqual(len(said), cut)
        self.assertIn("no memory left for the network", said[0])
        self.assertTrue(self.server.alive())

    def test_many_at_once(self):
        self.all_of_it(8)


if __name__ == "__main__":
    unittest.main()
