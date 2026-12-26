"""Which title a folder is, when its name says less than it seems, or something else: every way in which
a name was read wrongly or asked about without need. Whoever changes a rule sees here what it does to all the others."""
import os
import sqlite3
import unicodedata
import unittest

from test_recognition import Library

NAMED = "{t}/Season {s:02d}/{t} - S{s:02d}E{e:02d} - {q} WEBDL-1080p.mkv"


def under(folder, own=None):
    """The usual names below a folder that is called something else."""
    return "{}/Season {{s:02d}}/{} - S{{s:02d}}E{{e:02d}} - {{q}} WEBDL-1080p.mkv".format(folder, own or folder.split(" (")[0])


# What is in the folder, whose it is, and the title and year that arrtery should find.
SHOWS = [
    ("K.T. Moss", "kt-moss", ("K.T. Moss", 2018)),
    ("Aunt Ida's Guild of L.A.M.P.S", "guild-of-lamps", ("Aunt Ida's Guild of L.A.M.P.S.", 2013)),
    ("Regatta 9 - Race to the Pier", "regatta-nine", ("Regatta 9: Race to the Pier", 2019)),
    ("Umbrella Slayer - Kasa no Yaiba", "umbrella-slayer", ("Umbrella Slayer", 2019)),
    ("Lamp Street (US)", "lamp-street-us", ("Lamp Street", 2019)),
    ("KWB Ruthless Gardeners", "ruthless-gardeners", ("Ruthless Gardeners", 2020)),
    ("The Glass Parish", "glass-parish-2021", ("The Glass Parish", 2021)),
    ("Isle of Hearts", "isle-of-hearts-2015", ("Isle of Hearts", 2015)),
    ("Boatyard (2016)", "boatyard-2012", ("Boatyard", 2012)),
    ("Moor", "moor", ("Moor", 2017)),
    ("Slow Lamps 2099", "slow-lamps-2099", ("Slow Lamps 2099", 2025)),
]
FILMS = [
    ("The Glass Orchard (2016)", "glass-orchard", ("The Glass Orchard", 2016)),
    ("(700) Days of Drizzle (2009)", "days-of-drizzle", ("(700) Days of Drizzle", 2009)),
    (unicodedata.normalize("NFD", "Déjà Lune (2022)"), "deja-lune", ("Déjà Lune", 2022)),
    ("Fernside Story (2013)", "fernside-story", ("Fernside Story", 2014)),
    ("Moss (1977)", "moss-1977", ("Moss", 1977)),
    ("(3) Slow Thunder (2013)", "slow-thunder", ("Slow Thunder", 2013)),
]


class Names(Library):
    maxDiff = None

    def lay(self, folder, title, name, **more):
        return self.world("files", folder=folder, title=title, **{"as": name}, **more)["made"]

    def known(self):
        """{folder at the top: (title, year)} of every video that arrtery sees and put to a title, and how many videos that are."""
        out = {}
        with sqlite3.connect("file:{}?mode=ro".format(os.path.join(self.server.home, "arrtery.db")), uri=True, timeout=5) as db:
            for path, name, year in db.execute("SELECT f.path, x.name, x.year FROM file f JOIN title t ON t.id = f.title JOIN facts x ON x.title = t.id AND x.catalogue = t.lead WHERE f.absent_since IS NULL"):
                out.setdefault(path.split("/")[0], {}).setdefault((name, year), []).append(path)
        return {folder: {t: len(p) for t, p in found.items()} for folder, found in out.items()}

    def asked(self):
        r = self.recognition()
        return {u["name"]: u["said"] for u in r["unclear"]}


