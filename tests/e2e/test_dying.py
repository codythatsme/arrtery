"""arrtery is killed at every place in its code that has a name, and at any moment, all the way from a watchlist item to a file in its
place with its subtitles beside it, whether it came from Usenet or as a torrent. After each death it is looked at at once:
whatever it says then has to be true. In the end everything is here, nothing was fetched twice, and no file of anybody else
was touched.

    ARRTERY_SEED=42 ./dev e2e -k at_any_moment       the same moments again
    ARRTERY_LONG=1 ./dev e2e -k at_any_moment        ten times as many of them
"""
import hashlib
import http.client
import os
import random
import sqlite3
import sys
import time
import unittest

import clients
import harness
from test_fetching import Fetching

LONG = os.environ.get("ARRTERY_LONG") == "1"
FILMS = ["copperwing", "slow-thunder", "marrow-and-tin", "two-moons", "button-museum", "seven-umbrellas", "gravelmouth", "red-ferryman", "tram-5", "thirteen-chairs", "small-hours", "madame-vire",
         "paper-lighthouse", "brennau", "underwater-piano", "cloud-inspector", "ferry-sleeps", "pemberly-sky", "small-regrets", "salt-winter-king", "night-bus-vermilion", "dust-never-lands", "parallel-parking", "arlo-penn"]


def folded(path):
    with open(path, "rb") as f:
        return hashlib.sha1(f.read(1 << 20)).hexdigest(), os.path.getsize(path)


