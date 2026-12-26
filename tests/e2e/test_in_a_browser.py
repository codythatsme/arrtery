"""What somebody does with the app once it is set up, in a real browser, against the real server and the pretend world."""
import os
import pathlib
import shutil
import unittest

from harness import E2E, WEB


@unittest.skipUnless((WEB / "index.html").exists(), "the app is not built: ./dev build")
class InABrowser(E2E):
    def test_films_need_a_key_as_long_as_arrtery_brings_none(self):
        self.server.env["ARRTERY_KEYLESS"] = "1"
        self.server.restart()
        self.world("shelve", folder=self.films, titles=["copperwing", "whale-post-office"])
        self.owner()
        self.api("PUT", "/api/folders", {"tv": None, "films": self.films})
        self.api("POST", "/api/setup/step", {"at": "done"})
        self.play("keyless")
        self.no_strangers()

    def test_setup_without_keys_and_with_the_folders_swapped(self):
        self.server.env["ARRTERY_KEYLESS"] = "1"
        self.server.restart()
        self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder", "slow-thunder-2", "whale-post-office", "marrow-and-tin", "two-moons"])
        self.world("shelve", folder=self.tv, titles=["kettle-and-co", "sable-junction"])
        self.owner()
        self.api("PUT", "/api/folders", {"tv": self.films, "films": self.tv})
        self.play("keyless-setup")
        self.assertEqual({k: v["path"] for k, v in self.api("GET", "/api/folders").items()}, {"tv": self.tv, "films": self.films})
        o = self.api("GET", "/api/overview")
        self.assertEqual((o["films"]["count"], o["shows"]["count"]), (6, 2))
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

    def test_a_film_that_is_another_one_than_arrtery_took_it_for(self):
        self.world("shelve", folder=self.films, titles=["copperwing"])
        there = os.path.join(self.films, "The Lodge Keeper (2014)")
        os.makedirs(there)
        shutil.copy(next(str(f) for f in pathlib.Path(self.films).rglob("*.mkv")), os.path.join(there, "The Lodge Keeper (2014).mkv"))
        self.set_up()
        key = next(c for c in self.api("GET", "/api/connections")["connections"] if c["part"] == "tmdb")
        self.api("PUT", "/api/connections/{}".format(key["id"]), {"part": "tmdb", "settings": {"key": self.world.key("tmdb")["key"]}})
        self.eventually(lambda: self.api("GET", "/api/recognition")["first"] is False, wait=60)

        def minutes():
            return [self.api("GET", "/api/titles/{}".format(t["id"]))["minutes"] for t in self.api("GET", "/api/titles")["titles"] if t["title"] == "The Lodge Keeper"]
        self.assertEqual(minutes(), [100])
        self.play("something-else")
        self.eventually(lambda: minutes() == [92], what="the film to be the one they said")
        self.no_strangers()

    def test_who_is_watching_and_what_friends_would_like(self):
        self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder"])
        self.world("library", films=self.films, tv=self.tv)
        self.set_up()
        plex = self.world.key("plex")
        self.api("POST", "/api/connections", {"part": "plex", "settings": {"address": plex["address"], "token": plex["token"]}})
        self.world("watchlist", who="imke", title="moth-department")
        self.world("watchlist", who="teodor", title="grandmother-moon")
        self.api("POST", "/api/connections", {"part": "plex.watchlist", "settings": {"token": plex["token"]}})
        self.eventually(lambda: self.api("GET", "/api/recognition")["first"] is False, wait=60)
        self.world("watching", who="imke", unit="copperwing", at=600)
        self.eventually(lambda: self.api("GET", "/api/now")["sittings"] and len(self.api("GET", "/api/wants?state=asked")["wants"]) == 2)
        self.play("company")
        states = {w["title"]["title"]: w["state"] for w in self.api("GET", "/api/wants")["wants"]}
        self.assertEqual(states, {"Grandmother Versus the Moon": "approved", "The Moth Department": "declined"})
        # There is a site and a client here, so what got a yes may be further than wanted by now.
        there = {t["title"]: t["status"] for t in self.api("GET", "/api/titles")["titles"]}
        self.assertIn(there["Grandmother Versus the Moon"], ("wanted", "ordered", "fetching", "filing", "here"))
        self.assertNotIn("The Moth Department", there)
        self.no_strangers()

    def test_subtitles_that_are_wrong_and_others_in_their_place(self):
        self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder", "two-moons", "marrow-and-tin"])
        self.set_up()
        self.api("PUT", "/api/languages", {"subtitles": ["en"], "sound": None})
        s = self.world.key("opensubtitles")
        self.api("POST", "/api/connections", {"part": "opensubtitles", "settings": {"name": s["name"], "password": s["password"]}})
        self.eventually(lambda: self.api("GET", "/api/recognition")["first"] is False, wait=60)

        def film():
            t = next(t for t in self.api("GET", "/api/titles")["titles"] if t["title"] == "Copperwing")
            return self.api("GET", "/api/titles/{}".format(t["id"]))["unit"]["file"]
        self.eventually(lambda: [t for t in film()["tracks"] if t["ours"]], what="its first subtitles")
        self.play("subtitles")
        self.eventually(lambda: sorted(t["language"] for t in film()["tracks"] if t["ours"]) == ["de", "en", "nl"], wait=40, what="all three")
        self.no_strangers()


if __name__ == "__main__":
    unittest.main()