class ByWhatThereIs(Names):
    def test_every_folder_is_what_it_is_and_nobody_is_asked(self):
        want = {}
        for folder, key, title in SHOWS:
            want[folder] = {title: len(self.lay(self.tv, key, under(folder)))}
        for folder, key, title in FILMS:
            want[folder] = {title: len(self.lay(self.films, key, folder + "/" + folder + " 1080p.mkv"))}
        self.choose()
        r = self.settled(120)
        self.assertEqual(self.asked(), {})
        self.assertEqual(self.known(), want)
        self.assertEqual((r["known"], r["of"], r["episodes"]), (sum(n for t in want.values() for n in t.values()),) * 2 + ([],))
        # A few questions for each, and never more in ten seconds than it allows.
        searches = self.world.asked("tvmaze", "/search/shows")
        self.assertLessEqual(len(searches), 3 * len(SHOWS))
        self.no_strangers()

    def test_the_only_one_of_a_name_may_be_the_wrong_one(self):
        """Two shows by the same makers lie in one folder, a season each, under a name that a third one has."""
        first = self.lay(self.tv, "attic-fernside", under("The Attic"))
        second = self.lay(self.tv, "attic-marsh", "The Attic/Season 02/The Attic - S02E{e:02d} - {q} WEBDL-1080p.mkv")
        self.choose()
        self.settled()
        self.assertEqual((self.asked(), self.recognition()["episodes"]), ({}, []))
        self.assertEqual(self.known(), {"The Attic": {("The Attic of Fernside House", 2018): len(first), ("The Attic of Marsh Manor", 2020): len(second)}})
        self.assertEqual(self.here("The Attic of Marsh Manor"), ["1x{:02d}".format(e) for e in range(1, 10)])
        # One more of the second comes, and nobody wonders whose it is.
        os.remove(second[-1])
        self.world("clock", advance="1m")
        self.api("POST", "/api/recognition", {"do": "go"})
        self.put(self.tv, os.path.relpath(second[-1], self.tv), 70000)
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: self.known().get("The Attic", {}).get(("The Attic of Marsh Manor", 2020)) == len(second), what="the last one to be known")

    def test_a_show_that_has_another_name_at_home(self):
        """TVmaze knows it as Nordmere and by nothing else. TMDB calls it The Northern Lake, and knows both numbers."""
        made = self.lay(self.tv, "nordmere", under("The Northern Lake (1996)"))
        self.choose()
        self.settled()
        self.assertEqual((self.asked(), self.known()), ({}, {"The Northern Lake (1996)": {("Nordmere", 1996): len(made)}}))
        self.no_strangers()

    def test_a_counting_word_in_front_of_the_names(self):
        """The folder has the beginning of a long name, and each of its videos is "Chapter 1 - " and so on. The list has the names without."""
        made = self.lay(self.tv, "the-tin", "The Tin/The Tin - S{s:02d}E{e:02d} - Chapter {e} - {q} Bluray-1080p.mkv")
        self.choose()
        self.settled()
        self.assertEqual((self.asked(), self.known()), ({}, {"The Tin": {("The Tin: Where Ida Moor Kept Her Buttons", 2012): len(made)}}))
        self.assertEqual(self.here("The Tin: Where Ida Moor Kept Her Buttons"), ["1x{:02d}".format(e) for e in range(1, 6)])

    def test_an_episode_that_is_called_a_trailer(self):
        """Two are called as what lies beside a video is, and one evening of the show is twenty times as large as they are. Real samples and trailers are left alone."""
        made = self.lay(self.tv, "the-tin", "The Tin - Where Ida Moor Kept Her Buttons/Season {s}/The Tin - S{s:02d}E{e:02d} - {q} Bluray-1080p.mkv")
        self.put(self.tv, "The Tin - Where Ida Moor Kept Her Buttons/Specials/The Tin - S00E01 - All of It in One Go Bluray-2160p.mkv", 1_400_000)
        for name in ("Season 1/the.tin.s01e01.1080p.bluray.x264-lantrn.sample.mkv", "Season 1/The Tin - S01E04 - Trailer.mkv", "Season 1/The Tin - S01E01 - The Lid-trailer.mkv", "Sample/the.tin.s01e03.mkv"):
            self.put(self.tv, "The Tin - Where Ida Moor Kept Her Buttons/" + name, 2_000)
        self.choose()
        r = self.settled()
        self.assertEqual((self.asked(), r["episodes"]), ({}, []))
        self.assertEqual(self.here("The Tin: Where Ida Moor Kept Her Buttons")[-5:], ["1x{:02d}".format(e) for e in range(1, 6)])
        self.assertEqual((r["known"], r["of"]), (len(made) + 1,) * 2)

    def test_what_nobody_can_know_is_asked(self):
        self.lay(self.films, "quiet-ferry-one", "The Quiet Ferry (2011)/film.mkv")
        self.lay(self.tv, "lamp-street-us", "Lamp Street/Season {s}/{e:02d}.mkv", seasons=[1])
        self.lay(self.tv, "riksby", under("The Ward (1994)"))
        self.choose()
        r = self.settled()
        self.assertEqual(self.known(), {})
        self.assertEqual(self.asked(), {"The Quiet Ferry (2011)": "There are 2 films called “The Quiet Ferry” from 2011.", "Lamp Street": "There are 2 shows called “Lamp Street”.",
                                        "The Ward (1994)": "The show called “The Ward” has episodes with other names than the ones here."})
        self.assertEqual({(g["title"], g["year"]) for u in r["unclear"] if u["name"] == "Lamp Street" for g in u["guesses"]}, {("Lamp Street", 2019), ("Lamp Street", 2012)})


