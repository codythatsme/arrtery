"""What is in the folders already: recognised by itself, or asked about, and kept in step with the disk."""
import json
import os
import shutil
import sqlite3
import unittest

import test_connections
from harness import E2E, ROOT


class Library(E2E):
    def setUp(self):
        super().setUp()
        self.owner()
        self.films_known()

    def films_known(self):
        """TMDB wants a key."""
        c = next(c for c in self.api("GET", "/api/connections")["connections"] if c["part"] == "tmdb")
        self.api("PUT", "/api/connections/{}".format(c["id"]), {"part": "tmdb", "settings": {"key": self.world.key("tmdb")["key"]}})

    def choose(self):
        return self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})

    def put(self, folder, path, size=100000):
        path = os.path.join(folder, path)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(b"v" * size)
        return path

    def recognition(self):
        return self.api("GET", "/api/recognition")

    def settled(self, wait=60):
        """Until nothing is left to look at. What only the owner can say may be left."""
        def look():
            r = self.recognition()
            return r if not r["first"] and not r["busy"] else None
        return self.eventually(look, wait=wait, every=0.2, what="everything to be looked at")

    def titles(self, query=""):
        return self.api("GET", "/api/titles" + query)["titles"]

    def title(self, name, year=None):
        t = next((t for t in self.titles() if t["title"] == name and (year is None or t["year"] == year)), None)
        return t and self.api("GET", "/api/titles/{}".format(t["id"]))

    def here(self, name, year=None):
        """"1x02" of every episode that is here."""
        t = self.title(name, year)
        return sorted("{}x{:02d}".format(s["number"], u["episode"]) for s in t["seasons"] for u in s["units"] if u["status"] == "here")


