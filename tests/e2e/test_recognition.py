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
        self.assertEqual((o["films"]["count"], o["shows"]["count"], o["films"]["count"] + o["shows"]["episodes"]), (sum(m.startswith(self.films) for m in made), 18, len(made)))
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
        self.assertEqual((film["look"], [(t["kind"], t["language"], t["inside"], t["ours"]) for t in film["tracks"]]), ("1080p", [("subtitles", "nl", False, False)]))
        self.assertEqual(film["path"], os.path.join(self.films, "Copperwing.2025.1080p.WEB-GRP/Copperwing.2025.1080p.WEB-GRP.mkv"))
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
        self.assertEqual([v["name"] for u in k["unsure"] for v in u["videos"]], ["Kettle & Co/Season 1/an evening with friends.mkv"])
        could = {c["label"]: c["unit"] for c in k["unsure"][0]["videos"][0]["could_be"]}
        self.api("POST", "/api/titles/{}/match".format(k["id"]), {"name": k["unsure"][0]["videos"][0]["name"], "units": [could["Season 1, episode 5"]]})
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

    def test_one_show_the_list_stumbles_over_does_not_hold_up_the_rest(self):
        shows = self.world("shelve", folder=self.tv, titles=["kettle-and-co", "glass-parish-2021", "moth-department"], kind="show")["made"]
        self.assertTrue(shows)
        bad = self.world("titles/moth-department")["tvmaze"]
        self.world("trouble", service="tvmaze", how="error", only="/shows/{}/episodes".format(bad))
        self.choose()

        def aside():
            r = self.recognition()
            self.world("clock", advance="2m")       # nobody waits for the pauses in between
            return not r["first"] and r["unclear"] and r
        r = self.eventually(aside, wait=60, every=0.5, what="it to be set aside")
        self.assertEqual([u["name"] for u in r["unclear"]], ["The Moth Department (2025)"])
        self.assertIn("every day", r["unclear"][0]["said"])
        self.assertIsNone(r["snag"])
        self.assertIsNone(self.snag_of("tvmaze"))
        self.world("trouble", service="tvmaze", how="fine")
        self.world("clock", advance="25h")
        self.eventually(lambda: self.title("The Moth Department") and not self.recognition()["unclear"], what="it to be known after all")

    def snag_of(self, part):
        return next(c["snag"] for c in self.api("GET", "/api/connections")["connections"] if c["part"] == part)

    def test_one_show_that_ends_arrtery_each_time_is_left_alone_and_not_its_list(self):
        """Nobody knows of such an answer. Should there be one, all the other shows must be known all the same."""
        self.world("shelve", folder=self.tv, titles=["kettle-and-co", "glass-parish-2021", "moth-department"], kind="show")
        bad = "/shows/{}/episodes".format(self.world("titles/moth-department")["tvmaze"])
        self.world("trouble", service="tvmaze", how="slow", seconds=15, only=bad)
        self.choose()
        for _ in range(3):
            asked = len(self.world.asked("tvmaze", bad))
            if not self.server.alive():
                self.server.start()
            self.eventually(lambda: len(self.world.asked("tvmaze", bad)) > asked, what="it to be asked")
            self.server.kill()
        self.world("trouble", method="DELETE")
        asked = len(self.world.asked("tvmaze", bad))
        self.server.start()

        def aside():
            self.world("clock", advance="2m")
            r = self.recognition()
            return not r["first"] and r["unclear"] and r
        r = self.eventually(aside, wait=60, every=0.5, what="it to be set aside")
        self.assertEqual([u["name"] for u in r["unclear"]], ["The Moth Department (2025)"])
        self.assertTrue(self.title("Kettle & Co.") and self.title("The Glass Parish"))
        self.assertIsNone(self.snag_of("tvmaze"))
        self.assertEqual(len(self.world.asked("tvmaze", bad)), asked)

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