class BesideEachOther(Names):
    def test_a_foreign_edition_is_a_show_of_its_own(self):
        """With and without a hyphen, by numbers alone, and with a list that does not say where either is from."""
        bare = "{}/Season {{s:02d}}/{} - S{{s:02d}}E{{e:02d}}.mkv"
        want = {}
        for folder, key, title in (("Larder", "larder", ("Larder", 2024)), ("Cellar", "cellar", ("Cellar", 2023))):
            want[folder] = {title: len(self.lay(self.tv, key, bare.format(folder, folder)))}
        self.choose()
        self.settled()
        self.assertEqual((self.asked(), self.known()), ({}, want))
        # Now there is something of that name that arrtery has.
        for folder, key, title in (("Larder USA", "larder-usa", ("Larder: USA", 2025)), ("Cellar - USA", "cellar-usa", ("Cellar - USA", 2025))):
            want[folder] = {title: len(self.lay(self.tv, key, bare.format(folder, folder)))}
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: len(self.known()) == 4 or self.asked(), what="the other two to be looked at")
        self.settled()
        self.assertEqual((self.asked(), self.recognition()["episodes"], self.known()), ({}, [], want))
        # Whoever removes the one keeps the other.
        self.api("DELETE", "/api/titles/{}?files=delete".format(self.title("Larder")["id"]))
        self.assertEqual((os.path.exists(os.path.join(self.tv, "Larder")), len(os.listdir(os.path.join(self.tv, "Larder USA", "Season 01")))), (False, 9))

    def test_two_editions_in_one_folder(self):
        """Together from the start, and one after the other. Whoever deletes the one keeps the other."""
        for season in ("", "Season 01/"):
            home = self.lay(self.tv, "larder", "Larder/" + season + "Larder.S{s:02d}E{e:02d}.mkv")
            if season:
                self.api("POST", "/api/recognition", {"do": "go"})
                self.eventually(lambda: self.title("Larder") and self.title("Larder")["here"] == len(home), what="the first to be known")
            other = self.lay(self.tv, "larder-usa", "Larder/" + season + "Larder.USA.S{s:02d}E{e:02d}.mkv")
            if season:
                self.api("POST", "/api/recognition", {"do": "go"})
            else:
                self.choose()
            self.eventually(lambda: sum(n for t in self.known().values() for n in t.values()) == len(home + other), wait=30, what="both to be known")
            self.assertEqual((self.asked(), self.known()), ({}, {"Larder": {("Larder", 2024): len(home), ("Larder: USA", 2025): len(other)}}))
            self.api("DELETE", "/api/titles/{}?files=delete".format(self.title("Larder")["id"]))
            self.assertEqual([os.path.exists(p) for p in home + other], [False] * len(home) + [True] * len(other))
            self.api("DELETE", "/api/titles/{}?files=delete".format(self.title("Larder: USA")["id"]))

    def test_the_edition_alone_is_no_question_either(self):
        self.lay(self.tv, "cellar-usa", "Cellar USA/Season {s}/{e:02d} - Day {e}.mkv")
        self.choose()
        self.settled()
        self.assertEqual((self.asked(), self.known()), ({}, {"Cellar USA": {("Cellar - USA", 2025): 9}}))

    def test_a_name_that_happens_to_be_the_same_proves_nothing(self):
        for name in ("Harrow Lane/Season 01/Harrow Lane - S01E01 - The Arrival.mkv", "Harrow Lane/Season 01/Harrow Lane - S01E02 - The Storm.mkv", "Harrow/Harrow - S01E03 - The Fog.mkv", "Love Pier/Season 01/Love Pier - S01E13 - The Reunion.mkv"):
            self.put(self.tv, name, 70000)
        for e in range(1, 13):
            self.put(self.tv, "Love Pier/Season 01/Love Pier - S01E{:02d} - Episode {}.mkv".format(e, e), 70000)
        self.lay(self.tv, "bake-marquee", under("The Bake Marquee"), seasons=[1])
        for e, name in enumerate(("Dessert Week", "Caramel Week", "Final Showdown"), 1):
            self.put(self.tv, "The Bake Marquee/Season 02/The Bake Marquee - S02E{:02d} - {}.mkv".format(e, name), 70000)
        self.choose()
        r = self.settled()
        self.assertEqual(self.asked(), {"Harrow": "No show is called exactly “Harrow”.", "Love Pier": "There are 2 shows called “Love Pier”."})
        self.assertEqual((self.known(), r["episodes"]), ({"Harrow Lane": {("Harrow Lane", 2025): 2}, "The Bake Marquee": {("The Bake Marquee", 2023): 7}}, []))
        self.assertEqual(self.here("The Bake Marquee"), ["1x01", "1x02", "1x03", "1x04", "2x01", "2x02", "2x03"])

    def test_ten_minutes_do_not_fill_eight_gigabytes(self):
        """However many people know them, and whatever year is near."""
        for name in ("The Pebble Road (2015)", "Gannet Bay (2016)"):
            os.truncate(self.put(self.films, "{0}/{0}.mkv".format(name), 0), 8_000_000_000)
        self.choose()
        self.settled()
        self.assertEqual((self.asked(), self.known()), ({"Gannet Bay (2016)": "The film called “Gannet Bay” is far too short for so large a video."}, {"The Pebble Road (2015)": {("The Pebble Road", 2015): 1}}))
        self.assertEqual(self.title("The Pebble Road")["minutes"], 101)

    def test_two_shows_of_one_length_that_the_list_cuts_in_two_ways(self):
        self.lay(self.tv, "captain-gull-2019", "Captain Gull/Captain Gull - S01E{e:02d}.mkv")
        self.choose()
        self.settled()
        self.assertEqual((self.asked(), self.known()), ({"Captain Gull": "There are 2 shows called “Captain Gull”."}, {}))


