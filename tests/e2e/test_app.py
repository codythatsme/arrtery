"""The real app in a real browser, from the real server; and ./dev run, which starts both."""
import json
import os
import shutil
import signal
import subprocess
import tempfile
import time
import unittest

from harness import BIN, E2E, ROOT, WEB, call, free_port, play


@unittest.skipUnless((WEB / "index.html").exists(), "the app is not built: ./dev build")
class App(E2E):
    def test_it_opens_on_the_first_step_of_setup(self):
        play(self.server.address, "", wait=120)
        self.assertNotIn("problem: ", self.server.tail())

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
        folder, port, world = os.path.realpath(tempfile.mkdtemp(prefix="arrtery-run-")), free_port(), free_port()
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
        # A newcomer sets it up with what is said on the screen: nothing to look up, and no file to change.
        if (WEB / "index.html").exists():
            play("http://127.0.0.1:{}".format(port), "http://127.0.0.1:{}".format(world), "first-half", out=folder)
        os.killpg(p.pid, signal.SIGINT)
        said, _ = p.communicate(timeout=20)
        self.assertEqual(p.returncode, 0, said)
        self.assertIn("http://localhost:{}".format(port), said)
        self.assertIn("arrtery has stopped", said)
        for told in ("http://127.0.0.1:{}/newznab".format(world), "pretend-newznab-key", "http://127.0.0.1:{}/sabnzbd".format(world), "pretend-sabnzbd-key", os.path.join(folder, "world", "media")):
            self.assertIn(told, said)


if __name__ == "__main__":
    unittest.main()