class Recognising(Library):
    def test_a_neat_collection_is_known_whole(self):
        made = self.world("shelve", folder=self.films, titles="all", kind="film")["made"] + self.world("shelve", folder=self.tv, titles="all", kind="show")["made"]
        before = self.on_disk()
        self.choose()
        r = self.settled(120)
        self.assertEqual([(u["name"], u["said"]) for u in r["unclear"]], [])
        self.assertEqual((r["known"], r["of"], r["more"], r["snag"]), (len(made), len(made), 0, None))
        # The right ones, too: a daily show goes by its days, and of two with one name each has its own.
        late = self.title("Late with Odalys Finch")
        days = {u["airs"] for s in late["seasons"] for u in s["units"] if u["status"] == "here"}
        self.assertEqual(days, {os.path.basename(m).split(" - ")[1] for m in made if "Odalys" in m})
        self.assertEqual((len(self.here("The Glass Parish", 2008)), len(self.here("The Glass Parish", 2021))), (12, 16))
        self.assertEqual({t["title"] for t in self.titles("?status=here&kind=film")}, {t["title"] for t in self.titles("?kind=film")})
        o = self.api("GET", "/api/overview")
        self.assertEqual((o["films"]["count"], o["shows"]["count"], o["films"]["count"] + o["shows"]["episodes"]), (23, 15, len(made)))
        self.assertIn("The Tidewater Office", [s["title"]["title"] for s in o["soon"]])
        self.assertIn("knows {} videos".format(len(made)), self.api("GET", "/api/news")["news"][0]["said"])
        # Nothing was touched, and nobody else was asked.
        self.assertEqual(self.on_disk(), before)
        self.no_strangers()

    def on_disk(self):
        return sorted((os.path.join(d, f), os.stat(os.path.join(d, f)).st_mtime_ns, os.stat(os.path.join(d, f)).st_ino) for top in (self.films, self.tv) for d, _, files in os.walk(top) for f in files if not f.startswith("."))

    def test_how_people_keep_things(self):
        for path in ("Copperwing.2025.1080p.WEB-GRP/Copperwing.2025.1080p.WEB-GRP.mkv", "Slow.Thunder.2013.720p.mkv", "Folding {tmdb-9000023}/whatever.mkv", "Drama/Marrow & Tin (2023)/film.mkv", "Kürbis und Blech (2023)/Kürbis und Blech.mkv",
                     "Two Moons over Kessel (2022)/CD1/moons.avi", "Two Moons over Kessel (2022)/CD2/moons.avi", "Last Chimney Sweep, The (2016)/The Last Chimney Sweep.mp4"):
            self.put(self.films, path)
        self.put(self.films, "Copperwing.2025.1080p.WEB-GRP/Sample/copperwing-sample.mkv", 900)
        self.put(self.films, "Copperwing.2025.1080p.WEB-GRP/Copperwing.2025.1080p.WEB-GRP.nl.srt", 90)
        for path in ("Kettle & Co/Season 1/Kettle & Co - 1x01.mkv", "Kettle & Co/Season 2/02.mkv", "Kettle & Co/Kettle.and.Co.S03.720p-GRP/Kettle.and.Co.S03E04.720p-GRP.mkv", "Sable.Junction.S01.1080p-GRP/Sable.Junction.S01E01.1080p-GRP.mkv",
                     "Sable.Junction.S02E05.1080p-GRP/0a4f19c2.mkv", "Beekeepers of Route 9/Specials/S00E01.mkv", "Pens [tvdbid-8900012]/Season 1/Quillfeather - S01E01-E02.mkv", "The Clock House/S01E01.mkv", "Eleven.Doors.Down.S01E03.1080p.mkv",
                     "Drawn/[Grp] Paper Comets - 13 [1080p].mkv", "Orbital Janitors/Season 1/Orbital Janitors - S01E01 - Pilot.mkv", "Orbital Janitors/Season 1/Behind The Scenes/The Mop.mkv"):
            self.put(self.tv, path)
        self.choose()
        r = self.settled()
        self.assertEqual([(u["name"], u["said"]) for u in r["unclear"]], [])
        self.assertEqual((r["known"], r["of"]), (19, 19), [t for t in self.titles() if t["here"] == 0])
        self.assertEqual({t["title"] for t in self.titles("?kind=film")}, {"Copperwing", "Slow Thunder", "Fifty Ways to Fold a Map", "Marrow & Tin", "Two Moons over Kessel", "The Last Chimney Sweep"})
        for name, want in (("Kettle & Co.", ["1x01", "2x02", "3x04"]), ("Sable Junction", ["1x01", "2x05"]), ("Beekeepers of Route 9", ["0x01"]), ("Quillfeather", ["1x01", "1x02"]), ("La Casa del Reloj", ["1x01"]), ("Eleven Doors Down", ["1x03"]),
                           ("Paper Comets", ["2x01"]), ("Orbital Janitors", ["1x01"])):
            self.assertEqual(self.here(name), want, name)
        film = self.title("Copperwing")["unit"]["file"]
        self.assertEqual((film["look"], film["tracks"]), ("1080p", [{"kind": "subtitles", "language": "nl", "inside": False}]))
        self.assertEqual(self.title("Marrow & Tin")["unit"]["file"]["look"], "unknown")

    def test_what_is_not_clear_is_asked_once(self):
        self.put(self.films, "Harbour Nine/Harbour Nine.mkv")
        self.put(self.films, "holiday/beach.mkv")
        self.put(self.tv, "The Glass Parish/S01E07.mkv")
        self.put(self.tv, "Kettle & Co/Season 1/an evening with friends.mkv")
        self.choose()
        r = self.settled()
        asked = {u["name"]: u for u in r["unclear"]}
        self.assertEqual(set(asked), {"Harbour Nine", "holiday", "The Glass Parish"})
        nine = asked["Harbour Nine"]
        self.assertEqual((nine["kind"], nine["path"], nine["videos"], nine["said"]), ("film", os.path.join(self.films, "Harbour Nine"), 1, "There are 2 films called “Harbour Nine”."))
        self.assertEqual([(g["title"], g["year"], g["id"]) for g in nine["guesses"]], [("Harbour Nine", 2025, None), ("Harbour Nine", 2017, None)] if nine["guesses"][0]["year"] == 2025 else [("Harbour Nine", 2017, None), ("Harbour Nine", 2025, None)])
        self.eventually(lambda: all(g["poster"] for u in self.recognition()["unclear"] if u["name"] == "Harbour Nine" for g in u["guesses"]), what="the pictures of both")
        picture = next(g["poster"] for u in self.recognition()["unclear"] if u["name"] == "Harbour Nine" for g in u["guesses"])
        self.assertEqual(self.api.ask("GET", picture).headers["Content-Type"], "image/jpeg")
        # The second of the two, and the holiday is nobody's business.
        second = next(g for g in nine["guesses"] if g["year"] == 2025)
        self.api("POST", "/api/recognition/{}".format(nine["id"]), {"kind": "film", "ids": second["ids"]})
        self.api("POST", "/api/recognition/{}".format(asked["holiday"]["id"]), {"never": True})
        self.api("POST", "/api/recognition/{}".format(nine["id"] + 1000), {"never": True}, status=404)
        self.eventually(lambda: self.title("Harbour Nine", 2025), what="the film to be known")
        self.assertIsNone(self.title("Harbour Nine", 2017))
        # Nobody is asked about either again, not after a restart and not after another look.
        self.server.restart(gently=True)
        self.world("clock", advance="7h")
        self.eventually(lambda: [u["name"] for u in self.recognition()["unclear"]] == ["The Glass Parish"])
        # Of the show with a video that says nothing, the page of the show asks.
        k = self.title("Kettle & Co.")
        self.assertEqual([u["name"] for u in k["unsure"]], ["Kettle & Co/Season 1/an evening with friends.mkv"])
        could = {c["label"]: c["unit"] for c in k["unsure"][0]["could_be"]}
        self.api("POST", "/api/titles/{}/match".format(k["id"]), {"name": k["unsure"][0]["name"], "units": [could["Season 1, episode 5"]]})
        self.assertEqual((self.here("Kettle & Co."), self.title("Kettle & Co.")["unsure"]), (["1x05"], []))

    def test_killed_in_the_middle_it_goes_on_where_it_was(self):
        made = self.world("shelve", folder=self.films, titles="all", kind="film")["made"]
        self.server.die_when("tmdb", "/3/movie/", "after", skip=6)
        self.choose()
        self.server.wait_dead()
        self.server.restart()
        self.server.die_when("tmdb", "/3/search/", "before", skip=5)
        self.server.wait_dead()
        self.server.restart()
        self.assertGreaterEqual(self.recognition()["known"], 5)
        r = self.settled()
        self.assertEqual((r["known"], r["of"]), (len(made), len(made)))
        self.assertEqual(len(self.titles()), len(made))
        # What was known before was not asked about again: a search and the facts for each, and a few of them twice.
        self.assertLess(len(self.world.asked("tmdb", "/3/movie/")), len(made) + 6)

    def test_it_rests_when_told_to_and_when_nobody_answers(self):
        self.world("shelve", folder=self.films, titles="all", kind="film")
        self.api("POST", "/api/recognition", {"do": "stop"})
        self.choose()
        r = self.eventually(lambda: self.recognition()["of"] == 23 and self.recognition())
        self.assertEqual((r["busy"], r["known"], r["snag"]["cause"]), (False, 0, "paused"))
        self.server.restart()
        self.never(lambda: self.recognition()["known"], wait=1.5)
        self.world("trouble", service="tmdb", how="error")
        self.api("POST", "/api/recognition", {"do": "go"})
        r = self.eventually(lambda: self.recognition()["snag"] and self.recognition()["snag"]["cause"] == "offline" and self.recognition())
        self.assertEqual((r["busy"], r["known"], r["first"]), (False, 0, True))
        # It does not go on asking somebody who has trouble.
        asked = len(self.world.asked("tmdb"))
        self.never(lambda: len(self.world.asked("tmdb")) > asked + 4, wait=2)
        self.world("trouble", method="DELETE")
        self.world("clock", advance="20m")
        self.assertEqual(self.settled()["known"], 23)