class SomethingElse(Names):
    """What arrtery took for the wrong title, and only its owner can say so."""
    def not_it(self, title, folder, status=200):
        return self.api("POST", "/api/titles/{}/not-it".format(title["id"]), {"path": folder}, status=status)

    def ids(self, key, name):
        return [{"key": name, "value": str(self.world("titles/" + key)[name])}]

    def test_a_film_that_is_another_one_of_its_name(self):
        path = self.put(self.films, "The Lodge Keeper (2014)/The Lodge Keeper (2014).mkv", 70000)
        self.choose()
        self.settled()
        wrong = self.title("The Lodge Keeper")
        self.assertEqual((wrong["minutes"], [(f["path"], f["videos"]) for f in wrong["folders"]]), (100, [(os.path.dirname(path), 1)]))
        self.not_it(wrong, self.films, status=409)
        q = self.not_it(wrong, os.path.dirname(path))["id"]
        # A question at once, and the other one is offered as soon as the list has said something. It is never decided without them.
        first = next(u for u in self.recognition()["unclear"] if u["id"] == q)
        self.assertEqual((first["path"], first["said"]), (os.path.dirname(path), "You said that “The Lodge Keeper (2014)” is not The Lodge Keeper (2014)."))
        lesser = self.ids("lodge-keeper-lesser", "tmdb")
        self.eventually(lambda: [g["ids"][0] for u in self.recognition()["unclear"] for g in u["guesses"]] == lesser, what="the other film to be offered")
        self.assertIsNone(self.title("The Lodge Keeper"))
        # Another look, a new video beside it and a restart change nothing about that.
        self.put(self.films, "The Lodge Keeper (2014)/The Lodge Keeper (2014) - 720p.mkv", 70000)
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: [u["videos"] for u in self.recognition()["unclear"]] == [2])
        self.server.restart(gently=True)
        self.never(lambda: self.title("The Lodge Keeper"), wait=2)
        self.api("POST", "/api/recognition/{}".format(q), {"kind": "film", "ids": lesser})
        self.eventually(lambda: (self.title("The Lodge Keeper") or {}).get("minutes") == 92, what="the film to be what they said")
        self.assertEqual((self.asked(), self.known()), ({}, {"The Lodge Keeper (2014)": {("The Lodge Keeper", 2014): 2}}))
        # And the one that everybody knows can be asked for.
        self.api("POST", "/api/titles", {"kind": "film", "ids": self.ids("lodge-keeper", "tmdb"), "want": "none"})
        self.eventually(lambda: sorted(t["here"] for t in self.titles() if t["title"] == "The Lodge Keeper") == [0, 1])
        self.no_strangers()

    def test_a_show_is_one_question_and_what_the_owner_said_before_does_not_hold_it(self):
        self.lay(self.tv, "captain-gull-1998", "Captain Gull/Season {s}/{e:02d}.mkv")
        self.choose()
        self.settled()
        q, = self.recognition()["unclear"]
        self.api("POST", "/api/recognition/{}".format(q["id"]), {"kind": "show", "ids": self.ids("captain-gull-2019", "tvmaze")})
        t = self.eventually(lambda: (t := self.title("Captain Gull")) and t["year"] == 2019 and t)
        self.eventually(lambda: self.title("Captain Gull")["folders"])
        n = self.not_it(t, os.path.join(self.tv, "Captain Gull"))["id"]
        self.assertEqual([(u["id"], u["videos"]) for u in self.recognition()["unclear"]], [(n, 26)])
        self.eventually(lambda: [g["year"] for u in self.recognition()["unclear"] for g in u["guesses"]] == [1998], what="the older one to be offered")
        self.api("POST", "/api/recognition/{}".format(n), {"kind": "show", "ids": self.ids("captain-gull-1998", "tvmaze")})
        self.eventually(lambda: self.known() == {"Captain Gull": {("Captain Gull", 1998): 26}}, what="the show to be what they said")
        self.assertEqual((self.asked(), self.recognition()["episodes"], len(self.titles())), ({}, [], 1))

    def test_a_number_that_somebody_writes_into_the_name_later(self):
        self.put(self.films, "The Lodge Keeper (2014)/film.mkv", 70000)
        self.choose()
        self.settled()
        self.assertEqual(self.title("The Lodge Keeper")["minutes"], 100)
        os.rename(os.path.join(self.films, "The Lodge Keeper (2014)"), os.path.join(self.films, "The Lodge Keeper (2014) {{tmdb-{}}}".format(self.world("titles/lodge-keeper-lesser")["tmdb"])))
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: (self.title("The Lodge Keeper") or {}).get("minutes") == 92, what="the number to count")
        self.assertTrue(any("has the number of something else than The Lodge Keeper (2014) in its name now" in n["said"] for n in self.api("GET", "/api/news")["news"]))

    def test_a_number_counts_more_than_a_film_of_that_name_that_is_here(self):
        """However well known the other one is. Whoever deletes that keeps this one."""
        plain = self.put(self.films, "The Lodge Keeper (2014)/film.mkv", 70000)
        self.choose()
        self.settled()
        number = "The Lodge Keeper (2014) {{tmdb-{}}}".format(self.world("titles/lodge-keeper-lesser")["tmdb"])
        path = self.put(self.films, number + "/film.mkv", 70001)
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: len(self.known()) == 2, what="the other to be known")
        both = {t["id"]: self.api("GET", "/api/titles/{}".format(t["id"])) for t in self.titles()}
        self.assertEqual({t["minutes"]: [f["path"] for f in t["folders"]] for t in both.values()}, {100: [os.path.dirname(plain)], 92: [os.path.dirname(path)]})
        self.api("DELETE", "/api/titles/{}?files=delete".format(next(i for i, t in both.items() if t["minutes"] == 100)))
        self.assertEqual((os.path.exists(plain), os.path.exists(path)), (False, True))

    def test_a_folder_that_gets_a_better_name_before_the_answer(self):
        path = self.put(self.films, "The Lodge Keeper (2014)/film.mkv", 70000)
        self.choose()
        self.settled()
        self.not_it(self.title("The Lodge Keeper"), os.path.dirname(path))
        os.rename(os.path.dirname(path), os.path.join(self.films, "The Lodge Keeper (2014) [festival film]"))
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: list(self.asked()) == ["The Lodge Keeper (2014) [festival film]"], what="the question to go with it")
        self.never(lambda: self.title("The Lodge Keeper"), wait=2)
        # With the number in it nobody has to be asked any more.
        os.rename(os.path.join(self.films, "The Lodge Keeper (2014) [festival film]"), os.path.join(self.films, "The Lodge Keeper (2014) {{tmdb-{}}}".format(self.world("titles/lodge-keeper-lesser")["tmdb"])))
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: (self.title("The Lodge Keeper") or {}).get("minutes") == 92, what="the number to count")
        self.assertEqual(self.asked(), {})

    def test_what_is_said_of_one_of_two_shows_in_a_folder(self):
        """The second season there is another show, and that is what they say something about. The first one stays what it is, also what comes later."""
        first = self.lay(self.tv, "night-ferry", "The Night Ferry/The Night Ferry - S01E{e:02d} - {q}.mkv", seasons=[1])
        second = self.lay(self.tv, "night-ferry-marsh", "The Night Ferry/The Night Ferry - S02E{e:02d} - {q}.mkv")
        late = first.pop()
        os.rename(late, os.path.join(self.world.home, "late.mkv"))
        self.choose()
        self.settled()
        self.assertEqual(self.known(), {"The Night Ferry": {("The Night Ferry", 2016): len(first), ("The Night Ferry: Marsh Line", 2020): len(second)}})
        marsh = self.title("The Night Ferry: Marsh Line")
        self.assertEqual([f["videos"] for f in marsh["folders"]], [len(second)])
        q = self.not_it(marsh, marsh["folders"][0]["path"])["id"]
        self.assertEqual([(u["id"], u["videos"]) for u in self.recognition()["unclear"]], [(q, len(second))])
        self.api("POST", "/api/recognition/{}".format(q), {"kind": "show", "ids": self.ids("harrow-lane", "tvmaze")})
        self.eventually(lambda: self.title("Harrow Lane") and self.title("Harrow Lane")["here"] == len(second), what="it to be what they said")
        os.rename(os.path.join(self.world.home, "late.mkv"), late)
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: self.known()["The Night Ferry"] == {("The Night Ferry", 2016): len(first) + 1, ("Harrow Lane", 2025): len(second)}, what="the last one to be of the first show")
        self.api("DELETE", "/api/titles/{}?files=delete".format(self.title("Harrow Lane")["id"]))
        self.assertEqual([os.path.exists(p) for p in first + [late] + second], [True] * (len(first) + 1) + [False] * len(second))

    def test_what_lies_loose_goes_together(self):
        """All episodes of a show at the top of the folder are one thing to press, and a film in a drawer is called by its own name."""
        shows = self.lay(self.tv, "moor", "Moor - S{s:02d}E{e:02d} - {q}.mkv")
        film = self.put(self.films, "Kids/The Lodge Keeper (2014).mkv", 70000)
        self.put(self.films, "Kids/Copperwing (2025).mkv", 70000)
        self.choose()
        self.settled()
        moor, keeper = self.title("Moor"), self.title("The Lodge Keeper")
        self.assertEqual([(f["path"], f["videos"]) for t in (moor, keeper) for f in t["folders"]], [(sorted(shows)[0], len(shows)), (film, 1)])
        q = self.not_it(moor, moor["folders"][0]["path"])["id"]
        k = self.not_it(keeper, film)["id"]
        self.assertEqual({u["id"]: u["videos"] for u in self.recognition()["unclear"]}, {q: len(shows), k: 1})
        self.assertEqual(self.asked()["The Lodge Keeper (2014).mkv"], "You said that “The Lodge Keeper (2014).mkv” is not The Lodge Keeper (2014).")
        self.assertEqual(self.title("Copperwing")["here"], 1)

    def test_what_was_taken_out_and_is_wanted_again_is_one_question(self):
        self.lay(self.tv, "captain-gull-1998", "Captain Gull/Season {s}/{e:02d}.mkv")
        self.choose()
        self.settled()
        q, = self.recognition()["unclear"]
        self.api("POST", "/api/recognition/{}".format(q["id"]), {"kind": "show", "ids": self.ids("captain-gull-2019", "tvmaze")})
        self.eventually(lambda: self.title("Captain Gull") and self.title("Captain Gull")["folders"])
        self.api("DELETE", "/api/titles/{}?files=keep".format(self.title("Captain Gull")["id"]))
        self.eventually(lambda: not self.api("GET", "/api/find?words=captain%20gull&kind=show")["looking"])
        self.api("POST", "/api/titles", {"kind": "show", "ids": self.ids("captain-gull-1998", "tvmaze"), "want": "all"})
        self.eventually(lambda: self.asked(), what="the question")
        self.settled()
        self.assertEqual([(u["name"], u["videos"]) for u in self.recognition()["unclear"]], [("Captain Gull", 26)])