class Folders(Library):
    """Which folders they are, and what is only away."""
    def sweep(self, much="7h"):
        """Everything is gone through again, some hours later."""
        self.world("clock", advance=much)
        now = self.world("clock")["now"]

        def look():
            with sqlite3.connect("file:{}?mode=ro".format(os.path.join(self.server.home, "arrtery.db")), uri=True, timeout=5) as db:
                return all(s >= now - 5 for s, in db.execute("SELECT swept FROM root WHERE away = ''"))
        self.eventually(look, what="every root to be gone through")

    def asked_about(self):
        return sorted(u["name"] for u in self.recognition()["unclear"])

    def test_an_answer_is_not_asked_for_again_after_a_disk_was_away(self):
        for f in ("beach.mkv", "dunes.mkv", "uncle.mkv"):
            self.put(self.films, "disk2/{}/{}".format(f[:-4], f))
        self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder"], kind="film")
        self.choose()
        self.settled()
        self.assertEqual(self.asked_about(), ["beach", "dunes", "uncle"])
        for u in self.recognition()["unclear"]:
            if u["name"] != "uncle":
                self.api("POST", "/api/recognition/{}".format(u["id"]), {"never": True})
        id = self.recognition()["unclear"][0]["id"]
        # A disk that is mounted inside the root goes, and leaves its empty folder.
        os.rename(os.path.join(self.films, "disk2"), os.path.join(self.folder, "unplugged"))
        os.mkdir(os.path.join(self.films, "disk2"))
        self.sweep()
        self.assertEqual((self.asked_about(), self.recognition()["of"]), ([], 2))
        os.rmdir(os.path.join(self.films, "disk2"))
        os.rename(os.path.join(self.folder, "unplugged"), os.path.join(self.films, "disk2"))
        self.sweep()
        self.settled()
        self.assertEqual([(u["name"], u["id"]) for u in self.recognition()["unclear"]], [("uncle", id)])

    def test_behind_a_link_to_a_disk_that_is_away_nothing_is_gone(self):
        there = os.path.join(self.folder, "disk2")
        os.makedirs(there)
        self.world("shelve", folder=self.films, titles=["slow-thunder", "marrow-and-tin"], kind="film")
        self.world("shelve", folder=self.films, titles=["copperwing"], kind="film")
        # One film by a link to its folder, and one by a link to the file itself.
        shutil.move(os.path.join(self.films, "Copperwing (2025)"), there)
        os.symlink(os.path.join(there, "Copperwing (2025)"), os.path.join(self.films, "disk2"))
        film = os.path.join(self.films, "Marrow & Tin (2023)", "Marrow & Tin (2023) 1080p.mkv")
        shutil.move(film, there)
        os.symlink(os.path.join(there, os.path.basename(film)), film)
        self.choose()
        self.settled()
        self.assertEqual({t["title"]: t["status"] for t in self.titles()}, {"Copperwing": "here", "Marrow & Tin": "here", "Slow Thunder": "here"})
        os.rename(there, there + "-unplugged")
        for _ in range(5):
            self.sweep("1d")
        self.assertEqual({t["title"]: t["here"] for t in self.titles()}, {"Copperwing": 1, "Marrow & Tin": 1, "Slow Thunder": 1})
        self.assertFalse(any("removed from its folder" in n["said"] for n in self.api("GET", "/api/news")["news"]))
        # And the owner is told which link it is.
        snag = next(r for r in self.api("GET", "/api/health")["roots"] if r["id"] == "films")["snag"]
        self.assertIn("leads nowhere", snag["said"])
        self.assertTrue("disk2" in snag["said"] or "Marrow" in snag["said"], snag)
        os.rename(there + "-unplugged", there)
        self.sweep()
        self.eventually(lambda: next(r for r in self.api("GET", "/api/health")["roots"] if r["id"] == "films")["snag"] is None)

    def test_a_folder_it_may_only_look_in_is_away_when_it_is_empty(self):
        self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder"], kind="film")
        os.chmod(self.films, 0o555)
        self.addCleanup(lambda: os.path.isdir(self.films) and os.chmod(self.films, 0o755))
        if os.access(self.films, os.W_OK):
            return                          # nothing is shut to root
        self.choose()
        self.settled()
        os.chmod(self.films, 0o755)         # or it cannot be renamed
        os.rename(self.films, self.films + "-unplugged")
        os.mkdir(self.films, 0o555)
        self.world("clock", advance="1d")
        self.eventually(lambda: self.api("GET", "/api/folders")["films"]["there"] is False, what="the empty folder to be seen through")
        self.assertIn("empty", self.api("GET", "/api/folders")["films"]["said"])
        h = next(r for r in self.api("GET", "/api/health")["roots"] if r["id"] == "films")
        self.assertEqual((h["there"], h["snag"]["cause"]), (False, "storage"))
        self.assertEqual({t["status"] for t in self.titles()}, {"suspect"})
        os.rmdir(self.films)
        os.rename(self.films + "-unplugged", self.films)
        self.world("clock", advance="2m")
        self.eventually(lambda: {t["status"] for t in self.titles()} == {"here"}, what="the disk to be back")

    def test_another_folder_forgets_the_old_one(self):
        self.world("shelve", folder=self.tv, titles=["kettle-and-co", "sable-junction"], kind="show")
        self.world("shelve", folder=self.films, titles=["copperwing"], kind="film")
        self.choose()
        self.settled()
        self.api("POST", "/api/setup/step", {"at": "done"})
        other = os.path.join(self.world.home, "media", "other")
        os.makedirs(other)
        self.world("shelve", folder=other, titles=["quillfeather"], kind="show")
        self.api("PUT", "/api/folders", {"tv": other, "films": self.films})
        self.eventually(lambda: [t["title"] for t in self.titles("?kind=show")] == ["Quillfeather"], what="only what is in the new folder")
        self.settled()
        o = self.api("GET", "/api/overview")
        self.assertEqual((o["shows"]["count"], o["films"]["count"]), (1, 1))
        # What was in it is not called new, however late it was chosen.
        self.assertTrue(all(f["found"] for f in o["fresh"]), o["fresh"])
        # An empty one leaves nothing behind either.
        empty = os.path.join(self.world.home, "media", "empty")
        os.makedirs(empty)
        self.api("PUT", "/api/folders", {"tv": empty, "films": self.films})
        self.eventually(lambda: self.titles("?kind=show") == [], what="the shows to be forgotten")
        # And nor does a folder that is not looked after any more.
        self.api("PUT", "/api/folders", {"tv": empty, "films": None})
        self.assertEqual(self.titles(), [])
        # The library itself in a new place is the same library.
        self.api("PUT", "/api/folders", {"tv": empty, "films": self.films})
        self.eventually(lambda: self.title("Copperwing"))
        id = self.title("Copperwing")["id"]
        self.settled()
        moved = os.path.join(self.world.home, "media", "bigger")
        os.rename(self.films, moved)
        self.api("PUT", "/api/folders", {"tv": empty, "films": moved})
        self.sweep()
        self.assertEqual((self.title("Copperwing")["id"], self.title("Copperwing")["status"]), (id, "here"))
        os.rename(moved, self.films)

    def test_a_folder_that_somebody_only_looked_into_during_setup_leaves_nothing(self):
        self.world("shelve", folder=self.tv, titles=["kettle-and-co"], kind="show")
        self.world("shelve", folder=self.films, titles=["copperwing"], kind="film")
        self.api("PUT", "/api/folders", {"tv": os.path.dirname(self.films), "films": None})
        self.eventually(lambda: self.recognition()["known"] > 0)
        self.choose()
        self.settled()
        self.assertEqual({t["title"] for t in self.titles()}, {"Kettle & Co.", "Copperwing"})

    def test_folders_the_wrong_way_round_are_noticed_and_changed_in_one_go(self):
        shows = self.world("shelve", folder=self.tv, titles=["kettle-and-co", "sable-junction"], kind="show")["made"]
        films = self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder", "marrow-and-tin", "two-moons", "folding"][:4], kind="film")["made"]
        self.put(self.films, "Harbour Nine/Harbour Nine.mkv")
        self.api("PUT", "/api/folders", {"tv": self.films, "films": self.tv})
        r = self.eventually(lambda: self.recognition() if sorted(self.recognition()["odd"]) == ["films", "tv"] and not self.recognition()["busy"] else None, what="somebody to notice")
        # Nobody is asked about each of them meanwhile, neither here nor outside.
        self.assertEqual((r["unclear"], r["more"], r["known"], r["snag"]), ([], 0, 0, None))
        self.assertEqual([q for q in self.world.asked("tmdb", "/3/search") if q["query"]["query"] != "metropolis"], [])
        self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})
        r = self.settled()
        self.assertEqual((r["odd"], r["known"], [u["name"] for u in r["unclear"]]), ([], len(shows) + len(films), ["Harbour Nine"]))
        self.assertEqual(self.api("GET", "/api/folders")["films"]["path"], self.films)

    def test_the_owner_may_say_that_they_are_right(self):
        for n in range(1, 7):
            self.put(self.films, "The Long Concert/The Long Concert S01E0{}.mkv".format(n))
        self.choose()
        self.eventually(lambda: self.recognition()["odd"] == ["films"])
        self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films, "sure": ["films"]})
        r = self.settled()
        self.assertEqual((r["odd"], [u["name"] for u in r["unclear"]]), ([], ["The Long Concert"]))
        self.sweep()
        self.assertEqual(self.recognition()["odd"], [])


