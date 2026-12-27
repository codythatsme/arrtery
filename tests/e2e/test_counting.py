"""Shows that two lists count in two ways. Whatever a post calls an episode, what comes is the one that was asked for."""
import os
import re
import unittest

from test_fetching import Fetching

THEIRS = ("HARBR", "KITE")      # these go by TMDB in the mock server, where it counts otherwise. The others go by TVmaze


class Counting(Fetching):
    def setUp(self):
        super().setUp()
        self.api("PUT", "/api/quality", {"tv": {"resolution": "1080p", "size": "standard"}, "films": {"resolution": "1080p", "size": "standard"}})

    def inside(self, path):
        """What the maker of a video called it. It stands in the file, whatever arrtery calls it."""
        with open(path, "rb") as f:
            head = f.read(4096)
        return re.search(rb"[A-Z][\w.]{4,80}S\d{2,4}E\d{2}[\w.-]*?-(?:HARBR|KITE|CRUMB|LANTRN|VAGUE|MURKY)|\[Tansu\] [\w ]+ - \d+", head).group().decode()

    def meant(self, key, name):
        """The episode, by its number at TVmaze, that somebody means who wrote this name."""
        units = self.named(key)["units"]
        ours = {tuple(map(int, re.search(r"s(\d+)e(\d+)", u["key"]).groups())): u for u in units}
        running = re.search(r" - (\d+)", name) if name.startswith("[") else None
        if running:
            return next(k for k, u in ours.items() if u["absolute"] == int(running.group(1)))
        at = tuple(map(int, re.search(r"S(\d+)E(\d+)", name).groups()))
        if any(name.endswith("-" + g) for g in THEIRS):
            return next(k for k, u in ours.items() if tuple(u["tmdb"]) == at)
        return at

    def right(self, key, id):
        """Every file of a show holds the episode it is filed as. Answers how many there are."""
        n = 0
        for which, u in self.units(id).items():
            if u["status"] == "here":
                n += 1
                name = self.inside(u["file"]["path"])
                self.assertEqual("{}x{:02d}".format(*self.meant(key, name)), which, name)
        return n

    def questions(self):
        return self.api("GET", "/api/questions")["questions"]

    def only(self, title, crew, count, minutes, by="tmdb", posted="2026-06-01", first=0):
        """Nothing else was ever posted of this title, and all of this on one day."""
        for p in self.mock("posts?title=" + title):
            self.mock("posts/" + p["id"], trouble="dead", sites=[])
        t = self.named(title)
        name = "".join(w.capitalize() + "." for w in re.sub(r"[^\w ]", "", t["title"]).split())
        for u in t["units"][first:count]:
            at = u["tmdb"] if by == "tmdb" else list(map(int, re.search(r"s(\d+)e(\d+)", u["key"]).groups()))
            for c in crew.split():
                self.mock("posts/new", name="{}S{:02d}E{:02d}.1080p.WEB.H264-{}".format(name, *at, c), title=title, group=c, units=[u["key"]], bytes=50000000 * minutes, posted=posted)