class ByOthers(Names):
    def connect(self):
        k = self.world.key("plex")
        return self.api("POST", "/api/connections", {"part": "plex", "settings": {"address": k["address"], "token": k["token"]}})

    def test_half_an_answer_is_not_lost_when_the_other_half_fails_once(self):
        """The films came, and then it stumbled over the shows. Next time it says the same of the films, and that is no news to anybody."""
        ferry = self.put(self.films, "The Quiet Ferry (2011)/film.mkv", 70000)
        street = self.lay(self.tv, "lamp-street-il", "Lamp Street/Season {s}/{e:02d}.mkv")
        self.world("library", films=self.films, tv=self.tv, takes={os.path.dirname(ferry): "quiet-ferry-two", os.path.join(self.tv, "Lamp Street"): "lamp-street-il"})
        self.choose()
        self.settled()
        self.assertEqual(len(self.asked()), 2)
        self.world("trouble", service="plex", how="error", times=1, only="/library/sections/2/all")
        self.connect()
        self.eventually(lambda: self.world.asked("plex", "/library/sections/2/all"), what="it to be asked for the shows")
        self.eventually(lambda: self.known() == {"The Quiet Ferry (2011)": {("The Quiet Ferry", 2011): 1}, "Lamp Street": {("Lamp Street", 2012): len(street)}}, wait=30, what="both to be known")
        self.assertEqual(self.asked(), {})

    def test_what_was_only_likely_is_asked_when_somebody_knows_better_later(self):
        """By numbers, by how many people know it, and by a year that is one off."""
        self.lay(self.tv, "isle-of-hearts-2015", "Isle of Hearts/Season {s}/{e:02d}.mkv")
        orchard = self.put(self.films, "The Glass Orchard (2016)/film.mkv", 70000)
        bay = self.put(self.films, "Gannet Bay (2016)/film.mkv", 70000)
        moor = self.lay(self.tv, "moor", under("Moor"))
        self.choose()
        self.settled()
        before = self.known()
        self.assertEqual(({k: list(v) for k, v in before.items()}, self.title("The Glass Orchard")["minutes"]), ({"Isle of Hearts": [("Isle of Hearts", 2015)], "The Glass Orchard (2016)": [("The Glass Orchard", 2016)], "Gannet Bay (2016)": [("Gannet Bay", 2017)], "Moor": [("Moor", 2017)]}, 116))
        self.world("library", films=self.films, tv=self.tv, takes={os.path.join(self.tv, "Isle of Hearts"): "isle-of-hearts-2019", os.path.dirname(orchard): "glass-orchard-short", os.path.dirname(bay): "winter-crossing", os.path.join(self.tv, "Moor"): "moor"})
        self.connect()
        self.eventually(lambda: len(self.asked()) == 2, wait=30, what="the questions")
        self.settled()
        self.assertEqual(set(self.asked()), {"Isle of Hearts", "Gannet Bay (2016)"})
        self.assertTrue(all("media server" in said for said in self.asked().values()), self.asked())
        first = {u["name"]: (u["guesses"][0]["title"], u["guesses"][0]["year"]) for u in self.recognition()["unclear"]}
        self.assertEqual(first, {"Isle of Hearts": ("Isle of Hearts", 2019), "Gannet Bay (2016)": ("The Winter Crossing", 2016)})
        # Of two films with one name and one year it knows which file this is. And where both say the same nothing happens.
        self.assertEqual((self.title("The Glass Orchard")["minutes"], self.known()["Moor"]), (9, {("Moor", 2017): len(moor)}))
        # Three came to something, and each is said with what it came to.
        said = sorted(n["said"] for n in self.api("GET", "/api/news")["news"] if "because that was the likeliest, and Plex says that it is something else" in n["said"])
        self.assertEqual([s.split("something else. ")[1] for s in said], ["Only you can say what it is.", "Only you can say what it is.", "arrtery takes it for The Glass Orchard (2016) now."])

    def test_one_that_is_wrong_about_a_film_changes_nothing_and_nothing_is_said(self):
        """It takes a film of two hours for the nine minutes of the same name. arrtery weighs that, and stays with what it had."""
        path = self.put(self.films, "The Glass Orchard (2016)/The Glass Orchard (2016).mkv", 0)
        os.truncate(path, 8_000_000_000)
        self.choose()
        self.settled()
        before = self.title("The Glass Orchard")
        self.assertEqual(before["minutes"], 116)
        self.world("library", films=self.films, tv=self.tv, takes={os.path.dirname(path): "glass-orchard-short"})
        self.connect()
        def weighed():
            with sqlite3.connect("file:{}?mode=ro".format(os.path.join(self.server.home, "arrtery.db")), uri=True, timeout=5) as db:
                return db.execute("SELECT (SELECT max(held) FROM server_state), (SELECT count(*) FROM doubt)").fetchone()
        self.eventually(lambda: (lambda w: w[0] and w[1] == 0)(weighed()), wait=30, what="it to be weighed")
        with open(self.server.log) as f:
            self.assertIn("Plex knows something about 1 question", f.read())
        self.never(lambda: self.asked() or self.title("The Glass Orchard")["id"] != before["id"], wait=2)
        self.assertEqual(self.title("The Glass Orchard")["minutes"], 116)
        self.assertEqual([n["said"] for n in self.api("GET", "/api/news")["news"] if "Plex" in n["said"] or "looks again" in n["said"]], [])

    def test_a_media_server_that_guesses_is_a_guess(self):
        """No list knows any of these, and it took what looked most like them."""
        for e in range(1, 7):
            self.put(self.tv, "Tante Hilde kocht/Season 01/Tante Hilde kocht - S01E{:02d}.mkv".format(e), 70000)
        runner, cobble = (self.put(self.films, "{0}/{0}.mkv".format(n), 70000) for n in ("Slate Runner 2 (2015)", "Cobble (2016)"))
        self.world("library", films=self.films, tv=self.tv, takes={os.path.join(self.tv, "Tante Hilde kocht"): "hildegard", os.path.dirname(runner): "slate-runner", os.path.dirname(cobble): "cobble-nights"})
        self.connect()
        self.choose()
        self.settled()
        want = {"Tante Hilde kocht": "Hildegard", "Slate Runner 2 (2015)": "Slate Runner", "Cobble (2016)": "Cobble Nights"}
        self.eventually(lambda: {u["name"]: u["guesses"][0]["title"] for u in self.recognition()["unclear"] if u["guesses"]} == want, wait=30, what="what it says to be the first guess")
        self.assertEqual(self.known(), {})

    def test_what_it_calls_just_as_the_folder_is_called(self):
        """Nothing here has a name, and the list calls neither show just so. The media server does, and has a number for each. It says the same of a second season, which is another show on the list."""
        tin = self.lay(self.tv, "the-tin", "The Tin/The Tin - S{s:02d}E{e:02d}.mkv")
        first = self.lay(self.tv, "quiet-boxer-1", "Quiet Boxer/Quiet Boxer - S01E{e:02d} - {q} WEBDL-1080p.mkv")
        second = self.lay(self.tv, "quiet-boxer-2", "Quiet Boxer/Quiet Boxer - S02E{e:02d} - {q} WEBDL-1080p.mkv")
        whistles = self.lay(self.tv, "tin-whistles", "Whistles/Whistles - S{s:02d}E{e:02d}.mkv")
        self.world("library", films=self.films, tv=self.tv, takes={os.path.join(self.tv, "The Tin"): "the-tin", os.path.join(self.tv, "Quiet Boxer"): "quiet-boxer-1", os.path.join(self.tv, "Whistles"): "tin-whistles"},
                   calls={"the-tin": "The Tin", "quiet-boxer-1": "Quiet Boxer"})
        self.choose()
        self.settled()
        self.assertEqual((set(self.asked()), self.known()), ({"The Tin", "Quiet Boxer", "Whistles"}, {}))
        self.connect()
        self.eventually(lambda: len(self.known()) == 2 and "Plex" in self.asked()["Whistles"], wait=30, what="what it says to count")
        self.assertEqual(self.known(), {"The Tin": {("The Tin: Where Ida Moor Kept Her Buttons", 2012): len(tin)}, "Quiet Boxer": {("Quiet Boxer: Round 1", 2019): len(first)}})
        # One that it calls otherwise than the folder stays a guess, and the question says whose. What is left of the other is one question.
        by = {u["name"]: u for u in self.recognition()["unclear"]}
        self.assertEqual({n: (u["said"], u["videos"], [g["title"] for g in u["guesses"]][:2]) for n, u in by.items()}, {
            "Whistles": ("No show is called exactly “Whistles”. Plex says that it is The Tin Whistles (2009).", len(whistles), ["The Tin Whistles"]),
            "Quiet Boxer": ("The list has no season 2 of “Quiet Boxer: Round 1 (2019)”. It may be a show of its own there.", len(second), ["Quiet Boxer: Round 2", "Quiet Boxer: Round 1"])})
        self.assertEqual(by["Quiet Boxer"]["path"], os.path.join(self.tv, "Quiet Boxer"))
        self.api("POST", "/api/recognition/{}".format(by["Quiet Boxer"]["id"]), {"kind": "show", "ids": by["Quiet Boxer"]["guesses"][0]["ids"]})
        self.eventually(lambda: self.known().get("Quiet Boxer") == {("Quiet Boxer: Round 1", 2019): len(first), ("Quiet Boxer: Round 2", 2023): len(second)}, what="the second season to be what they said")
        self.assertEqual((self.here("Quiet Boxer: Round 2"), self.recognition()["episodes"]), (["1x{:02d}".format(e) for e in range(1, 8)], []))
        self.no_strangers()

    def questions(self):
        """Three that only a media server can answer, with what its owner put right there."""
        made = {"riksby": self.lay(self.tv, "riksby", under("The Ward (1994)")), "lamp-street-il": self.lay(self.tv, "lamp-street-il", "Lamp Street/Season {s}/{e:02d}.mkv"),
                "quiet-ferry-two": self.lay(self.films, "quiet-ferry-two", unicodedata.normalize("NFD", "The Quiet Ferry (2011)") + "/film.mkv")}
        self.world("library", films=self.films, tv=self.tv, films_as="/data/films", tv_as="/data/tv",
                   takes={os.path.join(self.tv, "The Ward (1994)"): "riksby", os.path.join(self.tv, "Lamp Street"): "lamp-street-il", os.path.join(self.films, "The Quiet Ferry (2011)"): "quiet-ferry-two"})
        return made

    def answer(self, part, settings):
        made = self.questions()
        self.choose()
        self.settled()
        self.assertEqual((len(self.asked()), self.known()), (3, {}))
        # Nobody does anything but connect it.
        self.api("POST", "/api/connections", {"part": part, "settings": dict(settings, films_there="/data/films", tv_there="/data/tv")})
        want = {"The Ward (1994)": {("Riksby", 1994): len(made["riksby"])}, "Lamp Street": {("Lamp Street", 2012): len(made["lamp-street-il"])}, "The Quiet Ferry (2011)": {("The Quiet Ferry", 2011): 1}}
        self.eventually(lambda: self.assertEqual((self.asked(), self.known()), ({}, want)) or True, wait=30, what="the questions to be answered")
        self.assertEqual(self.title("The Quiet Ferry")["minutes"], 88)
        self.no_strangers()

    def test_plex_knows_and_its_owner_need_not_say_it_twice(self):
        k = self.world.key("plex")
        self.answer("plex", {"address": k["address"], "token": k["token"]})
        # It is not asked again for what is known.
        n = len(self.world.asked("plex", "/library/sections/2/all"))
        self.world("clock", advance="2d")
        self.never(lambda: len(self.world.asked("plex", "/library/sections/2/all")) > n, wait=3)

    def test_jellyfin_does_too(self):
        k = self.world.key("jellyfin")
        self.answer("jellyfin", {"address": k["address"], "key": k["key"]})

    def test_which_episode_a_video_is_as_well(self):
        """Its name says nothing, and somebody has put that right in the media server. The question goes away by itself."""
        self.lay(self.tv, "boatyard-2012", under("Boatyard (2012)"), seasons=[1])
        odd = [self.put(self.tv, "Boatyard (2012)/Season 02/{}.mkv".format(name), 70000) for name in ("the one with the rope", "no idea")]
        self.world("library", films=self.films, tv=self.tv, takes={odd[0]: "boatyard-2012/s02e11"})
        self.choose()
        self.settled()
        self.assertEqual([(e["season"], e["videos"]) for e in self.recognition()["episodes"]], [(2, 2)])
        k = self.world.key("plex")
        self.api("POST", "/api/connections", {"part": "plex", "settings": {"address": k["address"], "token": k["token"]}})
        self.eventually(lambda: "2x11" in self.here("Boatyard", 2012), wait=30, what="the episode to be known")
        # What nobody knows is still asked about, and that is all.
        self.assertEqual([(e["season"], e["videos"]) for e in self.recognition()["episodes"]], [(2, 1)])
        self.assertEqual([v["name"] for d in self.title("Boatyard", 2012)["unsure"] for v in d["videos"]], ["Boatyard (2012)/Season 02/no idea.mkv"])

    def test_what_the_owner_says_and_what_the_episodes_are_called_weigh_more(self):
        self.lay(self.tv, "lamp-street-us", under("Lamp Street"))
        self.lay(self.tv, "isle-of-hearts-2005", "Isle of Hearts/Season {s}/{e:02d}.mkv", seasons=[1])
        # Somebody has it all wrong there.
        self.world("library", films=self.films, tv=self.tv, takes={os.path.join(self.tv, "Lamp Street"): "lamp-street-il", os.path.join(self.tv, "Isle of Hearts"): "isle-of-hearts-2019"})
        self.choose()
        self.settled()
        self.assertEqual(self.known(), {"Lamp Street": {("Lamp Street", 2019): 16}})
        q = next(u for u in self.recognition()["unclear"] if u["name"] == "Isle of Hearts")
        first = next(g for g in q["guesses"] if g["year"] == 2005)
        self.api("POST", "/api/recognition/{}".format(q["id"]), {"kind": "show", "ids": first["ids"]})
        self.eventually(lambda: "Isle of Hearts" in self.known())
        k = self.world.key("plex")
        self.api("POST", "/api/connections", {"part": "plex", "settings": {"address": k["address"], "token": k["token"]}})
        self.never(lambda: self.known() != {"Lamp Street": {("Lamp Street", 2019): 16}, "Isle of Hearts": {("Isle of Hearts", 2005): 6}}, wait=3)

    def test_a_small_file_beside_the_videos_counts_too(self):
        made = self.questions()
        tvdb, imdb = self.world("titles/riksby")["tvdb"], self.world("titles/quiet-ferry-two")["imdb"]
        self.put(self.films, "The Quiet Ferry (2011)/film.nfo", 0)
        with open(os.path.join(self.films, "The Quiet Ferry (2011)/film.nfo"), "w", encoding="cp437") as f:
            f.write("░░▒▒ A FERRY ▒▒░░\r\n https://www.imdb.com/title/{}/ \r\n".format(imdb))
        with open(os.path.join(self.tv, "The Ward (1994)/tvshow.nfo"), "w") as f:
            f.write('<?xml version="1.0"?><tvshow><title>Riksby</title><uniqueid type="tvdb" default="true">{}</uniqueid></tvshow>'.format(tvdb))
        # Folder and file have half of the name, which is said in the small file.
        half = self.put(self.films, "Cameras in Fernside (2009)/Cameras in Fernside (2009).mkv", 0)
        os.truncate(half, 200_000_000)
        with open(os.path.join(os.path.dirname(half), "movie.nfo"), "w") as f:
            f.write("<movie><id>{}</id></movie>".format(self.world("titles/cameras-in-fernside")["imdb"]))
        # Everybody knows the other film of this name, and this is the short one.
        short = self.put(self.films, "The Glass Orchard (2016)/The Glass Orchard (2016).mkv", 0)
        os.truncate(short, 300_000_000)
        with open(short[:-3] + "nfo", "w") as f:
            f.write("https://www.imdb.com/title/{}/".format(self.world("titles/glass-orchard-short")["imdb"]))
        self.choose()
        self.settled()
        self.assertEqual(self.title("The Glass Orchard")["minutes"], 9)
        self.assertEqual(self.known(), {"The Ward (1994)": {("Riksby", 1994): len(made["riksby"])}, "The Quiet Ferry (2011)": {("The Quiet Ferry", 2011): 1}, "The Glass Orchard (2016)": {("The Glass Orchard", 2016): 1}, "Cameras in Fernside (2009)": {("Lamps and Cameras in Fernside", 2009): 1}})
        self.assertEqual((list(self.asked()), self.title("Lamps and Cameras in Fernside")["unsure"]), (["Lamp Street"], []))


