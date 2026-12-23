"""The whole of setup in a real browser, by touch, against the real server and the pretend world."""
import os
import pathlib
import shutil
import unittest

from harness import E2E, ROOT, to_the_end

WEB = ROOT / "out" / "web"


@unittest.skipUnless((WEB / "index.html").exists(), "the app is not built: ./dev build")
class FirstRun(E2E):
    def play(self, *names):
        """The browser driver is Node's: ui/browser.mjs. It fails on any error the page reports, too."""
        to_the_end(["node", str(ROOT / "ui" / "browser.mjs"), "--server", self.server.address + "/", "--world", self.world.address, "--out", str(ROOT / "out" / "ui"), *names], wait=240)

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

    def set_up(self):
        """Everything setup leaves behind, without going through it."""
        self.owner()
        tmdb = next(c for c in self.api("GET", "/api/connections")["connections"] if c["part"] == "tmdb")
        self.api("PUT", "/api/connections/{}".format(tmdb["id"]), {"part": "tmdb", "settings": {"key": self.world.key("tmdb")["key"]}})
        for part in ("newznab", "sabnzbd"):
            given = self.world.key(part)
            self.api("POST", "/api/connections", {"part": part, "settings": {"address": given["address"], "key": given["key"]}})
        self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})
        self.api("POST", "/api/setup/step", {"at": "done"})

    def test_everything_in_settings_can_be_changed(self):
        self.set_up()
        self.play("change-it-all")
        self.assertEqual(self.api.ask("GET", "/api/connections").status, 401, "the other browser is signed out by the new password")
        self.api("POST", "/api/session", {"name": "rowan", "password": "another sentence entirely"})
        sources = [c["settings"]["address"] for c in self.api("GET", "/api/connections")["connections"] if c["role"] == "source"]
        self.assertEqual(sources, [self.world.key("newznab2")["address"]])
        self.assertEqual(self.api("GET", "/api/quality")["tv"]["look"], "4k")
        self.assertIn("fr", self.api("GET", "/api/languages")["subtitles"])
        self.assertIn("screener", self.api("GET", "/api/advanced")["avoid"])
        self.assertEqual([k["name"] for k in self.api("GET", "/api/keys")["keys"]], ["Doorbell"])

    def test_the_first_day(self):
        self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder", "slow-thunder-2", "whale-post-office", "button-museum", "grandmother-moon"])
        self.world("shelve", folder=self.tv, titles=["tidewater-office", "paper-comets", "sable-junction"])
        # A name two films have, and no year.
        there = os.path.join(self.films, "Harbour Nine")
        os.makedirs(there)
        shutil.copy(next(str(f) for f in pathlib.Path(self.films).rglob("*.mkv")), os.path.join(there, "Harbour Nine.mkv"))
        for service in ("tmdb", "tvmaze"):
            self.world("trouble", service=service, how="slow", seconds=1.5)
        self.set_up()
        self.play("first-day")
        self.assertEqual(self.api("GET", "/api/recognition")["unclear"], [])
        self.eventually(lambda: any(t["title"] == "Harbour Nine" and t["year"] == 2025 for t in self.api("GET", "/api/titles")["titles"]), what="the one they chose")


if __name__ == "__main__":
    unittest.main()
