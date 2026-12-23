"""The whole of setup in a real browser, by touch, against the real server and the pretend world."""
import os
import pathlib
import shutil
import unittest

from harness import E2E, ROOT, to_the_end

WEB = ROOT / "out" / "web"


@unittest.skipUnless((WEB / "index.html").exists(), "the app is not built: ./dev build")
class FirstRun(E2E):
    def setUp(self):
        super().setUp()
        # As ./dev run does, and whoever packs arrtery for a box with a folder for media.
        self.server.env["ARRTERY_MEDIA"] = os.path.dirname(self.films)
        self.server.restart()

    def play(self, *names):
        """The browser driver is Node's: ui/browser.mjs. It fails on any error the page reports, too."""
        to_the_end(["node", str(ROOT / "ui" / "browser.mjs"), "--server", self.server.address + "/", "--world", self.world.address, "--out", str(ROOT / "out" / "ui"), *names], wait=240)

    def test_from_nothing_to_an_evening_on_the_sofa(self):
        """What somebody does who has an old and untidy collection: all of setup, with a restart in the middle of it, a
        first day, the questions only they can answer, and a look around. Every step leaves a picture in out/ui/."""
        made = self.world("mess", films=self.films, tv=self.tv)["made"]
        self.world("library", films=self.films, tv=self.tv, scan=True)
        for service in ("tmdb", "tvmaze"):
            self.world("trouble", service=service, how="slow", seconds=1)
        self.play("first-half")
        self.server.restart()
        self.play("second-half")
        robin = self.api
        robin("POST", "/api/session", {"name": "Robin", "password": "a sentence nobody knows"})
        self.assertEqual(robin("GET", "/api/state")["setup"], "done")
        self.assertLessEqual({"media_server", "source", "grabber", "subtitles"}, {c["role"] for c in robin("GET", "/api/connections")["connections"]})
        self.assertEqual(robin("GET", "/api/languages")["subtitles"], ["en", "nl"])
        self.play("third-part")
        known = robin("GET", "/api/recognition")
        self.assertEqual((known["busy"], known["unclear"], known["more"]), (False, [], 0))
        # Everything but what somebody said to leave alone.
        self.assertEqual((known["known"], known["of"]), (len(made) - 5, len(made) - 5))
        self.assertEqual(robin("GET", "/api/quality")["films"]["size"], "small")
        self.assertTrue(any(t["title"] == "Harbour Nine" and t["year"] == 2017 for t in robin("GET", "/api/titles?words=harbour")["titles"]))
        self.no_strangers()
        self.assertEqual([line for line in self.server.tail(400).splitlines() if "problem: " in line], [])

    def test_films_need_a_key_as_long_as_arrtery_brings_none(self):
        self.server.env["ARRTERY_KEYLESS"] = "1"
        self.server.restart()
        self.world("shelve", folder=self.films, titles=["copperwing", "whale-post-office"])
        self.owner()
        self.api("PUT", "/api/folders", {"tv": None, "films": self.films})
        self.api("POST", "/api/setup/step", {"at": "done"})
        self.play("keyless")
        self.no_strangers()

    def set_up(self):
        """Everything setup leaves behind, without going through it."""
        self.owner()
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