class Keeping(Library):
    """What changes on the disk changes here, and a disk that is away changes nothing."""
    def setUp(self):
        super().setUp()
        self.world("shelve", folder=self.tv, titles=["kettle-and-co"], kind="show")
        self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder", "marrow-and-tin"], kind="film")
        self.choose()
        self.settled()

    def later(self, much="7h"):
        self.world("clock", advance=much)

    def test_moved_new_and_gone(self):
        k = self.title("Kettle & Co.")
        units = {u["id"]: u["status"] for s in k["seasons"] for u in s["units"]}
        shutil.move(os.path.join(self.tv, "Kettle & Co. (2009)"), os.path.join(self.tv, "Kettle and Co"))
        self.put(self.films, "Two Moons over Kessel (2022)/film.mkv")
        os.remove(os.path.join(self.films, "Copperwing (2025)", "Copperwing (2025) 1080p.mkv"))
        self.later()
        self.eventually(lambda: self.title("Two Moons over Kessel"), what="the new film to be found")
        after = self.title("Kettle & Co.")
        self.assertEqual((after["id"], {u["id"]: u["status"] for s in after["seasons"] for u in s["units"]}), (k["id"], units))
        self.assertEqual(self.eventually(lambda: self.title("Copperwing")["status"] == "suspect" and self.title("Copperwing"))["said"], "It could not be seen last time. It is not treated as deleted.")
        for _ in range(3):
            self.later("1d")
            self.eventually(lambda: self.world("clock") and self.api("GET", "/api/health"))
            self.eventually_swept()
        self.assertEqual(self.eventually(lambda: self.title("Copperwing")["status"] == "unwanted" and self.title("Copperwing"))["here"], 0)
        self.assertTrue(any("removed from its folder" in n["said"] for n in self.api("GET", "/api/news")["news"]))

    def eventually_swept(self):
        """Every root has been gone through since the clock was moved."""
        now = self.world("clock")["now"]
        def look():
            with sqlite3.connect("file:{}?mode=ro".format(os.path.join(self.server.home, "arrtery.db")), uri=True, timeout=5) as db:
                return all(s >= now - 5 for s, in db.execute("SELECT swept FROM root"))
        self.eventually(look, what="every root to be gone through")

    def test_somebody_can_say_look_now(self):
        self.put(self.films, "Two Moons over Kessel (2022)/film.mkv")
        self.never(lambda: self.title("Two Moons over Kessel"), wait=1.5)
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: self.title("Two Moons over Kessel"), what="the new film to be found")

    def test_a_disk_that_is_away_takes_nothing_with_it(self):
        away = self.films + ".away"
        os.rename(self.films, away)
        os.makedirs(self.films)
        self.later("1d")
        self.assertEqual(self.eventually(lambda: self.title("Copperwing")["status"] == "suspect" and self.title("Copperwing"))["said"], "The folder it is in is away. Nothing is lost.")
        for _ in range(4):
            self.later("1d")
        self.never(lambda: len(self.titles("?kind=film")) != 3, wait=1)
        self.assertEqual(self.recognition()["known"], 24 + 3)
        shutil.rmtree(self.films)
        os.rename(away, self.films)
        self.later("2m")
        self.eventually(lambda: self.title("Copperwing")["status"] == "here", what="the disk to be back")

    def test_facts_are_asked_for_again_in_time_and_not_all_at_once(self):
        # A finished show and old films: nobody asks for weeks.
        before = len(self.world.asked("tmdb")) + len(self.world.asked("tvmaze"))
        self.later("30d")
        self.never(lambda: len(self.world.asked("tmdb")) + len(self.world.asked("tvmaze")) > before, wait=1.5)
        self.later("120d")
        self.api("POST", "/api/session", {"name": "rowan", "password": "correct horse battery"})
        self.eventually(lambda: len({r["path"] for r in self.world.asked("tmdb", "/3/movie/")}) and len(self.world.asked("tmdb")) + len(self.world.asked("tvmaze")) >= before + 8, what="all four to be asked about again")
        self.assertEqual(self.recognition()["known"], 24 + 3)


