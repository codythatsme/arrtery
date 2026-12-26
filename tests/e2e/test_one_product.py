"""All of arrtery in one evening, in a real browser: a film whose Usenet uploads are gone comes as a torrent and gets its
subtitles, somebody watches it, a friend wishes for a show, a name could be two films, a show is counted in two ways, and an
episode airs and arrives by itself."""
import os
import unittest

from harness import WEB
from test_counting import Counting


@unittest.skipUnless((WEB / "index.html").exists(), "the app is not built: ./dev build")
class OneProduct(Counting):
    seconds = 10
    sites = ("newznab", "torznab")
    downloaders = ("sabnzbd", "qbittorrent")

    def choose(self, *a, **k):
        """What they had is there before arrtery hears of the folders. Otherwise it is new."""
        self.mock("shelve", folder=self.films, titles=["two-moons", "button-museum", "grandmother-moon", "marrow-and-tin", "tram-5"])
        self.mock("shelve", folder=self.tv, titles=["kettle-and-co"])
        return super().choose(*a, **k)

    def titles(self):
        return {t["title"]: t for t in self.api("GET", "/api/titles")["titles"]}

    def texts(self, title):
        """The languages of the subtitles that arrtery put beside a film."""
        unit = self.one(self.titles()[title]["id"])["unit"]
        return sorted(t["language"] for t in unit["file"]["tracks"] if t["ours"])

    def test_from_a_watchlist_item_to_somebody_watching_it(self):
        self.api("POST", "/api/setup/step", {"at": "done"})
        self.eventually(lambda: len(self.titles()) == 6, wait=60)
        self.settled()
        self.mock("library", films=self.films, tv=self.tv)
        plex = self.mock.key("plex")
        for part in ("plex", "plex.watchlist"):
            self.api("POST", "/api/connections", {"part": part, "settings": {"address": plex["address"], "token": plex["token"]} if part == "plex" else {"token": plex["token"]}})
        self.api("PUT", "/api/languages", {"subtitles": ["en", "nl"], "sound": None})
        # Twenty a day are for the library that was there before; this household pays for more.
        self.mock("limits", service="opensubtitles", downloads=500)
        texts = self.mock.key("opensubtitles")
        self.api("POST", "/api/connections", {"part": "opensubtitles", "settings": {"name": texts["name"], "password": texts["password"]}})
        self.mock("qbittorrent", seconds=8, days=10)
        # Of one film there is an upload on Usenet that is gone for good, and a torrent. Of another there are only uploads
        # that do not say which of two it is.
        self.mock("posts", title="copperwing", sites=[])
        self.mock("posts/new", title="copperwing", name="Copperwing.2025.1080p.WEB.H264-HARBR", group="HARBR", bytes=5900000000, posted="2026-06-01", sites=["newznab"], trouble="dead")
        self.mock("posts/new", title="copperwing", name="Copperwing.2025.1080p.WEB.H264-QUAY", group="QUAY", bytes=5900000000, posted="2026-06-01", sites=["tide"])
        self.mock("posts", title="harbour-nine-2025", sites=[])
        for e in ("WEB-DL.DDP5.1.H.264", "WEB.H264"):
            self.mock("posts/new", title="harbour-nine-2025", name="Harbour.Nine.1080p.{}-VAGUE".format(e), group="VAGUE", bytes=6100000000, posted="2026-06-01", sites=["newznab"])
        office = self.ask_for("tidewater-office", monitor="new")
        self.eventually(lambda: self.units(office))
        self.play("one-product")
        there = self.titles()
        self.assertEqual({k: there[k]["status"] for k in ("Copperwing", "Harbour Nine", "Orbital Janitors")}, dict.fromkeys(("Copperwing", "Harbour Nine", "Orbital Janitors"), "here"))
        # The film is one file with two names, and is still shared.
        t = next(t for t in self.mock("qbittorrent")["torrents"] if "Copperwing" in t["name"])
        here = self.one(there["Copperwing"]["id"])["unit"]["file"]["path"]
        self.assertTrue(os.path.samefile(here, os.path.join(t["folder"], t["files"][0]["name"])))
        self.assertFalse(t["stopped"])
        self.assertEqual(self.texts("Copperwing"), ["en", "nl"])
        self.eventually(lambda: self.texts("Harbour Nine") == ["en", "nl"], wait=40, what="subtitles for the other film")
        # Half of the uploads of this one call its second episode the first. Each file holds what it is called.
        self.assertEqual(self.right("orbital-janitors", there["Orbital Janitors"]["id"]), 11)
        self.eventually(lambda: self.titles()["Eleven Doors Down"]["status"] == "here", wait=90, every=0.5)
        self.play("one-product-desk")
        self.assertEqual(self.questions(), [])
        self.no_strangers()


del Counting
if __name__ == "__main__":
    unittest.main()
