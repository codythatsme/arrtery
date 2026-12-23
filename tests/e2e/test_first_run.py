"""The whole of setup in a real browser, by touch, against the real server and the pretend world."""
import subprocess
import unittest

from harness import E2E, ROOT, call

WEB = ROOT / "out" / "web"


@unittest.skipUnless((WEB / "index.html").exists(), "the app is not built: ./dev build")
class FirstRun(E2E):
    def play(self, *names):
        """The browser driver is Node's: ui/browser.mjs. It fails on any error the page reports, too."""
        r = subprocess.run(["node", str(ROOT / "ui" / "browser.mjs"), "--server", self.server.address + "/", "--world", self.world.address, "--out", str(ROOT / "out" / "ui"), *names],
                           capture_output=True, text=True, timeout=240)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def built(self):
        """Everything setup asks for, as far as a stranger can tell: an address that is not there yet answers 404."""
        asks = [("POST", "/api/setup/owner"), ("PUT", "/api/folders"), ("GET", "/api/browse"), ("GET", "/api/parts"), ("POST", "/api/connections/door"), ("PUT", "/api/quality"), ("PUT", "/api/languages"), ("GET", "/api/recognition"), ("GET", "/api/overview")]
        return [path for how, path in asks if call(self.server.port, how, path, {} if how != "GET" else None, {"X-Arrtery": "1"}).status == 404]

    def test_from_nothing_to_the_front_page_with_a_restart_in_the_middle(self):
        missing = self.built()
        if missing:
            self.skipTest("not built yet: " + ", ".join(missing))
        self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder", "slow-thunder-2", "whale-post-office", "harbour-nine-2017"])
        self.world("shelve", folder=self.tv, titles=["tidewater-office", "paper-comets"])
        self.world("library", films=self.films, tv=self.tv, scan=True)

        self.play("first-half")
        self.server.restart()
        self.play("second-half")

        robin = self.api
        robin("POST", "/api/session", {"name": "Robin", "password": "a sentence nobody knows"})
        self.assertEqual(robin("GET", "/api/state")["setup"], "done")
        self.assertEqual({c["role"] for c in robin("GET", "/api/connections")["connections"]} & {"media_server", "source", "grabber", "subtitles"},
                         {"media_server", "source", "grabber", "subtitles"})
        self.eventually(lambda: robin("GET", "/api/recognition")["busy"] is False, what="everything to be gone through")
        known = robin("GET", "/api/recognition")
        self.assertEqual(known["known"] + sum(u["videos"] for u in known["unclear"]), known["of"])
        self.no_strangers()
        self.assertNotIn("problem: ", self.server.tail(400))


if __name__ == "__main__":
    unittest.main()
