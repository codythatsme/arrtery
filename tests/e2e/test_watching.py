"""Who is watching what, what was watched, and telling the media servers about files: Plex and Jellyfin, both at once."""
import json
import os
import shutil
import sqlite3
import time
import unittest

from harness import Client
from test_recognition import Library

MINUTE = 60_000


class Sofa(Library):
    """A small library that both media servers know, and somebody to watch it."""
    films_there = ("copperwing", "slow-thunder", "two-moons")
    shows_there = ("kettle-and-co", "glass-parish-2021")

    def setUp(self):
        super().setUp()
        self.world("shelve", folder=self.films, titles=list(self.films_there), kind="film")
        self.world("shelve", folder=self.tv, titles=list(self.shows_there), kind="show")
        self.world("library", films=self.films, tv=self.tv)

    def known(self):
        self.choose()
        return self.settled()

    def plex(self):
        s = self.world.key("plex")
        return self.api("POST", "/api/connections", {"part": "plex", "settings": {"address": s["address"], "token": s["token"]}})["id"]

    def jellyfin(self):
        s = self.world.key("jellyfin")
        return self.api("POST", "/api/connections", {"part": "jellyfin", "settings": {"address": s["address"], "key": s["key"]}})["id"]

    def now(self):
        return self.api("GET", "/api/now")["sittings"]

    def plays(self, query=""):
        page = self.api("GET", "/api/plays" + ("?" + query if query else ""))
        out = page["plays"]
        while page["next"]:
            page = self.api("GET", "/api/plays?{}&after={}".format(query, page["next"]))
            out += page["plays"]
        return out

    def ready(self, *servers):
        """Until the first look at each of them is over, their history included."""
        def look():
            with sqlite3.connect("file:{}/arrtery.db?mode=ro".format(self.server.home), uri=True) as db:
                done = {r[0] for r in db.execute("SELECT connection FROM server_state WHERE past IS NOT NULL")}
            return set(servers) <= done
        self.eventually(look, what="the media servers to be read")

    def shown(self, n, wait=20):
        return self.eventually(lambda: (lambda s: len(s) == n and s)(self.now()) if n else self.now() == [], wait=wait, what="{} to be watching".format(n))

    def at_least(self, ms, wait=20):
        """Until arrtery knows that the first of them is that far."""
        return self.eventually(lambda: next((s for s in self.now() if s["at_ms"] >= ms), None), wait=wait, what="{} ms".format(ms))