class Unnamed(Library):
    def films_known(self):
        """Not yet."""

    def test_what_is_there_and_has_no_name_yet_is_found_all_the_same(self):
        self.server.env["ARRTERY_KEYLESS"] = "1"
        self.server.restart()
        self.world("shelve", folder=self.films, titles=["slow-thunder", "slow-thunder-2"], kind="film")
        self.world("shelve", folder=self.tv, titles=["kettle-and-co"], kind="show")
        self.choose()
        # The shows go on although the films have to wait, and only when they are done it is said what for.
        self.eventually(lambda: self.recognition()["known"] == 24, wait=40, what="the shows to be known")
        r = self.eventually(lambda: self.recognition()["snag"] and self.recognition(), what="it to say what it waits for")
        self.assertEqual((r["snag"]["cause"], r["busy"], r["of"]), ("setup", False, 26))
        t = self.api("GET", "/api/titles?words=THUND")
        self.assertEqual((t["titles"], t["unknown"], len(t["unnamed"])), ([], 2, 2))
        self.assertIn("Slow Thunder (2013)", t["unnamed"])
        self.assertEqual(self.api("GET", "/api/titles?words=thunder&kind=show")["unnamed"], [])
        self.assertEqual((self.api("GET", "/api/titles?words=kettle")["total"], self.api("GET", "/api/titles")["unnamed"]), (1, []))
        # It is asked for in setup, so the form says that it is needed.
        parts = {p["id"]: p for p in self.api("GET", "/api/parts")["parts"]}
        self.assertTrue(parts["tmdb"]["settings"][0]["needed"])
        self.assertIn("Not yet", parts["opensubtitles"]["not_yet"])
        self.films_known_now()
        self.settled()
        t = self.api("GET", "/api/titles?words=thunder")
        self.assertEqual((t["total"], t["unknown"], t["unnamed"]), (2, 0, []))

    def films_known_now(self):
        super().films_known()

    def test_a_question_shows_what_the_videos_are_called(self):
        self.put(self.films, "untitled folder/final_v3_really.mp4")
        for f in "abcdef":
            self.put(self.films, "Holiday 2019/{}.mp4".format(f))
        self.choose()
        self.eventually(lambda: self.api("GET", "/api/recognition")["of"] == 7)
        with sqlite3.connect(os.path.join(self.server.home, "arrtery.db")) as db:
            db.execute("UPDATE newcomer SET asked = 1")
        asked = {u["name"]: u["files"] for u in self.recognition()["unclear"]}
        self.assertEqual(asked, {"untitled folder": ["final_v3_really.mp4"], "Holiday 2019": ["a.mp4", "b.mp4", "c.mp4", "d.mp4"]})


