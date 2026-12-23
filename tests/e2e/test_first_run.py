"""The whole of setup in a real browser, by touch, against the real server and the pretend world."""
import subprocess
import unittest

from harness import E2E, ROOT

WEB = ROOT / "out" / "web"


@unittest.skipUnless((WEB / "index.html").exists(), "the app is not built: ./dev build")
class FirstRun(E2E):
    def play(self, *names):
        """The browser driver is Node's: ui/browser.mjs. It fails on any error the page reports, too."""
        r = subprocess.run(["node", str(ROOT / "ui" / "browser.mjs"), "--server", self.server.address + "/", "--world", self.world.address, "--out", str(ROOT / "out" / "ui"), *names],
                           capture_output=True, text=True, timeout=240)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)

    def missing(self):
        """What the second half needs and this server does not have yet."""
        parts = {p["id"] for p in self.api("GET", "/api/parts")["parts"]}
        addresses = ["/api/recognition", "/api/overview", "/api/health", "/api/titles"]
        return sorted({"sabnzbd", "opensubtitles"} - parts) + [a for a in addresses if self.api.ask("GET", a).status == 404]

    def test_from_nothing_to_the_front_page_with_a_restart_in_the_middle(self):
        self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder", "slow-thunder-2", "whale-post-office", "harbour-nine-2017"])
        self.world("shelve", folder=self.tv, titles=["tidewater-office", "paper-comets"])
        self.world("library", films=self.films, tv=self.tv, scan=True)

        self.play("first-half")
        self.server.restart()
        robin = self.api
        robin("POST", "/api/session", {"name": "Robin", "password": "a sentence nobody knows"})
        missing = self.missing()
        if missing:
            # As far as it goes: signed out by nobody, and right where it was.
            self.play("back-again")
            self.skipTest("the first half works. Not built yet: " + ", ".join(missing))
        self.play("second-half")
        self.assertEqual(robin("GET", "/api/state")["setup"], "done")
        self.assertEqual({c["role"] for c in robin("GET", "/api/connections")["connections"]} & {"media_server", "source", "grabber", "subtitles"},
                         {"media_server", "source", "grabber", "subtitles"})
        self.eventually(lambda: robin("GET", "/api/recognition")["busy"] is False, what="everything to be gone through")
        known = robin("GET", "/api/recognition")
        self.assertEqual(known["known"] + sum(u["videos"] for u in known["unclear"]), known["of"])
        self.no_strangers()
        # That films need a key is a problem until somebody fills it in, which the second half does.
        self.assertEqual([line for line in self.server.tail(400).splitlines() if "problem: " in line and "TMDB" not in line], [])


if __name__ == "__main__":
    unittest.main()
