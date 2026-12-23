"""The real app in a real browser, from the real server."""
import json
import subprocess
import unittest

from harness import E2E, ROOT, call

WEB = ROOT / "out" / "web"


@unittest.skipUnless((WEB / "index.html").exists(), "the app is not built: ./dev build")
class App(E2E):
    def test_it_opens_on_the_first_step_of_setup(self):
        # The browser driver is Node's: ui/browser.mjs. It fails on any error the page reports, and on anything the
        # page's own security policy forbids.
        r = subprocess.run(["node", str(ROOT / "ui" / "browser.mjs"), "--server", self.server.address + "/", "--out", str(ROOT / "out" / "ui")], capture_output=True, text=True, timeout=90)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertNotIn("problem: ", self.server.tail())

    def test_everything_the_list_names_can_be_had_in_every_packing(self):
        listing = json.loads((WEB / "files.json").read_text())
        for f in listing["files"]:
            for how, key in (("br", "br"), ("gzip", "gz"), ("identity", "bytes")):
                a = call(self.server.port, "GET", "/" + f["name"], headers={"Accept-Encoding": how})
                self.assertEqual((a.status, len(a.body)), (200, f.get(key, f["bytes"])), f["name"])
        wasm = next(f["name"] for f in listing["files"] if f["name"].endswith(".wasm"))
        self.assertEqual(call(self.server.port, "GET", "/" + wasm).headers["Content-Type"], "application/wasm")


if __name__ == "__main__":
    unittest.main()