class Watching(Sofa):
    def test_several_people_at_once_on_two_servers(self):
        self.known()
        plex, jellyfin = self.plex(), self.jellyfin()
        self.ready(plex, jellyfin)
        self.world("watching", who="imke", unit="kettle-and-co/s02e03", at=120, player="Kitchen", product="TV App", captions="nl")
        self.world("watching", who="teodor", unit="copperwing", at=600, away=True, delivery="convert", sound="convert", kbps=3000, player="Phone", paused=True)
        self.world("watching", server="jellyfin", who="sunniva", unit="two-moons", at=60, delivery="convert", why="VideoRangeTypeNotSupported", player="Bedroom", product="Jellyfin Web")
        # Of this one arrtery has no file: it is watched all the same.
        self.world("watching", server="jellyfin", who="imke", unit="sable-junction/s01e01", at=30)
        on = {s["player"].split(" (")[0]: s for s in self.shown(4)}
        a = on["Kitchen"]
        kettle = self.title("Kettle & Co.")
        self.assertEqual((a["title"]["id"], a["title"]["title"], a["label"], a["server"], a["captions"], a["away"], a["paused"], a["video"], a["why"]), (kettle["id"], "Kettle & Co.", "Season 2, episode 3", plex, "nl", False, False, "direct", None))
        self.assertTrue(a["unit_title"])
        self.assertGreaterEqual(a["at_ms"], 120_000)
        b = on["Phone"]
        self.assertEqual((b["title"]["title"], b["label"], b["unit_title"], b["paused"], b["away"], b["video"], b["sound"], b["kbps"], b["address"]), ("Copperwing", None, None, True, True, "converted", "converted", 3000, "198.51.100.20"))
        self.assertTrue(b["why"])
        c = on["Bedroom"]
        self.assertEqual((c["server"], c["video"], c["why"]), (jellyfin, "converted", "The player cannot show this kind of HDR."))
        d = next(s for s in on.values() if s["title"]["title"] == "Sable Junction")
        self.assertEqual((d["title"]["id"], d["title"]["poster"], d["label"]), (0, None, "Season 1, episode 1"))
        # Somebody who is called the same on both servers is one person.
        names = {s["who"]["name"]: s["who"]["id"] for s in on.values()}
        self.assertEqual(len(names), 4 if a["who"]["name"] != d["who"]["name"] else 3)
        self.world("watching", method="DELETE")
        self.shown(0)
        self.assertEqual({p["title"]["title"] for p in self.plays()}, {"Kettle & Co.", "Copperwing", "Two Moons over Kessel", "Sable Junction"})
        self.no_strangers()

    def test_open_pages_hear_who_is_playing(self):
        self.known()
        self.ready(self.plex())
        events = self.api.events()
        id = self.world("watching", who="imke", unit="copperwing", at=60)["id"]
        def next_playing(fits):
            for name, data in events:
                if name == "playing" and fits(data["sittings"]):
                    return data["sittings"]
        self.assertEqual(next_playing(lambda s: s)[0]["title"]["title"], "Copperwing")
        self.world("watching/" + id, paused=True)
        self.assertTrue(next_playing(lambda s: s and s[0]["paused"]))
        self.world("watching/" + id, method="DELETE")
        self.assertEqual(next_playing(lambda s: not s), [])

    def test_one_evening_is_one_play_whatever_happens_to_it(self):
        """Pauses, another device, a restart of arrtery, a crash, and a restart of the media server under new numbers."""
        self.known()
        plex = self.plex()
        self.ready(plex)
        id = self.world("watching", who="imke", unit="copperwing", player="TV")["id"]
        self.shown(1)
        self.world("clock", advance="20m")
        first = self.at_least(20 * MINUTE)
        self.world("watching/" + id, paused=True)
        self.eventually(lambda: self.now()[0]["paused"])
        self.world("clock", advance="45m")
        self.world("watching/" + id, paused=False)
        self.eventually(lambda: not self.now()[0]["paused"])
        self.server.restart(gently=True)
        self.world("clock", advance="10m")
        self.at_least(30 * MINUTE)
        # A power cut in the middle, and nobody is asked for ten minutes.
        self.server.kill()
        self.world("clock", advance="10m")
        self.server.restart()
        again = self.at_least(40 * MINUTE)
        self.assertEqual(again["id"], first["id"])
        # The media server is restarted, all its numbers are others afterwards, and Imke goes on in the kitchen.
        self.world("trouble", service="plex", how="away")
        self.eventually(lambda: next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == plex)["snag"])
        self.world("watching", method="DELETE")
        self.world("library", renumber=True)
        self.world("watching", who="imke", unit="copperwing", at=41 * 60, player="Kitchen")
        self.world("trouble", method="DELETE")
        self.eventually(lambda: self.now()[0]["player"].startswith("Kitchen"))
        self.world("clock", advance="30m")
        self.at_least(70 * MINUTE)
        self.world("watching", method="DELETE")
        self.shown(0)
        plays = self.plays()
        self.assertEqual(len(plays), 1, plays)
        p = plays[0]
        self.assertEqual(("s-{}".format(p["id"]), p["finished"], p["title"]["id"]), (first["id"], False, self.title("Copperwing")["id"]))
        # 70 minutes of film and none of the pause, give or take what happened between two looks.
        self.assertAlmostEqual(p["watched_ms"] / MINUTE, 70, delta=2)
        self.assertGreater(p["ended"] - p["began"], 110 * 60)

    def test_seen_to_the_end_while_arrtery_was_away(self):
        self.known()
        self.ready(self.plex())
        id = self.world("watching", who="imke", unit="kettle-and-co/s02e03")["id"]
        self.shown(1)
        self.world("clock", advance="5m")
        self.at_least(5 * MINUTE)
        self.server.kill()
        self.world("watching/" + id, finish=True)
        # And something that it never saw at all.
        self.world("watched", who="teodor", unit="copperwing", at=self.world("")["now"])
        self.server.restart()
        plays = self.eventually(lambda: (lambda p: len(p) == 2 and all(x["finished"] for x in p) and p)(self.plays()))
        mine = next(p for p in plays if p["who"]["name"] == "imke.osei")
        self.assertAlmostEqual(mine["watched_ms"] / MINUTE, 5, delta=1)
        self.assertIn("imke.osei", next(u for s in self.title("Kettle & Co.")["seasons"] for u in s["units"] if s["number"] == 2 and u["episode"] == 3)["watched_by"])

    def test_history_outlives_the_numbers_of_the_media_server(self):
        self.known()
        for i, who in enumerate(("imke", "teodor", "rowan")):
            self.world("watched", who=who, unit="all", at="2026-10-0{}T20:00:00Z".format(i + 1), every="2h")
            self.world("watched", server="jellyfin", who=who, unit="all", at="2026-11-0{}T20:00:00Z".format(i + 1), every="2h")
        plex, jellyfin = self.plex(), self.jellyfin()
        self.ready(plex, jellyfin)
        before = self.eventually(lambda: (lambda p: all(x["title"]["id"] for x in p) and p)(self.plays()), what="every play to have found its title")
        self.assertEqual(len(before), 6 * len(self.world("library")["plex"]["files"]))
        self.assertTrue(all(p["finished"] for p in before))
        self.world("library", renumber=True)
        # Read again from the beginning, as somebody would who connects it anew.
        self.server.stop()
        with sqlite3.connect(self.server.home + "/arrtery.db") as db:
            db.execute("UPDATE server_state SET past = 0, looked = 0")
        self.server.start()
        self.eventually(lambda: "status/sessions/history" in json.dumps(self.world.asked("plex", since=self.world.asked()[-1]["n"] - 40)))
        time.sleep(1.5)
        self.assertEqual(self.plays(), before)

    def test_plays_are_tied_to_the_library_when_it_gets_to_know_them(self):
        """The media server is connected before the folders are chosen, as in setup."""
        self.world("watched", who="imke", unit="all", at="2026-12-01T20:00:00Z", every="1h")
        self.ready(self.plex())
        plays = self.plays()
        self.assertTrue(plays and all(p["title"]["id"] == 0 and p["title"]["title"] for p in plays))
        self.known()
        self.eventually(lambda: all(p["title"]["id"] for p in self.plays()), what="every play to find its title")

    def test_thousands_of_past_plays_and_no_slow_page(self):
        self.known()
        for who in ("imke", "teodor", "rowan", "sunniva"):
            self.world("watched", who=who, unit="copperwing", at="2024-01-01T20:00:00Z", times=600, every="37h")
            self.world("watched", who=who, unit="kettle-and-co/s01e01", at="2024-01-02T20:00:00Z", times=600, every="31h")
        began = time.monotonic()
        self.ready(self.plex())
        self.assertLess(time.monotonic() - began, 20)
        for path in ("plays", "plays?title={}".format(self.title("Copperwing")["id"]), "plays?who={}".format(self.api("GET", "/api/people")["people"][0]["id"]), "plays?kind=show&from=1735689600", "people", "overview", "now"):
            with self.subTest(path):
                began = time.monotonic()
                self.api("GET", "/api/" + path)
                self.assertLess(time.monotonic() - began, 0.5)
        people = self.api("GET", "/api/people")["people"]
        self.assertEqual(sorted(p["plays"] for p in people), [1200] * 4)
        self.assertEqual(len(self.plays("from=1735689600&kind=film")), sum(1 for p in self.world("watched") if p["unit"] == "copperwing" and p["at"] >= "2025-01-01"))

    def test_years_of_the_past_do_not_hide_who_is_watching_now(self):
        self.known()
        for who in ("imke", "teodor"):
            self.world("watched", who=who, unit="copperwing", at="2024-01-01T20:00:00Z", times=600, every="37h")
        self.world("trouble", service="plex", how="slow", seconds=12, only="history")
        plex = self.plex()
        self.eventually(lambda: self.world.asked("plex", "history"), what="its history to be asked for")
        began = time.monotonic()
        stream = self.world("watching", who="rowan", unit="slow-thunder", at=60)["id"]
        self.shown(1, wait=6)
        self.world("watching/" + stream, method="DELETE")
        self.shown(0, wait=6)
        self.assertLess(time.monotonic() - began, 11, "too slow to tell")
        self.assertEqual({p["who"]["name"] for p in self.plays()}, {"rowan"}, "the past is here already, so this proves nothing")
        self.world("trouble", service="plex", how="fine")
        self.ready(plex)
        self.assertEqual(len(self.plays()), 1201)

    def test_the_days_of_the_front_page_count_what_was_watched(self):
        self.known()
        self.ready(self.plex())
        id = self.world("watching", who="imke", unit="copperwing")["id"]
        self.shown(1)
        self.world("clock", advance="30m")
        self.at_least(30 * MINUTE)
        self.world("watching/" + id, method="DELETE")
        self.shown(0)
        days = self.api("GET", "/api/overview")["days"]
        self.assertEqual(len(days), 14)
        self.assertEqual(sum(d["plays"] for d in days), 1)
        self.assertAlmostEqual(sum(d["minutes"] for d in days), 30, delta=2)

    def test_nonsense_is_a_400(self):
        for query in ("who=x", "title=x", "kind=song", "from=yesterday", "until=99999999999999999999", "after=5", "after=x-1", "server=-1"):
            with self.subTest(query):
                self.assertEqual(self.api.ask("GET", "/api/plays?" + query).status, 400)

    def test_a_media_server_that_hangs_holds_up_nobody(self):
        """With as few threads as a small board has."""
        self.known()
        self.server.stop()
        self.server.env["BLOOD_THREADS"] = "1"
        self.server.start()
        self.plex(), self.jellyfin()
        self.world("trouble", service="plex", how="slow", seconds=8)
        self.world("trouble", service="jellyfin", how="slow", seconds=8)
        time.sleep(1.5)
        slowest = 0
        for _ in range(20):
            began = time.monotonic()
            self.api("GET", "/api/titles")
            slowest = max(slowest, time.monotonic() - began)
            time.sleep(0.1)
        self.assertLess(slowest, 1)