class Dying(Fetching):
    """A client that needs half a second, and a clock that runs ten times as fast, so that a life is short."""
    seconds = 4
    texts = ()                          # the languages somebody wants subtitles in

    def setUp(self):
        super().setUp()
        if "qbittorrent" in self.downloaders:
            self.mock("qbittorrent", seconds=self.seconds, days=10)
        if self.texts:
            s = self.mock.key("opensubtitles")
            self.mock("limits", service="opensubtitles", downloads=1000)
            self.api("PUT", "/api/languages", {"subtitles": list(self.texts), "sound": None})
            self.api("POST", "/api/connections", {"part": "opensubtitles", "settings": {"name": s["name"], "password": s["password"]}})
        self.mock("clock", pace=10)
        self.asked = []                 # (our id, how many of its units should come)
        self.deaths, self.proven, self.dead = [], set(), set()
        # What is not ours: beside our folders, in them, at the client and in the folder where it leaves its things.
        self.complete = self.usenet.folder
        self.strangers = {}
        for folder, path in ((self.films, "Holiday 2019/beach.mkv"), (self.films, "Copperwing (2025)/my notes.txt"), (self.films, "Slow Thunder (2013)/Slow Thunder (2013) - 1080p.txt"),
                             (self.tv, "The Kettle/not a show.txt"), (self.complete, "Somebody.Elses.Download/theirs.mkv"), (self.complete, "movies/loose.mkv")):
            self.strangers[self.put(folder, path, 5000)] = None
        for f in self.strangers:
            self.strangers[f] = folded(f)
        self.api("POST", "/api/recognition", {"do": "go"})
        self.settled()

    # What must hold ----------------------------------------------------------------------------------------------

    def ours(self, folder, texts=False):
        """Every video in a library folder that is not somebody else's, or every file of subtitles."""
        return [f for f in self.on_disk(folder) if os.path.join(folder, f) not in self.strangers and f.endswith(".srt") == texts]

    def torrents(self):
        return self.mock("qbittorrent")["torrents"] if "qbittorrent" in self.downloaders else []

    def with_subtitles(self):
        """Every video has the subtitles that are wanted, once, and none lie where there is no video."""
        self.let_an_hour_pass()
        there, wanted = self.texts_beside()
        return there == wanted

    def texts_beside(self):
        """What lies there, and what should."""
        there = sorted(os.path.join(d, f) for d in (self.films, self.tv) for f in self.ours(d, texts=True))
        videos = [os.path.join(d, f) for d in (self.films, self.tv) for f in self.ours(d)]
        return there, sorted(os.path.splitext(v)[0] + ".{}.srt".format(l) for v in videos for l in self.texts if not (l == "en" and self.has_them_inside(v)))

    @staticmethod
    def has_them_inside(path):
        """These people put English ones into every video of theirs, and then nobody looks for others."""
        with open(path, "rb") as f:
            return b"-LANTRN" in f.read(4096)

    def all_units(self):
        return [(id, k, u) for id, _ in self.asked for k, u in self.units(id).items()]

    def truthful(self, everything=False):
        """What it says of each thing just now is so. What was here and well is asked about again at the end only."""
        said = {t["id"]: t["status"] for t in self.titles()}
        for id, which, u in [(id, k, u) for id, _ in self.asked if everything or id not in self.proven for k, u in self.units(id).items()]:
            where = "{} {}".format(id, which)
            if u["status"] == "here":
                path = u["file"]["path"]
                self.assertTrue(os.path.isfile(path), "{} is said to be at {}".format(where, path))
                self.assertGreater(os.path.getsize(path), 50_000, path)
                if said.get(id) == "here":
                    self.proven.add(id)
            elif u["status"] in ("wanted", "suspect"):
                self.assertTrue(u["said"], "{} is {} and nobody says why".format(where, u["status"]))
        for o in self.downloads()["now"] + self.downloads()["next"]:
            self.assertTrue(o["said"], o)

    def coming(self):
        """How many of the titles are not here yet. One question."""
        there = {t["id"] for t in self.titles() if t["status"] == "here"}
        return len([id for id, _ in self.asked if id not in there])

    def missing(self):
        out = []
        for id, n in self.asked:
            here = [u for u in self.units(id).values() if u["status"] == "here"]
            if len(here) < n:
                out.append("{}: {} of {}. {}".format(id, len(here), n, {(u["status"], u["said"]) for u in self.units(id).values() if u["status"] not in ("here", "unwanted")}))
        return out

    def payloads(self):
        """The posts the client was given, each as often as it began one."""
        out = self.usenet.given()
        if "qbittorrent" in self.downloaders:
            for name, n in self.mock("qbittorrent")["given"].items():
                out[name] = out.get(name, 0) + n
        return out

    def every_film(self):
        """All that come when they are asked for."""
        return [t["key"] for t in self.mock("titles") if t["kind"] == "film" and t["key"] not in ("tomorrows-bread", "paper-astronaut", "o", "harbour-nine-2017")]

    unanswered = None       # the place in `films_left` of one that was asked for, and nobody knows whether arrtery heard it

    def ask_for_one(self, at):
        """The next film. Killed before it could answer, arrtery is asked for the same one again."""
        self.unanswered = at
        self.asked.append((self.ask_for(self.films_left[at]), 1))
        self.unanswered = None
        del self.films_left[at]

    def let_an_hour_pass(self):
        """Killed three times in a row while it asked somebody, arrtery leaves them alone for an hour, and says so. That is
        right, and here it can happen: the first to be killed are those who ask."""
        if any("Crashed arrtery repeatedly" in ((c["problem"] or {}).get("said") or "") for c in self.api("GET", "/api/health")["connections"]):
            # What the others have on its way comes first. Those that wait for whom is left alone would wait for ever.
            try:
                self.eventually(lambda: self.downloads()["now"] == [], wait=5, every=0.3)
            except AssertionError:
                pass
            self.mock("clock", advance="61m")

    def arrive(self, wait=20):
        """Until everything that was asked for is here. That somebody is left alone may be known only a moment after a start."""
        self.let_an_hour_pass()
        try:
            self.eventually(lambda: not self.coming() and not self.missing() or self.let_an_hour_pass(), wait=wait, every=0.5)
        except AssertionError:
            self.fail("not here after {} seconds, after dying at {}:\n{}\n{}\n{}".format(wait, self.deaths, "\n".join(self.missing()), self.downloads(), "\n".join(self.news()[:30])))

    def well(self, wait=90):
        """Everything came, once, and nothing is left behind anywhere."""
        self.server.inject()
        if self.unanswered is not None:
            self.ask_for_one(self.unanswered)
        self.arrive(wait)
        self.eventually(lambda: self.downloads()["now"] == [], what="every download to end")
        self.truthful(everything=True)
        self.assertEqual({k: n for k, n in self.payloads().items() if n > 1}, {}, "these were asked for twice, after dying at {}".format(self.deaths))
        if clients.OWN:
            # What was on its way when it died comes once more: two or three articles each time, and never as many as this.
            again = sum(g["again"] for g in self.mock("news")["given"].values())
            self.assertLess(again, 10 * len(self.deaths) + 10, "articles that came twice, after dying at {}".format(self.deaths))
        self.eventually(lambda: not self.usenet.queue() and not self.usenet.history(), what="the client to be let go")
        # A torrent goes on being shared, once, and arrtery is done with it.
        self.eventually(lambda: not any(t["tags"] for t in self.torrents()), what="the torrents to be let go")
        if self.texts:
            try:
                self.eventually(self.with_subtitles, wait=wait, every=0.5)
            except AssertionError:
                there, wanted = map(set, self.texts_beside())
                self.fail("no subtitles beside every video, after dying at {}. Missing: {}. Too many: {}".format(self.deaths, sorted(wanted - there), sorted(there - wanted)))
        # One file for each unit, and no half ones, once the folders were gone through again.
        self.api("POST", "/api/recognition", {"do": "go"})
        self.settled()
        units = [u for _, _, u in self.all_units() if u["status"] == "here"]
        files = [os.path.join(d, f) for d in (self.films, self.tv) for f in self.ours(d)]
        self.assertEqual(sorted({u["file"]["path"] for u in units}), sorted(files))
        half = lambda: [os.path.join(d, f) for top in (self.films, self.tv, self.complete) for d, _, fs in os.walk(top) for f in fs if f.endswith(".part")]
        self.eventually(lambda: not half(), what="half copies to be swept up: {}".format(half()))
        # What is still shared stays where its client has it.
        shared = {os.path.join(t["folder"], f["name"]) for t in self.torrents() for f in t["files"]}
        self.assertEqual([f for f in self.on_disk(self.complete) if os.path.join(self.complete, f) not in shared | set(self.strangers)], [])
        for f, was in self.strangers.items():
            self.assertTrue(os.path.exists(f), "{} is gone, after dying at {}".format(f, self.deaths))
            self.assertEqual(folded(f), was, f)
        news = self.news()
        # What was just being opened when arrtery ended, three times in a row, is left alone. That is right, and here it is luck.
        with sqlite3.connect("file:{}/arrtery.db?mode=ro".format(self.server.home), uri=True) as db:
            spared = [what for what, in db.execute("SELECT json_extract(rest, '$.what') FROM download WHERE rest LIKE '%Skipped, caused crashes%'")]
        db.close()
        blamed = [n for n in news if ("copy failed" in n or "Vanished" in n or "vanished" in n) and "Skipped, caused crashes" not in n and not any(what in n for what in spared)]
        self.assertEqual([n for n in blamed if "Incomplete" not in n or not any(t in n for t in self.dead)], [], "no upload is to blame")
        ready = [n for n in news if "ready to watch" in n]
        self.assertEqual(sorted(ready), sorted(set(ready)), "said twice")
        with sqlite3.connect("file:{}/arrtery.db?mode=ro".format(self.server.home), uri=True) as db:
            self.assertEqual(db.execute("PRAGMA integrity_check").fetchall(), [("ok",)])
            self.assertEqual(db.execute("SELECT count(*) FROM download WHERE stage <> 'closed'").fetchone(), (0,))
            self.assertEqual(db.execute("SELECT count(*) FROM filing WHERE NOT done").fetchone(), (0,))
        db.close()
        self.no_strangers()

    # Ways to die -------------------------------------------------------------------------------------------------

    def die(self, download, keep_busy, wait=40):
        """Until it has died as it was told to. `keep_busy` gives it something to do when it has nothing left."""
        self.server.inject(*(self.always + ["die " + download]))
        end, look = time.monotonic() + wait * harness.SLOW, time.monotonic() + 5
        while self.server.alive():
            if time.monotonic() > end:
                self.fail("{} was not reached within {} seconds. Before: {}\n{}\n{}".format(download, wait, self.deaths, self.downloads(), self.missing()))
            try:
                if self.coming() < 2:
                    keep_busy()
                if time.monotonic() > look:
                    look = time.monotonic() + 5
                    self.let_an_hour_pass()
            except (OSError, AssertionError, http.client.HTTPException):
                pass            # it died in the middle of the question
            time.sleep(0.25)
        # Somebody else in it may have come by a place of theirs in its last moment.
        self.deaths.append([p for p in self.server.passed() if p.startswith("died ")][-1].replace("died ", ""))
        self.server.inject(*self.always)
        self.server.restart()
        self.truthful()

    def places(self):
        return {p for p in self.server.passed() if not p.startswith("died ")}


