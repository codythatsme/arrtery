"""The real app in a real browser, from the real server; and ./dev run, which starts both."""
import json
import os
import shutil
import signal
import subprocess
import tempfile
import time
import unittest

from harness import BIN, E2E, ROOT, Client, call, free_port

WEB = ROOT / "out" / "web"


@unittest.skipUnless((WEB / "index.html").exists(), "the app is not built: ./dev build")
class App(E2E):
    def test_it_opens_on_the_first_step_of_setup(self):
        # The browser driver is Node's: ui/browser.mjs. It fails on any error the page reports, and on anything the
        # page's own security policy forbids.
        r = subprocess.run(["node", str(ROOT / "ui" / "browser.mjs"), "--server", self.server.address + "/", "--out", str(ROOT / "out" / "ui")], capture_output=True, text=True, timeout=90)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertNotIn("problem: ", self.server.tail())

    def test_setting_it_all_up(self):
        """From nothing to the last page, by touch, with the pretend world behind every form."""
        for folder, n in ((self.tv, 7), (self.films, 5)):
            os.makedirs(os.path.join(folder, "a"))
            for i in range(n):
                open(os.path.join(folder, "a", "{}.mkv".format(i)), "w").close()
        given = {"world": self.world.address, "who": self.world("")["people"][0], "tv": self.tv, "films": self.films, "found": "7 videos", "site": self.world.key("newznab"), "grabber": self.world.key("sabnzbd"), "subtitles": self.world.key("opensubtitles")}
        r = subprocess.run(["node", str(ROOT / "ui" / "browser.mjs"), "--server", self.server.address + "/", "--out", str(ROOT / "out" / "ui"), "--setup", json.dumps(given)], capture_output=True, text=True, timeout=120)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        script = Client(self.server)
        script("POST", "/api/session", {"name": "Robin", "password": "a short sentence"})
        self.assertEqual(script("GET", "/api/state")["setup"], "done")
        self.assertEqual(script("GET", "/api/languages")["subtitles"], ["nl"])
        self.assertEqual({c["part"] for c in script("GET", "/api/connections")["connections"]}, {"plex", "newznab", "sabnzbd", "opensubtitles", "tmdb", "tvmaze"})
        self.no_strangers()

    def test_everything_the_list_names_can_be_had_in_every_packing(self):
        listing = json.loads((WEB / "files.json").read_text())
        for f in listing["files"]:
            for how, key in (("br", "br"), ("gzip", "gz"), ("identity", "bytes")):
                a = call(self.server.port, "GET", "/" + f["name"], headers={"Accept-Encoding": how})
                self.assertEqual((a.status, len(a.body)), (200, f.get(key, f["bytes"])), f["name"])
        wasm = next(f["name"] for f in listing["files"] if f["name"].endswith(".wasm"))
        self.assertEqual(call(self.server.port, "GET", "/" + wasm).headers["Content-Type"], "application/wasm")


class DevRun(unittest.TestCase):
    """What a person does first."""
    @unittest.skipUnless(os.path.exists(BIN), "the server is not built")
    def test_everything_comes_up_and_goes_away(self):
        folder, port, world = tempfile.mkdtemp(prefix="arrtery-run-"), free_port(), free_port()
        self.addCleanup(shutil.rmtree, folder)
        env = dict(os.environ, ARRTERY_BIN=BIN, ARRTERY_DEV=folder, ARRTERY_PORT=str(port), ARRTERY_WORLD_PORT=str(world))
        p = subprocess.Popen([str(ROOT / "dev"), "run"], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, start_new_session=True)
        self.addCleanup(p.stdout.close)
        self.addCleanup(lambda: p.poll() is None and os.killpg(p.pid, signal.SIGTERM))
        end = time.monotonic() + 30
        while True:
            try:
                state = call(port, "GET", "/api/state").json
                break
            except OSError:
                self.assertIsNone(p.poll())
                self.assertLess(time.monotonic(), end, "it does not come up")
                time.sleep(0.1)
        self.assertEqual(state["setup"], "owner")
        self.assertEqual(call(world, "GET", "/world/clock").status, 200)
        os.killpg(p.pid, signal.SIGINT)
        said, _ = p.communicate(timeout=20)
        self.assertEqual(p.returncode, 0, said)
        self.assertIn("http://localhost:{}".format(port), said)
        self.assertIn("arrtery has stopped", said)


if __name__ == "__main__":
    unittest.main()