class OtherNames(Sofa):
    """A media server in a container, on another machine or behind another mount calls our folders something else, and nobody has said what."""
    films_there = ("copperwing", "slow-thunder", "two-moons", "button-museum", "gravelmouth", "what-the-kelp-knew")
    shows_there = ("kettle-and-co", "glass-parish-2021", "sable-junction")

    def connected(self, part):
        s = self.world.key(part)
        return self.api("POST", "/api/connections", {"part": part, "settings": {"address": s["address"], "token" if part == "plex" else "key": s["token" if part == "plex" else "key"]}})

    def connection(self, id):
        return next(c for c in self.api("GET", "/api/connections")["connections"] if c["id"] == id)

    def found(self, id, films, tv, wait=30):
        want = {k: v for k, v in (("films_there", films), ("tv_there", tv)) if v}
        return self.eventually(lambda: self.connection(id)["found"] == want, wait=wait, what="arrtery to find out what it calls the folders")

    def lists(self, part):
        """How often all that it has was asked for."""
        return len([r for r in self.world.asked(part, "/library/sections/1/all" if part == "plex" else "/Items") if "includeGuids" in r["query"] or r["query"].get("includeItemTypes") == "Movie,Episode" and r["query"].get("startIndex") == "0" and "DateCreated" in r["query"].get("sortBy", "")])

    def goes_by_them(self, part, films, tv):
        """Asking what it takes our files for, telling it of new ones, and who is watching what."""
        odd = self.world("files", folder=self.tv, title="lamp-street-il", **{"as": "Lamp Street/Season {s}/{e:02d}.mkv"})["made"]
        self.known()
        self.world("library", films=self.films, tv=self.tv, films_as=films, tv_as=tv, takes={os.path.join(self.tv, "Lamp Street"): "lamp-street-il"})
        it = self.connected(part)
        self.assertEqual((it["found"], [u["name"] for u in self.recognition()["unclear"]]), ({}, ["Lamp Street"]))
        self.found(it["id"], films, tv)
        self.eventually(lambda: self.title("Lamp Street", 2012) and self.title("Lamp Street", 2012)["here"] == len(odd), wait=30, what="the question to be answered")
        c = self.connection(it["id"])
        # What was typed in is nothing, and stays so.
        self.assertEqual((c["snag"], "films_there" in c["settings"], "tv_there" in c["settings"]), (None, False, False))
        self.world("shelve", folder=self.films, titles=["marrow-and-tin"], kind="film")
        self.api("POST", "/api/recognition", {"do": "go"})
        has = lambda: any("Marrow" in f["path"] for f in self.world("library")[part]["files"])
        self.eventually(has, wait=60, what="it to have the new film")
        self.world("watching", server=part, who="imke", unit="kettle-and-co/s02e03", at=60)
        on = self.shown(1)[0]
        self.assertEqual((on["title"]["id"], on["label"]), (self.title("Kettle & Co.")["id"], "Season 2, episode 3"))
        # Once it is known it is not looked for again.
        n = self.lists(part)
        self.assertGreater(n, 0)
        self.world("clock", advance="3d")
        self.never(lambda: self.lists(part) > n, wait=3)
        self.assertIsNone(self.connection(it["id"])["snag"])
        self.no_strangers()
        return it["id"]

    def test_plex_in_a_container(self):
        self.goes_by_them("plex", "/data/movies", "/data/series")

    def test_jellyfin_in_a_container(self):
        self.goes_by_them("jellyfin", "/data/movies", "/data/series")

    def test_plex_on_windows(self):
        self.goes_by_them("plex", "D:\\Media\\Films", "\\\\attic\\media\\tv")

    def test_jellyfin_on_windows(self):
        self.goes_by_them("jellyfin", "E:\\Films", "D:\\Media\\TV Shows")

    def test_only_one_folder_has_another_name(self):
        self.world("library", films=self.films, tv=self.tv, tv_as="/mnt/shows")
        self.known()
        id = self.connected("plex")["id"]
        self.found(id, None, "/mnt/shows")
        self.world("shelve", folder=self.films, titles=["marrow-and-tin"], kind="film")
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: any("Marrow" in f["path"] for f in self.world("library")["plex"]["files"]), wait=60, what="Plex to have the new film")

    def test_what_somebody_typed_in_goes_first(self):
        """Also when it is wrong, but then it is said."""
        self.world("library", films=self.films, tv=self.tv, films_as="/data/movies", tv_as="/data/series")
        self.known()
        s = self.world.key("plex")
        settings = {"address": s["address"], "token": s["token"], "films_there": "/data/film"}
        id = self.api("POST", "/api/connections", {"part": "plex", "settings": settings})["id"]
        self.found(id, None, "/data/series")
        said = "Nothing that Plex has is in /data/film, which was filled in here as its name for your folder with films. It has them in /data/movies."
        self.eventually(lambda: self.connection(id)["snag"], what="the slip to be said")
        self.assertEqual((self.connection(id)["snag"]["said"], self.connection(id)["settings"]["films_there"]), (said, "/data/film"))
        # Put right, and then taken out again: what arrtery knows is as good.
        self.api("PUT", "/api/connections/{}".format(id), {"part": "plex", "settings": dict(settings, films_there="/data/movies", token={"set": True})})
        self.eventually(lambda: self.connection(id)["snag"] is None and self.connection(id)["found"] == {"tv_there": "/data/series"}, what="it to be well")
        settings.pop("films_there")
        self.api("PUT", "/api/connections/{}".format(id), {"part": "plex", "settings": dict(settings, token={"set": True})})
        self.found(id, "/data/movies", "/data/series")

    def test_a_server_with_nothing_of_ours_is_said_once_and_left_in_peace(self):
        other = os.path.join(self.world.home, "media", "other")
        self.world("shelve", folder=other, titles="all", kind="show")
        # Its videos have other names than ours, so nothing fits.
        for at, _, files in os.walk(other, topdown=False):
            for f in files:
                os.rename(os.path.join(at, f), os.path.join(at, "x " + f))
        self.world("library", films=self.films, tv=other, films_as="/data/movies", tv_as="/data/series")
        for f in os.listdir(self.films):
            shutil.move(os.path.join(self.films, f), os.path.join(self.films, "Old " + f))
        self.known()
        id = self.connected("plex")["id"]
        snag = self.eventually(lambda: self.connection(id)["snag"], wait=30, what="it to be said")
        self.assertRegex(snag["said"], r"^Plex has \d+ videos, and arrtery finds none of them in your folders: its films are in /data/movies, and its shows in /data/series\. If that is what Plex calls your folders, say so here\.")
        self.assertEqual((snag["cause"], self.connection(id)["found"]), ("setup", {}))
        # It is with the other things that need a look, and nobody's phone rings for it.
        self.assertEqual(next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == id)["snag"]["said"], snag["said"])
        self.api("POST", "/api/connections", {"part": "webhook", "settings": {"address": self.world.key("hook")["address"] + "/anything"}})
        n = self.lists("plex")
        self.world("clock", advance="50m")
        self.never(lambda: self.lists("plex") > n, wait=3)
        self.world("clock", advance="20m")
        self.eventually(lambda: self.lists("plex") == n + 1, what="it to be asked once more, an hour later")
        self.world("clock", advance="2h")
        self.never(lambda: self.lists("plex") > n + 1, wait=3)
        self.assertEqual([r for r in self.world.asked("hook") if "Plex" in json.dumps(r)], [])
        # Once it has ours the word is taken back.
        self.world("library", films=self.films, tv=self.tv, films_as="/data/movies", tv_as="/data/series")
        self.world("clock", advance="12h")
        self.found(id, "/data/movies", "/data/series")
        self.eventually(lambda: self.connection(id)["snag"] is None, what="it to be well")

    def test_other_folders_are_found_out_anew(self):
        self.world("library", films=self.films, tv=self.tv, films_as="/data/movies", tv_as="/data/series")
        self.known()
        id = self.connected("plex")["id"]
        self.found(id, "/data/movies", "/data/series")
        # Our films move to another disk, and Plex finds them there under another name.
        moved = os.path.join(self.world.home, "media", "larger")
        shutil.move(self.films, moved)
        self.world("library", films=moved, films_as="/disk2/movies")
        self.api("PUT", "/api/folders", {"films": moved, "tv": self.tv})
        self.found(id, "/disk2/movies", "/data/series")
        # And then Plex moves by itself. It is told of a new film where there is nothing any more, and that is when it shows.
        self.world("library", films=moved, films_as="/disk3/movies")
        self.world("clock", advance="2h")
        self.films = moved
        self.world("shelve", folder=self.films, titles=["marrow-and-tin"], kind="film")
        self.api("POST", "/api/recognition", {"do": "go"})
        self.found(id, "/disk3/movies", "/data/series", wait=60)
        self.eventually(lambda: any("Marrow" in f["path"] for f in self.world("library")["plex"]["files"]), wait=60, what="Plex to have the new film")


