"""An evening with the app: asking for something, following it, answering what it asks, and seeing it arrive. In a real
browser, against the real server and the mock server."""
import hashlib
import json
import unittest
import urllib.parse
import urllib.request

from clients import a_program
from harness import WEB
from test_fetching import Fetching
from test_watchlists import Watchlists


@unittest.skipUnless((WEB / "index.html").exists(), "the app is not built: ./dev build")
class Evening(Fetching):
    seconds = 4

    def setUp(self):
        super().setUp()
        self.api("POST", "/api/setup/step", {"at": "done"})

    def at_the_client(self, **ask):
        """Somebody uses the client by themselves."""
        s = self.mock.key("sabnzbd")
        url = s["address"] + "/api?" + urllib.parse.urlencode(dict(ask, apikey=s["key"], output="json"))
        with urllib.request.urlopen(url, timeout=10) as answer:
            return json.load(answer)

    def by_hand(self, title):
        """Downloads something without arrtery. Answers the name it was posted under."""
        post = self.mock("posts", title=title, resolution=1080, group="HARBR")[0]
        site = self.mock.key("newznab")
        guid = hashlib.sha1(("newznab" + post["id"]).encode()).hexdigest()[:32]
        self.assertTrue(self.at_the_client(mode="addurl", name="{}/api?t=get&id={}&apikey={}".format(site["address"], guid, site["key"]))["nzo_ids"])
        return post["name"]

    def titles(self):
        return {t["title"]: t for t in self.api("GET", "/api/titles")["titles"]}

    def test_a_locked_film_is_opened_with_a_word(self):
        self.mock("posts", title="slow-thunder", trouble="locked", password="tide 42")
        self.play("evening")
        self.assertEqual(self.titles()["Slow Thunder"]["status"], "here")
        self.no_strangers()

    def test_a_copy_is_chosen_by_hand_and_stopped(self):
        self.usenet.set(seconds=600)
        self.play("evening-choosing")
        self.assertEqual(self.downloads()["now"], [])
        self.eventually(lambda: not self.usenet.queue(), what="the client to let it go")
        self.no_strangers()

    @a_program
    def test_what_somebody_did_at_the_client_is_seen_and_asked_about(self):
        # A title we know and nobody asked for, downloaded by hand.
        self.ask_for("marrow-and-tin", monitor="none")
        self.by_hand("marrow-and-tin")
        self.eventually(lambda: self.api("GET", "/api/untracked-downloads")["untracked_downloads"], wait=90, every=0.5, what="the one downloaded by hand")
        # And two that arrtery waits for, while somebody empties the client.
        self.usenet.set(seconds=600)
        for key in ("copperwing", "whale-post-office"):
            self.ask_for(key)
        self.eventually(lambda: len(self.usenet.queue()) == 2, what="both to be at the client")
        self.play("evening-by-hand")
        self.assertEqual(self.titles()["Marrow & Tin"]["status"], "here")
        # What was put into the library is not offered for that again, though it is still at the client.
        self.assertEqual(self.api("GET", "/api/untracked-downloads"), {"untracked_downloads": []})


@unittest.skipUnless((WEB / "index.html").exists(), "the app is not built: ./dev build")
class Together(Watchlists):
    def test_a_yes_from_the_sofa_and_who_watches_what(self):
        self.api("POST", "/api/setup/step", {"at": "done"})
        plex = self.plex()
        # What was watched before arrtery came, and on the evenings since.
        for who, unit, at, times in (("imke", "kettle-and-co/s01e01", "2026-12-20T20:00:00Z", 1), ("teodor", "slow-thunder", "2026-12-21T19:00:00Z", 1)):
            self.mock("watched", who=who, unit=unit, at=at, times=times)
        self.ready(plex)
        self.mock("watchlist", who="imke", title="moth-department")
        self.mock("watchlist", who="teodor", title="grandmother-moon")
        self.lists()
        self.eventually(lambda: len(self.requests()) == 2 and all(w["about_bytes"] and w["title"]["poster"] for w in self.requests()), what="both to be asked about")
        self.mock("watching", who="imke", unit="kettle-and-co/s02e03", at=120, player="Kitchen", product="TV App", captions="nl")
        self.mock("watching", who="teodor", unit="copperwing", at=600, away=True, delivery="convert", sound="convert", kbps=3000, player="Phone", paused=True)
        self.shown(2)
        self.play("evening-together")
        self.assertEqual((self.names(), self.names("declined")), ([], [("imke.osei", "The Moth Department")]))
        film = self.title("Grandmother Versus the Moon")
        self.assertEqual((film["quality"]["resolution"], film["quality"]["own"]), ("4k", True))
        self.assertEqual(self.asked_by("imke.osei")["approve"], "always")


del Fetching, Watchlists
if __name__ == "__main__":
    unittest.main()