class Asking(Library):
    def find(self, words, kind=""):
        def look():
            f = self.api("GET", "/api/find?words={}&kind={}".format(words, kind))
            return None if f["looking"] else f
        return self.eventually(look, what="somebody to have looked")

    def test_a_film_that_is_found_can_be_asked_for(self):
        f = self.find("moth")
        self.assertIsNone(f["snag"])
        moth = next(x for x in f["found"] if x["title"] == "The Moth Department")
        self.assertEqual((moth["kind"], moth["id"], moth["status"], moth["year"]), ("show", None, None, 2025))
        self.assertTrue(self.eventually(lambda: next(x for x in self.find("moth")["found"] if x["title"] == "The Moth Department")["poster"]).startswith("/api/posters/x"))
        whole = self.api("GET", "/api/find/show/{}%3A{}".format(moth["ids"][0]["key"], moth["ids"][0]["value"]))
        self.assertEqual([(s["number"], s["units"]) for s in whole["seasons"]], [(1, 8), (2, 8)])
        self.api("GET", "/api/find/show/tvmaze%3A1", status=404)
        # Asked for, it has its name at once and its episodes in a moment.
        id = self.api("POST", "/api/titles", {"kind": "show", "ids": moth["ids"], "want": "season", "season": 2, "quality": {"look": "4k", "size": "small"}})["id"]
        t = self.api("GET", "/api/titles/{}".format(id))
        self.assertEqual((t["title"], t["want"], t["quality"]), ("The Moth Department", "some", {"look": "4k", "size": "small", "own": True}))
        t = self.eventually(lambda: self.api("GET", "/api/titles/{}".format(id))["seasons"] and self.api("GET", "/api/titles/{}".format(id)))
        self.assertEqual([(s["number"], {u["status"] for u in s["units"]}) for s in t["seasons"]], [(2, {"wanted"}), (1, {"unwanted"})])
        self.assertEqual(self.eventually(lambda: self.api("GET", "/api/titles/{}".format(id))["poster"]), "/api/posters/{}".format(id))
        again = next(x for x in self.find("moth")["found"] if x["title"] == "The Moth Department")
        self.assertEqual((again["id"], again["status"]), (id, "wanted"))
        self.assertEqual(self.api("POST", "/api/titles", {"kind": "show", "ids": moth["ids"], "want": "all"})["id"], id)
        for want, statuses in (("new", {"unwanted"}), ("none", {"unwanted"}), ("all", {"wanted"})):
            self.api("POST", "/api/titles/{}/want".format(id), {"want": want})
            t = self.api("GET", "/api/titles/{}".format(id))
            self.assertEqual((t["want"], {u["status"] for s in t["seasons"] for u in s["units"]}), (want, statuses))
        self.api("PUT", "/api/titles/{}/quality".format(id), {"own": None})
        self.assertFalse(self.api("GET", "/api/titles/{}".format(id))["quality"]["own"])

    def test_a_number_alone_will_do(self):
        id = self.api("POST", "/api/titles", {"kind": "film", "ids": [{"key": "tmdb", "value": "9000033"}], "want": "all"})["id"]
        self.assertEqual(self.api("GET", "/api/titles/{}".format(id))["title"], "A film (tmdb 9000033)")
        nobody = self.eventually(lambda: [n for n in self.api("GET", "/api/news")["news"] if "Nobody knows" in n["said"]])
        self.assertEqual(nobody[0]["title"], id)
        id = self.api("POST", "/api/titles", {"kind": "film", "ids": [{"key": "tmdb", "value": "9000004"}], "want": "all"})["id"]
        self.assertTrue(self.eventually(lambda: self.api("GET", "/api/titles/{}".format(id))["about"]))

    def test_nonsense_is_a_400(self):
        good = {"kind": "film", "ids": [{"key": "tmdb", "value": "9000004"}], "want": "all"}
        for change in ({"kind": "song"}, {"ids": []}, {"ids": [{"key": "", "value": ""}]}, {"want": "maybe"}, {"want": "season"}, {"quality": {"look": "8k", "size": "small"}}, {"kind": 7}, {"ids": "x"}):
            with self.subTest(change):
                self.assertEqual(self.api.ask("POST", "/api/titles", dict(good, **change)).status, 400)
        for path in ("titles?kind=song", "titles?status=lost", "titles?sort=size", "titles?after=x", "titles?after=1-x", "news?after=x"):
            with self.subTest(path):
                self.assertEqual(self.api.ask("GET", "/api/" + path).status, 400)
        for path in ("titles/99", "titles/0", "titles/x", "titles/99999999999999999999", "posters/99", "posters/arrtery.db", "posters/x", "find/song/tmdb:1", "find/film/tmdb"):
            with self.subTest(path):
                self.assertEqual(self.api.ask("GET", "/api/" + path).status, 404)
        self.assertEqual(self.titles(), [])

    def test_taking_out(self):
        self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder"], kind="film")
        self.put(self.films, "Copperwing (2025)/notes.txt", 5)
        self.put(self.films, "Slow Thunder (2013)/Slow Thunder (2013) 1080p.en.srt", 5)
        self.choose()
        self.settled()
        a, b = self.title("Copperwing"), self.title("Slow Thunder")
        self.api("DELETE", "/api/titles/{}?files=keep".format(a["id"]))
        self.api("DELETE", "/api/titles/{}?files=delete".format(b["id"]))
        self.api("GET", "/api/titles/{}".format(a["id"]), status=404)
        self.assertEqual(self.titles(), [])
        self.assertTrue(os.path.exists(os.path.join(self.films, "Copperwing (2025)", "Copperwing (2025) 1080p.mkv")))
        self.assertFalse(os.path.exists(os.path.join(self.films, "Slow Thunder (2013)")))
        # It does not come back by itself, and does when it is asked for.
        self.world("clock", advance="7h")
        self.never(self.titles, wait=1.5)
        film = next(x for x in self.find("copperwing")["found"] if x["title"] == "Copperwing")
        self.assertIsNone(film["id"])
        self.api("POST", "/api/titles", {"kind": "film", "ids": film["ids"], "want": "all"})
        self.eventually(lambda: self.title("Copperwing")["status"] == "here", what="its file to be found again")

    def test_a_poster_is_sent_once(self):
        self.world("shelve", folder=self.films, titles=["copperwing"], kind="film")
        self.choose()
        self.settled()
        address = self.eventually(lambda: self.title("Copperwing")["poster"])
        a = self.api.ask("GET", address)
        self.assertEqual((a.status, a.headers["Content-Type"], a.body[:2]), (200, "image/jpeg", b"\xff\xd8"))
        b = self.api.ask("GET", address, headers={"If-None-Match": a.headers["ETag"]})
        self.assertEqual((b.status, b.body), (304, b""))
        self.assertEqual(len(self.world.asked(path="/t/p/w500/copperwing")), 1)