class Stopping(Library):
    def test_being_stopped_holds_nobody_back(self):
        """Every question fails while arrtery stops, and that says nothing about the title it was about."""
        made = self.world("shelve", folder=self.films, titles="all", kind="film")["made"]
        self.world("trouble", service="tmdb", how="slow", seconds=8)
        self.choose()
        self.eventually(lambda: [q for q in self.world.asked("tmdb", "/3/") if q["query"].get("query") != "metropolis"], what="a film to be looked up")
        self.server.stop()
        with sqlite3.connect(os.path.join(self.server.home, "arrtery.db")) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM newcomer WHERE tries > 0 OR next > 0").fetchone()[0], 0)
            self.assertEqual(db.execute("SELECT count(*) FROM connection WHERE said LIKE '%stopping%'").fetchone()[0], 0)
        self.world("trouble", method="DELETE")
        self.server.start()
        self.assertEqual(self.settled()["known"], len(made))

    def test_the_last_one_says_until_when_it_waits(self):
        self.world("shelve", folder=self.films, titles=["copperwing"], kind="film")
        self.choose()
        self.settled()
        with sqlite3.connect(os.path.join(self.server.home, "arrtery.db")) as db:
            until = int(self.world("clock")["now"]) + 600
            db.execute("INSERT INTO newcomer(root, folder, name, found, next, tries) VALUES ('films', 'Ember', '', 1, ?, 3)", (until,))
            db.execute("INSERT INTO newcomer_file(root, path, bytes, newcomer) SELECT 'films', 'Ember/ember.mkv', 5, id FROM newcomer WHERE folder = 'Ember'")
        r = self.recognition()
        self.assertEqual((r["busy"], r["snag"]["until"], r["left_s"]), (False, until, None))