class Everything(Dying):
    """Usenet, torrents and subtitles."""
    sites = ("newznab", "torznab")
    downloaders = ("sabnzbd", "qbittorrent")
    texts = ("en",)

    def from_both(self, films):
        """Every other film is to be had as a torrent only."""
        for i, t in enumerate(films):
            self.mock("posts", title=t, sites=["tide"] if i % 2 else ["newznab"])


class OnOneDisk(Everything):
    """Films that only have to be renamed, or are given a second name because they are still shared."""
    def next_film(self):
        self.ask_for_one(0)

    def test_at_every_place_that_has_a_name(self):
        # Where a start takes a second, which is ten here, a film is done in each life, and there are more lives than FILMS.
        self.films_left = FILMS + [f for f in self.every_film() if f not in FILMS]
        self.from_both(self.films_left)
        for _ in range(2):
            self.next_film()
        self.arrive()
        # The last of them is tidying up, a moment after the film is here.
        want = {w + p for p in ("download.open", "download.asked", "download.held", "download.leaving", "download.closed", "site.find", "site.fetch", "job.put", "job.drop", "filing.begin", "filing.finish",
                                "disk.folder", "disk.rename", "disk.link", "disk.remove") for w in ("before ", "after ")}
        self.eventually(lambda: want <= self.places(), what="each place to be passed")
        known = self.places()
        # In the order in which one film meets them, so that each lives through many of them.
        for place in sorted(known, key=self.server.passed().index):
            self.die(place, self.next_film)
        self.assertEqual(set(self.deaths), known)
        self.well()