class Lists(Library):
    def test_pages_search_and_order(self):
        self.world("shelve", folder=self.films, titles="all", kind="film")
        self.world("shelve", folder=self.tv, titles=["ice-factory", "casa-del-reloj"], kind="show")
        self.choose()
        self.settled()
        names = [t["title"] for t in self.titles()]
        self.assertEqual(len(names), 24)
        self.assertEqual(names[:4], ["1987 Kilometres", "The Cartographer's Apology", "Children of the Ice Factory", "Copperwing"])
        self.assertEqual([t["title"] for t in self.titles("?words=clock%20ho")], ["La Casa del Reloj"])
        self.assertEqual({t["title"] for t in self.titles("?words=THUND")}, {"Slow Thunder", "Slow Thunder 2: Slightly Faster"})
        self.assertEqual([t["title"] for t in self.titles("?words=orch")], ["The Unlikely Orchard"])
        self.assertEqual(self.titles("?sort=year&kind=film")[0]["year"], 2025)
        self.assertEqual(self.titles("?status=wanted"), [])


class Contract(Asking):
    """Every address of the library answers with the names and kinds of its example in contract/."""
    fits = test_connections.Contract.fits
    test_a_film_that_is_found_can_be_asked_for = test_a_number_alone_will_do = test_nonsense_is_a_400 = test_taking_out = test_a_poster_is_sent_once = None

    def test_every_answer_fits_its_example(self):
        self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder"], kind="film")
        self.world("shelve", folder=self.tv, titles=["kettle-and-co", "tidewater-office"], kind="show")
        self.put(self.films, "Harbour Nine/Harbour Nine.mkv")
        self.put(self.tv, "Kettle & Co. (2009)/what.mkv")
        self.choose()
        self.settled()
        self.find("moth")
        show, film = self.title("Kettle & Co."), self.title("Copperwing")
        real = {"/titles/12": "/titles/{}".format(show["id"]), "/titles/14": "/titles/{}".format(film["id"]), "/recognition/3": "/recognition/{}".format(self.recognition()["unclear"][0]["id"]),
                "900044": "900010", "9000041": "9000013", "9000050": "9000009", "1210": str(show["unsure"][0]["could_be"][0]["unit"]), "1215": str(show["seasons"][0]["units"][0]["id"]), "Lantern.Keepers.Special.1080p.WEB-EXAMPLE": show["unsure"][0]["name"]}
        seen = []
        for row in json.loads((ROOT / "contract" / "index.json").read_text()):
            method, path = row["ask"].split(" ")
            if not path.startswith(("/api/titles", "/api/find", "/api/recognition", "/api/news", "/api/overview")) or path == "/api/titles/31" or method == "DELETE":
                continue
            body = json.dumps(row.get("body"))
            for a, b in real.items():
                path, body = path.replace(a, b), body.replace(a, b)
            with self.subTest(row["ask"], when=row.get("when")):
                a = self.api.ask(method, path, json.loads(body))
                self.assertEqual(a.status, 200, a)
                self.fits(a.json, json.loads((ROOT / "contract" / row["answer"]).read_text()), row["ask"])
                seen.append(path)
        self.assertGreater(len(seen), 18)


if __name__ == "__main__":
    unittest.main()