class TwoLists(Counting):
    def test_a_pilot_that_one_of_them_does_not_count(self):
        id = self.ask_for("orbital-janitors")
        self.eventually(lambda: self.one(id)["here"] == 11, wait=90, every=0.5)
        self.assertEqual(self.right("orbital-janitors", id), 11)
        # The people who write no titles were found out by when they post, or by others. Nobody had to be asked.
        self.assertEqual(self.questions(), [])
        # TMDB's number is known now, for whoever requests it by that.
        self.assertIn({"key": "tmdb", "value": str(self.named("orbital-janitors")["tmdb"])}, self.one(id)["ids"])

    def test_a_season_that_one_of_them_cuts_in_two(self):
        id = self.ask_for("winter-timetable", monitor="season", season=2)
        self.eventually(lambda: self.one(id)["here"] == 16, wait=90, every=0.5)
        self.assertEqual(self.right("winter-timetable", id), 16)
        self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": "season", "season": 3})
        self.eventually(lambda: self.one(id)["here"] == 24, wait=90, every=0.5)
        self.assertEqual(self.right("winter-timetable", id), 24)
        self.assertEqual(self.questions(), [])

    def test_seasons_by_the_year(self):
        # Only those who write the year have it.
        for g in ("CRUMB", "LANTRN"):
            self.mock("posts", title="marrow-contest", group=g, sites=[])
        id = self.ask_for("marrow-contest", monitor="season", season=2)
        self.eventually(lambda: self.one(id)["here"] == 6, wait=90, every=0.5)
        self.assertEqual((self.right("marrow-contest", id), self.questions()), (6, []))
        self.assertTrue(all(u["status"] == "here" for k, u in self.units(id).items() if k.startswith("2x")))

    def test_counted_from_the_very_first(self):
        id = self.ask_for("captain-umbrella", monitor="season", season=2)
        self.eventually(lambda: self.one(id)["here"] == 13, wait=90, every=0.5)
        self.assertEqual((self.right("captain-umbrella", id), self.questions()), (13, []))

    def test_people_nobody_knows_are_asked_about_once_a_season(self):
        self.only("orbital-janitors", "VAGUE MURKY", 8, 22, first=1)      # the pilot would give them away: a special to them
        id = self.ask_for("orbital-janitors", monitor="season", season=1)
        q = self.eventually(self.questions, wait=60)
        self.never(lambda: len(self.questions()) > 1 or self.downloads()["now"], wait=3)
        self.assertEqual((q[0]["kind"], len(q[0]["could_be"])), ("name", 2))
        self.assertEqual(q[0]["said"], "Episode number is ambiguous")
        # It is the one of TMDB: S01E02 is what TVmaze calls the third.
        at = int(re.search(r"E(\d+)", q[0]["name"]).group(1))
        self.api("POST", "/api/questions/" + q[0]["id"], {"units": [self.units(id)["1x{:02d}".format(at + 1)]["id"]]})
        self.eventually(lambda: self.one(id)["here"] == 7, wait=90, every=0.5)
        got = [k for k, u in self.units(id).items() if u["status"] == "here"]
        for k in got:
            name = self.inside(self.units(id)[k]["file"]["path"])
            self.assertEqual(int(k[2:]), int(re.search(r"S01E(\d+)", name).group(1)) + 1, name)
        self.assertEqual(self.questions(), [])

    def test_videos_that_were_there_already_are_one_question(self):
        """Eight files of a season, named by somebody who counts without the pilot, and without a title in them."""
        for e in range(2, 10):
            self.put(self.tv, "Orbital Janitors/Season 1/Orbital.Janitors.S01E{:02d}.mkv".format(e))
        # And a folder in which one of them gives the others away: there is no eleventh by the other list.
        for e in (3, 4, 16):
            self.put(self.tv, "The Winter Timetable/Season 2/The.Winter.Timetable.S02E{:02d}.mkv".format(e))
        self.api("POST", "/api/recognition", {"do": "go"})
        r = self.settled()
        self.assertEqual([(e["title"]["title"], e["season"], e["videos"]) for e in r["episodes"]], [("Orbital Janitors", 1, 8)])
        self.assertEqual(r["titles"], 1)
        self.assertEqual(self.here("The Winter Timetable"), ["2x03", "2x04", "2x16"])
        t = self.title("Orbital Janitors")
        self.assertEqual((len(t["unsure"]), t["here"]), (1, 0))
        self.assertEqual((len(t["unsure"][0]["videos"]), t["unsure"][0]["alike"]), (8, True))
        # It is the one after.
        name = t["unsure"][0]["videos"][0]["name"]
        at = int(re.search(r"E(\d+)", name).group(1))
        self.api("POST", "/api/titles/{}/match".format(t["id"]), {"name": name, "units": [self.units(t["id"])["1x{:02d}".format(at + 1)]["id"]]})
        # They keep the numbers they have, and each is the one that our list has one further on.
        self.assertEqual(self.here("Orbital Janitors"), ["1x{:02d}".format(e) for e in range(2, 10)])
        names = {u["key"].rsplit("/", 1)[1]: u["name"] for u in self.named("orbital-janitors")["units"]}
        for k, u in self.units(t["id"]).items():
            if u["status"] == "here":
                self.assertTrue(u["file"]["path"].endswith("S01E{}.mkv".format(k[2:])), u["file"]["path"])
                self.assertEqual(u["title"], names["s01e{:02d}".format(int(k[2:]) + 1)])
        self.assertEqual(self.title("Orbital Janitors")["unsure"], [])


    def test_what_comes_goes_on_from_the_numbers_that_are_here(self):
        """A year and a half of a contest, named by the years as TMDB has them. TVmaze calls those seasons 1 and 2."""
        title = self.named("marrow-contest")["title"]
        at = {u["name"]: "S{}E{:02d}".format(*u["tmdb"]) for u in self.named("marrow-contest")["units"]}
        there = {name: n for name, n in at.items() if n < "S2023E04"}
        for name, n in there.items():
            self.put(self.tv, "{0}/Season {1}/{0} - {2} - {3}.mkv".format(title, n[1:5], n, name))
        self.api("POST", "/api/recognition", {"do": "go"})
        r = self.settled()
        self.assertEqual((r["episodes"], len(there)), ([], 9))
        id = self.title(title)["id"]
        called = lambda: {u["title"]: "S{}E{}".format(*k.split("x")) for k, u in self.units(id).items()}
        # Also what is not here yet, and the season of which nothing is.
        self.assertEqual(called(), at)
        self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": "all"})
        self.eventually(lambda: self.one(id)["here"] == len(at), wait=120, every=0.5)
        files = {u["title"]: u["file"]["path"] for u in self.units(id).values()}
        for name, path in files.items():
            self.assertRegex(os.path.basename(path), re.escape(" - {} - ".format(at[name])), name)
            self.assertIn("/Season {}/".format(at[name][1:5]), path)
        self.assertEqual((called(), self.questions()), (at, []))


