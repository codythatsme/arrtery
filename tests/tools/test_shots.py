"""The picture taker, on a page the world has anyway and on pages that are broken."""
import pathlib
import shutil
import struct
import sys
import tempfile
import threading
import unittest
import http.server

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path[:0] = [str(ROOT / "tools"), str(ROOT / "tests" / "world")]
import fetch        # noqa: E402
import shots        # noqa: E402
from case import WorldCase      # noqa: E402

CHROME = (fetch.TOOLS / ("chrome-" + fetch.pins.CHROME)).is_dir()
PAGES = {"/empty": "", "/throws": "<p>hi</p><script>setTimeout(() => { throw new Error('on purpose') })</script>", "/good": "<h1>Hello</h1><button disabled>Wait</button>"}


@unittest.skipUnless(CHROME, "no headless browser here: tools/fetch.py chrome")
class Shots(WorldCase):
    def setUp(self):
        self.out = pathlib.Path(tempfile.mkdtemp(prefix="arrtery-shots-"))
        self.addCleanup(shutil.rmtree, self.out)

    def test_phone_and_desk_light_and_dark(self):
        self.assertEqual(shots.shoot(self.world.base, {"sign-in": "/at/app.plex.tv/auth"}, self.out), [])
        sizes = {p.name: struct.unpack(">II", p.read_bytes()[16:24]) for p in self.out.glob("*.png")}
        self.assertEqual(sizes, {"sign-in-phone-light.png": (780, 1688), "sign-in-phone-dark.png": (780, 1688), "sign-in-desk-light.png": (1280, 800), "sign-in-desk-dark.png": (1280, 800)})
        self.assertIn("button 'Imke Osei'", (self.out / "sign-in-phone-dark.txt").read_text())

    def test_broken_pages_are_told_apart(self):
        class H(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                self.send_response(200 if self.path in PAGES else 404)
                self.send_header("Content-Type", "text/html")
                self.end_headers()
                self.wfile.write(b"<!doctype html><link rel=icon href=data:,>" + PAGES.get(self.path, "").encode())

            def log_message(self, *a):
                pass
        s = http.server.ThreadingHTTPServer(("127.0.0.1", 0), H)
        threading.Thread(target=s.serve_forever, daemon=True).start()
        self.addCleanup(s.server_close)
        self.addCleanup(s.shutdown)
        wrong = shots.shoot("http://127.0.0.1:{}".format(s.server_address[1]), {p[1:]: p for p in PAGES}, self.out)
        self.assertEqual(len(wrong), 8, wrong)
        self.assertEqual({w.split("-")[0] for w in wrong}, {"empty", "throws"})
        self.assertIn("on purpose", "".join(wrong))
        self.assertIn("button 'Wait' disabled=True", (self.out / "good-desk-light.txt").read_text())


del WorldCase


if __name__ == "__main__":
    unittest.main()