class Telling(Sofa):
    def of_plex(self):
        return {f["path"] for f in self.world("library")["plex"]["files"]}

    def of_jellyfin(self):
        return {f["path"] for f in self.world("library")["jellyfin"]["files"]}

    def test_a_new_file_is_seen_within_a_minute_and_nothing_else_is_looked_at(self):
        self.known()
        self.ready(self.plex(), self.jellyfin())
        since = self.world.asked()[-1]["n"]
        path = self.put(self.tv, "Kettle & Co. (2009)/Season 02/Kettle & Co. - S02E03 - Another copy.mkv")
        self.world("shelve", folder=self.films, titles=["marrow-and-tin"], kind="film")
        self.api("POST", "/api/recognition", {"do": "go"})
        began = time.monotonic()
        film = next(os.path.join(d, f) for d, _, fs in os.walk(self.films) for f in fs if "Marrow" in f)
        self.eventually(lambda: {path, film} <= self.of_plex() and {path, film} <= self.of_jellyfin(), wait=60, what="both servers to have both files")
        self.assertLess(time.monotonic() - began, 60)
        # They were sent to two folders, once, and then asked whether they had noticed.
        def done():
            with sqlite3.connect("file:{}/arrtery.db?mode=ro".format(self.server.home), uri=True) as db:
                return db.execute("SELECT count(*), sum(done), max(times) FROM told").fetchone()
        self.eventually(lambda: done() == (4, 4, 1), what="arrtery to know that they have")
        sent = [r["query"].get("path") for r in self.world.asked("plex", "/refresh", since=since)]
        self.assertEqual(sorted(sent), sorted([os.path.join(self.tv, "Kettle & Co. (2009)"), os.path.dirname(film)]))
        self.assertEqual(len(self.world.asked("jellyfin", "/Media/Updated", since=since)), 1)
        self.assertEqual(self.world.asked("jellyfin", "/Library/Refresh"), [])

    def test_a_server_in_a_container_has_other_names_for_the_folders(self):
        """So few files are here that nobody can tell by them what it calls the folders, and then its owner may say so."""
        self.world("library", films=self.films, tv=self.tv, films_as="/data/films", tv_as="/data/tv")
        self.known()
        s = self.world.key("plex")
        plex = {"part": "plex", "settings": {"address": s["address"], "token": s["token"]}}
        id = self.api("POST", "/api/connections", plex)["id"]
        self.ready(id)
        self.world("shelve", folder=self.films, titles=["marrow-and-tin"], kind="film")
        self.api("POST", "/api/recognition", {"do": "go"})
        snag = lambda: next(c["snag"] for c in self.api("GET", "/api/connections")["connections"] if c["id"] == id)
        self.assertIn("another name for it", self.eventually(snag, what="Plex not to know the folder")["said"])
        # What it says is asked on the page of this connection, and nobody has to say it for a server on the same machine.
        optional = [s["key"] for p in self.api("GET", "/api/parts")["parts"] if p["id"] == "plex" for s in p["settings"] if not s["needed"]]
        self.assertEqual(optional, ["trust", "films_there", "tv_there"])
        plex["settings"].update(films_there="/data/films", tv_there="/data/tv/")
        self.assertEqual(self.api("PUT", "/api/connections/{}".format(id), plex)["found"], {})
        self.eventually(lambda: any("Marrow" in p for p in self.of_plex()), wait=60, what="Plex to have the film")
        self.eventually(lambda: snag() is None, what="Plex to be well")
        self.assertIn("/data/films/Marrow & Tin (2023)", [r["query"].get("path") for r in self.world.asked("plex", "/refresh")])
        self.world("watching", who="imke", unit="marrow-and-tin", at=60)
        self.assertEqual(self.shown(1)[0]["title"]["id"], self.title("Marrow & Tin")["id"])

    def test_what_is_deleted_is_gone_there_too(self):
        self.known()
        self.ready(self.plex(), self.jellyfin())
        self.assertTrue(any("Copperwing" in p for p in self.of_plex()))
        self.api("DELETE", "/api/titles/{}?files=delete".format(self.title("Copperwing")["id"]))
        self.eventually(lambda: not any("Copperwing" in p for p in self.of_plex() | self.of_jellyfin()), what="both to have forgotten it")

    def test_a_server_that_is_away_hears_of_it_later_even_after_a_crash(self):
        self.known()
        plex = self.plex()
        self.ready(plex)
        self.world("trouble", service="plex", how="away")
        self.api("DELETE", "/api/titles/{}?files=delete".format(self.title("Copperwing")["id"]))
        self.server.kill()
        self.server.restart()
        time.sleep(1)
        self.assertTrue(any("Copperwing" in p for p in self.of_plex()))
        self.world("trouble", method="DELETE")
        self.eventually(lambda: not any("Copperwing" in p for p in self.of_plex()))

    def test_a_folder_that_no_library_looks_into_is_named(self):
        self.known()
        plex = self.plex()
        self.ready(plex)
        elsewhere = os.path.join(self.world.home, "elsewhere")
        os.makedirs(elsewhere)
        self.world("library", server="plex", films=elsewhere)
        self.api("DELETE", "/api/titles/{}?files=delete".format(self.title("Copperwing")["id"]))
        snag = self.eventually(lambda: next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == plex)["snag"])
        self.assertEqual(snag["cause"], "setup")
        self.assertIn("Copperwing (2025)", snag["said"])
        # Who is watching is known all the same, and the trouble does not come and go with every look.
        self.world("watching", who="imke", unit="kettle-and-co/s02e03")
        self.shown(1)
        well = lambda: next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == plex)["snag"] is None
        # Also when there is nothing more to tell it.
        self.never(well, wait=12)
        with open(self.server.log) as f:
            self.assertNotIn("Plex is well again", f.read())
        # Until its owner adds the folder. Nobody has to tell arrtery that.
        self.world("library", server="plex", films=self.films)
        self.eventually(well, wait=30, what="the folder to be looked into")


