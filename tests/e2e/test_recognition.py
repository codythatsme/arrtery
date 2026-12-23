"""What is in the folders already: recognised by itself, or asked about, and kept in step with the disk."""
import os
import shutil
import sqlite3
import unittest
from urllib.parse import quote

from harness import E2E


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
        """All of them, page after page."""
        page = self.api("GET", "/api/titles" + query)
        out = page["titles"]
        while page["next"]:
            page = self.api("GET", "/api/titles{}{}after={}".format(query, "&" if query else "?", quote(page["next"])))
            out += page["titles"]
        return out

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
        self.assertEqual((o["films"]["count"], o["shows"]["count"], o["films"]["count"] + o["shows"]["episodes"]), (sum(m.startswith(self.films) for m in made), 15, len(made)))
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

    def test_it_stops_in_the_middle_when_asked(self):
        self.world("shelve", folder=self.films, titles="all", kind="film")
        self.world("shelve", folder=self.tv, titles="all", kind="show")
        self.choose()
        self.eventually(lambda: self.recognition()["known"] > 20)
        self.server.stop()
        self.assertIn("arrtery has stopped", self.server.tail())
        self.assertNotIn("does not answer", self.server.tail())
        self.server.restart()
        self.assertGreater(self.recognition()["known"], 20)

    def test_it_rests_when_told_to_and_when_nobody_answers(self):
        films = len(self.world("shelve", folder=self.films, titles="all", kind="film")["made"])
        self.api("POST", "/api/recognition", {"do": "stop"})
        self.choose()
        def resting():
            r = self.recognition()
            return r if r["of"] == films and not r["busy"] and r["snag"] else None
        r = self.eventually(resting, what="all of them to be counted")
        self.assertEqual((r["known"], r["snag"]["cause"]), (0, "paused"))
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
        self.assertEqual(self.settled()["known"], films)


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

if __name__ == "__main__":
    unittest.main()