class AfterAnUpdate(Names):
    def forget_that_it_was_weighed(self):
        """What a version before this one leaves: nobody has held the videos against the episodes of their show."""
        self.server.stop()
        with sqlite3.connect(os.path.join(self.server.home, "arrtery.db")) as db:
            self.assertEqual(db.execute("DELETE FROM setting WHERE name = 'recognition.weighed'").rowcount, 1)
        self.server.start()

    def weighed(self):
        with sqlite3.connect("file:{}?mode=ro".format(os.path.join(self.server.home, "arrtery.db")), uri=True, timeout=5) as db:
            return db.execute("SELECT value FROM setting WHERE name = 'recognition.weighed'").fetchall()

    def test_a_show_that_was_put_to_the_wrong_title_is_looked_at_again_and_what_the_owner_said_is_not(self):
        # By numbers alone it is the only show of that name, and so is what the owner says of the other folder.
        self.lay(self.tv, "attic-fernside", "The Attic/Season 01/The Attic - S01E{e:02d}.mkv")
        self.lay(self.tv, "riksby", under("The Ward (1994)"), seasons=[1])
        self.lay(self.tv, "kettle-and-co", under("Kettle & Co. (2009)"))
        self.choose()
        self.settled()
        q, = self.recognition()["unclear"]
        self.api("POST", "/api/recognition/{}".format(q["id"]), {"kind": "show", "ids": next(g["ids"] for g in q["guesses"] if g["title"] == "The Ward")})
        self.eventually(lambda: "The Ward (1994)" in self.known())
        # Now the names say more.
        for f in os.listdir(os.path.join(self.tv, "The Attic", "Season 01")):
            os.remove(os.path.join(self.tv, "The Attic", "Season 01", f))
        self.lay(self.tv, "attic-fernside", under("The Attic"))
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: any("Attic - S01E02 - " in f["path"] for f in self.files("The Attic")), what="the new names to be known")
        before = self.known()
        self.assertEqual(before["The Attic"], {("The Attic", 2023): 10})
        self.eventually(lambda: self.weighed() == [("1 done",)], what="everything to be weighed")
        self.forget_that_it_was_weighed()
        self.eventually(lambda: self.known().get("The Attic") == {("The Attic of Fernside House", 2018): 10}, what="the show to be looked at again")
        self.settled()
        self.assertEqual({k: v for k, v in self.known().items() if k != "The Attic"}, {k: v for k, v in before.items() if k != "The Attic"})
        self.assertIsNone(self.title("The Attic", 2023))
        self.assertTrue(any("arrtery had taken “The Attic” for The Attic (2023)" in n["said"] for n in self.api("GET", "/api/news")["news"]))
        self.eventually(lambda: self.weighed() == [("1 done",)])

    def files(self, name):
        t = self.title(name)
        return [u["file"] for s in t["seasons"] for u in s["units"] if u["file"]] if t else []


if __name__ == "__main__":
    unittest.main()