class Keys(Sofa):
    def test_a_key_that_may_only_look(self):
        """For a screen on the wall, or a home that dims the lights."""
        self.known()
        self.ready(self.plex())
        key = self.api("POST", "/api/keys", {"name": "Hallway", "read_only": True})
        self.assertEqual([(k["name"], k["read_only"]) for k in self.api("GET", "/api/keys")["keys"]], [("Hallway", True)])
        wall = Client(self.server)
        wall.key = key["key"]
        self.world("watching", who="imke", unit="copperwing", at=60)
        self.shown(1)
        self.assertEqual(wall("GET", "/api/now")["sittings"][0]["title"]["title"], "Copperwing")
        for path in ("state", "plays", "people", "overview", "titles", "titles/1", "news", "health"):
            with self.subTest(path):
                self.assertEqual(wall.ask("GET", "/api/" + path).status, 200)
        # What things are called, and not where they are.
        self.assertEqual(wall("GET", "/api/titles/{}".format(self.title("Copperwing")["id"]))["unit"]["file"]["path"], os.path.basename(self.title("Copperwing")["unit"]["file"]["path"]))
        self.assertEqual({r["path"] for r in wall("GET", "/api/health")["roots"]}, {"tv", "films"})
        poster = self.eventually(lambda: self.now()[0]["title"]["poster"])
        self.assertEqual(wall.ask("GET", poster).status, 200)
        # Nothing that changes anything, that says how arrtery is set up, or that makes it ask somebody.
        for method, path, body in (("POST", "titles/1/want", {"want": "none"}), ("DELETE", "titles/1?files=delete", None), ("GET", "keys", None), ("POST", "keys", {"name": "more"}), ("GET", "connections", None), ("GET", "browse?path=/", None),
                                   ("GET", "find?words=moth", None), ("GET", "folders", None), ("POST", "wants/1", {"do": "approve"}), ("PUT", "requesters/2", {"approve": "always"}), ("PUT", "owner", {"password": "x", "new": "y"}), ("DELETE", "session", None)):
            with self.subTest(method + " " + path):
                a = wall.ask(method, "/api/" + path, body)
                self.assertEqual((a.status, a.json["error"]["code"]), (403, "read_only"))
        self.assertTrue(self.title("Copperwing"))
        # It hears events, and nothing more once it is taken away.
        self.api("DELETE", "/api/keys/{}".format(key["id"]))
        self.assertEqual(wall.ask("GET", "/api/now").status, 401)


if __name__ == "__main__":
    unittest.main()