class Keeping(Library):
    """What changes on the disk changes here, and a disk that is away changes nothing."""
    def setUp(self):
        super().setUp()
        self.world("shelve", folder=self.tv, titles=["kettle-and-co"], kind="show")
        self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder", "marrow-and-tin"], kind="film")
        self.choose()
        self.settled()

    def later(self, much="7h"):
        """Moves the clock, and answers what it says then."""
        self.world("clock", advance=much)
        return self.world("clock")["now"]

    def test_videos_of_somebodys_own_are_one_answer(self):
        """A folder with clips among the films. Each is a question, and one word settles all of them, also for what comes later."""
        clips = ["the boat.mp4", "uncle falls in.mp4", "beach day.mp4", "grandma sings.mov", "snow on the shed.mp4", "first steps.mp4", "garden party.avi", "the long drive home.mp4"]
        for i, c in enumerate(clips):
            self.put(self.films, "Home videos/" + c, 1000 + i)
        self.put(self.films, "Nobody Knows This One (1931).mkv")
        self.choose()
        r = self.eventually(lambda: (lambda r: r if len(r["unclear"]) + r["more"] == 9 else None)(self.recognition()), wait=60)
        clip = next(u for u in r["unclear"] if u["name"] in clips)
        self.assertEqual((clip["folder"], clip["path"]), ("Home videos", os.path.join(self.films, "Home videos", clip["name"])))
        self.assertEqual({u["folder"] for u in r["unclear"] if u["name"] not in clips}, {None} if any(u["name"] not in clips for u in r["unclear"]) else set())
        self.api("POST", "/api/recognition/{}".format(clip["id"]), {"never": True, "folder": True})
        self.assertEqual([u["name"] for u in self.recognition()["unclear"]], ["Nobody Knows This One (1931).mkv"])
        self.put(self.films, "Home videos/the wedding.mp4", 5)
        self.api("POST", "/api/recognition", {"do": "go"})
        self.settled()
        self.assertEqual(len(self.recognition()["unclear"]), 1)

    def test_moved_new_and_gone(self):
        k = self.title("Kettle & Co.")
        units = {u["id"]: u["status"] for s in k["seasons"] for u in s["units"]}
        shutil.move(os.path.join(self.tv, "Kettle & Co. (2009)"), os.path.join(self.tv, "Kettle and Co"))
        self.put(self.films, "Two Moons over Kessel (2022)/film.mkv")
        os.remove(os.path.join(self.films, "Copperwing (2025)", "Copperwing (2025) 1080p.mkv"))
        since = self.later()
        self.eventually(lambda: self.title("Two Moons over Kessel"), what="the new film to be found")
        # A look that is still going on when the clock is moved again would count for both.
        self.eventually_swept(since)
        after = self.title("Kettle & Co.")
        self.assertEqual((after["id"], {u["id"]: u["status"] for s in after["seasons"] for u in s["units"]}), (k["id"], units))
        self.assertEqual(self.eventually(lambda: self.title("Copperwing")["status"] == "suspect" and self.title("Copperwing"))["said"], "It could not be seen last time. It is not treated as deleted.")
        for _ in range(3):
            self.eventually_swept(self.later("1d"))
        self.assertEqual(self.eventually(lambda: self.title("Copperwing")["status"] == "unwanted" and self.title("Copperwing"))["here"], 0)
        self.assertTrue(any("removed from its folder" in n["said"] for n in self.api("GET", "/api/news")["news"]))

    def eventually_swept(self, since):
        """Every root has been gone through since the clock was moved."""
        def look():
            with sqlite3.connect("file:{}?mode=ro".format(os.path.join(self.server.home, "arrtery.db")), uri=True, timeout=5) as db:
                return all(s >= since - 5 for s, in db.execute("SELECT swept FROM root"))
        self.eventually(look, wait=40, what="every root to be gone through")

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