class OnTwoDisks(Dying):
    """Episodes that have to be copied, so that there is something half done. They are small, because not every machine can copy
    without writing all of it."""
    always = ["apart", "slow 200"]

    def coming(self):
        id, n = self.asked[0]
        return n - len([u for u in self.units(id).values() if u["status"] == "here"])

    def next_episode(self):
        id, n = self.asked[0]
        which = "{}x{:02d}".format(1 + n // 8, 1 + n % 8)
        self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": "unit", "unit": self.units(id)[which]["id"]})
        self.asked[0] = (id, n + 1)

    def test_at_every_place_of_a_copy(self):
        self.api("PUT", "/api/quality", {"tv": {"resolution": "720p", "size": "small"}, "films": {"resolution": "1080p", "size": "standard"}})
        for p in self.mock("posts?title=kettle-and-co"):
            self.mock("posts/" + p["id"], trouble="dead")
        for i in range(24):
            season, episode = 1 + i // 8, 1 + i % 8
            # Two of each: one that arrtery was at three times in a row when it ended is left alone, which is right, and here it is luck.
            for group in ("SMALL", "SPARE"):
                self.mock("posts/new", title="kettle-and-co", name="Kettle.and.Co.S{:02d}E{:02d}.720p.WEB-DL.H.264-{}".format(season, episode, group), group=group, units=["kettle-and-co/s{:02d}e{:02d}".format(season, episode)], resolution=720, bytes=230_000_000)
        self.server.inject(*self.always)
        self.asked.append((self.ask_for("kettle-and-co", monitor="none"), 0))
        self.eventually(lambda: self.units(self.asked[0][0]))
        for _ in range(2):
            self.next_episode()
        self.arrive()
        for place in ("before disk.copy", "during disk.copy", "after disk.copy", "before disk.rename", "after disk.rename", "before filing.finish", "after filing.finish", "before disk.remove", "after disk.remove", "during disk.copy 2"):
            self.assertIn(place.replace(" 2", ""), self.places())
            self.die(place, self.next_episode)
        self.well()


class AtAnyMoment(Everything):
    """Wherever it is: at the fortieth place from now, or after so many milliseconds. Some uploads are gone for good as well,
    some films are only to be had as torrents, and a media server wants to hear of everything."""
    def test_at_any_moment(self):
        seed = int(os.environ.get("ARRTERY_SEED") or random.randrange(1_000_000))
        print("\nARRTERY_SEED={}".format(seed), file=sys.__stdout__, flush=True)
        luck = random.Random(seed)
        if LONG:
            harness.MOST_CALLS = 20_000
        key = self.mock.key("plex")
        self.mock("library", films=self.films, tv=self.tv)
        self.api("POST", "/api/connections", {"part": "plex", "settings": {"address": key["address"], "token": key["token"]}})
        films = self.every_film()
        luck.shuffle(films)
        self.from_both(films)
        for t in films[0::4]:
            self.mock("posts", title=t, group="HARBR", trouble="dead")
            self.dead.add(self.mock("titles/" + t)["title"])
        if clients.OWN:
            # Whoever fetches by itself also has to repair: of every other film an article is gone.
            for t in films[0::2]:
                self.mock("articles", title=t, lacks=1)
        self.films_left = luck.sample(films, len(films)) if LONG else luck.sample(films, 16)
        self.asked.append((self.ask_for("moth-department", monitor="season", season=2), 8))

        def more():
            if self.films_left:
                self.ask_for_one(-1)
        with self.subTest("ARRTERY_SEED={}".format(seed)):
            for i in range(150 if LONG else 15):
                if self.coming() < 3:
                    more()
                if self.films_left and luck.random() < 0.7:
                    # An engine comes by many more places for each film.
                    self.die("any {}".format(luck.randrange(1, 160 if clients.OWN else 40)), more)
                else:
                    time.sleep(luck.random() * 1.5)
                    self.deaths.append("a moment")
                    self.server.restart(gently=luck.random() < 0.3)
                    self.truthful()
            self.well(wait=120)
            there = lambda: {os.path.relpath(f["path"], self.mock.home) for f in self.mock("library")["plex"]["files"]}
            ours = {os.path.relpath(os.path.join(d, f), self.mock.home) for d in (self.films, self.tv) for f in self.ours(d)}
            self.eventually(lambda: ours <= there(), wait=60, every=1, what="the media server to have all of it, after dying at {}. It lacks {}".format(self.deaths, ours - there()))


del Fetching
if __name__ == "__main__":
    unittest.main()