class OneList(Counting):
    """Nobody has a key for TMDB. Then arrtery knows that it does not know."""
    def films_known(self):
        self.server.env["ARRTERY_KEYLESS"] = "1"
        self.server.restart()

    def test_a_drawn_show_that_was_cut_up_is_not_taken_at_its_word(self):
        self.only("captain-umbrella", "VAGUE", 38, 24)
        id = self.ask_for("captain-umbrella", monitor="season", season=2)
        q = self.eventually(self.questions, wait=60)
        self.assertEqual(len(q), 1)
        self.assertIn("Episode number is ambiguous", q[0]["said"])
        self.never(lambda: self.downloads()["now"], wait=3)
        self.assertEqual([r for r in self.mock.asked("tmdb")], [])

    def test_an_ordinary_one_is(self):
        self.only("sable-junction", "VAGUE", 10, 55, by="tvmaze")
        id = self.ask_for("sable-junction", monitor="season", season=1)
        self.eventually(lambda: self.one(id)["here"] == 10, wait=90, every=0.5)
        self.assertEqual(self.questions(), [])

    def test_a_key_that_comes_later_sheds_light_on_what_was_there_already(self):
        for e in range(2, 10):
            self.put(self.tv, "Orbital Janitors/Season 1/Orbital.Janitors.S01E{:02d}.mkv".format(e))
        self.api("POST", "/api/recognition", {"do": "go"})
        r = self.settled()
        self.assertEqual((r["episodes"], self.here("Orbital Janitors")), ([], ["1x{:02d}".format(e) for e in range(2, 10)]))
        # The second list has no pilot, and nothing in the names says by which of them they go.
        super().films_known()
        r = self.eventually(lambda: self.recognition() if self.recognition()["episodes"] else None, wait=60, what="the question about them")
        self.assertEqual([(e["title"]["title"], e["season"], e["videos"]) for e in r["episodes"]], [("Orbital Janitors", 1, 8)])
        self.assertEqual(self.here("Orbital Janitors"), [])


if __name__ == "__main__":
    unittest.main()
