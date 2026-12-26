"""From asking for something to a file in its place: found, ordered, fetched, checked and filed, against the mock server."""
import os
import re
import unittest

from clients import a_program, client
from test_recognition import Library


class Fetching(Library):
    """A household with folders, one site and one client, and nothing in them. The client needs a second for a download. What
    these tests call "sabnzbd" is whatever fetches from Usenet: see clients.py."""
    seconds = 1
    kind = None             # one of clients.py, for a test that is about that one
    always = []             # faults that stay injected: see Server.inject
    sites = ("newznab",)
    downloaders = ("sabnzbd",)
    # What somebody fills in, by what the mock server calls them.
    FORMS = {"torznab": ("torznab", "address", "key"), "torznab2": ("torznab", "address", "key"), "qbittorrent": ("qbittorrent", "address", "name", "password"), "transmission": ("transmission", "address", "name", "password"), "sabnzbd": ("sabnzbd", "address", "key")}

    def setUp(self):
        super().setUp()
        self.usenet = (self.kind or client)(self)
        self.usenet.set(seconds=self.seconds)
        self.choose()
        self.ids = {}
        for s in self.sites + self.downloaders:
            self.ids[s] = self.connect(self.FORMS.get(s, ("newznab",))[0], s)

    def connect(self, part, service, **more):
        if service == "sabnzbd":
            return self.api("POST", "/api/connections", {"part": self.usenet.part, "settings": dict(self.usenet.settings(), **more)})["id"]
        s = self.mock.key(service)
        return self.api("POST", "/api/connections", {"part": part, "settings": dict({k: s[k] for k in self.FORMS.get(service, (part, "address", "key"))[1:]}, **more)})["id"]

    def named(self, key):
        """What the mock server knows about a title."""
        return self.mock("titles/" + key)

    def ask_for(self, key, monitor="all", **more):
        """Asks for a title of the mock server, as the app does once it is found. Answers our id."""
        t = self.named(key)
        by = "tmdb" if t["kind"] == "film" else "tvmaze"
        return self.api("POST", "/api/titles", dict({"kind": t["kind"], "ids": [{"key": by, "value": str(t[by])}], "monitor": monitor}, **more))["id"]

    def one(self, id):
        return self.api("GET", "/api/titles/{}".format(id))

    def units(self, id):
        """{"1x02": unit} of a show, or {"": unit} of a film."""
        t = self.one(id)
        if t["unit"]:
            return {"": t["unit"]}
        return {"{}x{:02d}".format(s["number"], u["episode"]): u for s in t["seasons"] for u in s["units"]}

    def ready(self, id, which="", wait=60):
        """Waits until this unit is here."""
        last = {}

        def look():
            last.update(self.units(id)[which])
            return last["status"] == "here" and last
        try:
            return self.eventually(look, wait=wait, every=0.3)
        except AssertionError:
            self.fail("{} is not here after {} seconds. It is {}: {}\n{}\n{}".format(which or "it", wait, last.get("status"), last.get("said"), self.downloads(), "\n".join(self.news())))

    def downloads(self):
        return self.api("GET", "/api/downloads")

    def news(self):
        return [n["said"] for n in self.api("GET", "/api/news")["news"]]

    def on_disk(self, folder):
        return sorted(os.path.relpath(os.path.join(d, f), folder) for d, _, files in os.walk(folder) for f in files if not f.startswith("."))


class Films(Fetching):
    def test_a_film_is_found_fetched_and_filed(self):
        self.usenet.set(seconds=3)
        id = self.ask_for("copperwing")
        seen = {}

        def look():
            o = self.downloads()
            for x in o["now"]:
                seen.setdefault(x["status"], x)
            return self.units(id).get("", {}).get("status") == "here"
        self.eventually(look, wait=60, every=0.1)
        u = self.units(id)[""]
        self.assertEqual((u["file"]["resolution"], u["said"]), ("1080p", None))
        self.assertEqual(self.on_disk(self.films), ["Copperwing (2025)/Copperwing (2025) - 1080p.mkv"])
        self.assertEqual(self.one(id)["status"], "here")
        self.assertIn("fetching", seen)
        o = seen["fetching"]
        self.assertEqual((o["title"]["title"], o["label"], o["downloader"], o["said"], o["problem"]), ("Copperwing", None, self.usenet.called, "Downloading", None))
        # The film is here some twenty milliseconds before its download is closed.
        self.eventually(lambda: self.downloads() == {"now": [], "next": [], "more": 0}, what="its download to end")
        # Nothing is left behind, neither at the client nor in its folder.
        self.eventually(lambda: self.on_disk(self.usenet.folder) == [], what="its folder to go")
        self.eventually(lambda: not self.usenet.history() and not self.usenet.queue())
        self.no_strangers()

    def test_it_is_looked_for_within_a_second_or_two(self):
        self.eventually(lambda: self.api("GET", "/api/health") and self.mock.asked("newznab", "t=search") or self.mock.asked("newznab"))
        since = self.mock.asked()[-1]["n"]
        began = self.mock.asked()[-1]["at"]
        self.ask_for("copperwing")
        first = self.eventually(lambda: [r for r in self.mock.asked("newznab", since=since)], every=0.05)[0]
        self.assertLess(first["at"] - began, 3)

    def test_an_upload_that_is_gone_is_followed_by_the_next(self):
        self.mock("posts", title="copperwing", group="HARBR", trouble="dead")
        id = self.ask_for("copperwing")
        self.ready(id)
        self.assertTrue([n for n in self.news() if "Incomplete" in n], self.news())

    def test_so_are_a_broken_one_and_one_that_is_not_what_it_says(self):
        """The first is broken, the second a clip of a minute and a half. What is left is good."""
        first = self.mock("posts/new", name="Copperwing.2025.1080p.WEB-DL.DDP5.1.H.264-FIRST", title="copperwing", group="FIRST", bytes=5900000000, posted="2026-06-01", trouble="damaged")
        second = self.mock("posts/new", name="Copperwing.2025.1080p.WEB-DL.DDP5.1.H.264-SECOND", title="copperwing", group="SECOND", bytes=5800000000, posted="2026-06-01", trouble="fake")
        self.assertTrue(first and second)
        for g in ("HARBR", "MOSSY", "CRUMB", "LANTRN", "KITE"):
            for p in self.mock("posts?title=copperwing&group=" + g):
                self.mock("posts/" + p["id"], trouble="dead")
        good = self.mock("posts/new", name="Copperwing.2025.1080p.WEB-DL.DDP5.1.H.264-THIRD", title="copperwing", group="THIRD", bytes=5000000000, posted="2026-06-01")
        id = self.ask_for("copperwing")
        self.ready(id, wait=90)
        self.assertTrue(good)
        news = "\n".join(self.news())
        for words in ("Damaged", "Not what it claims"):
            self.assertIn(words, news)

    def test_one_that_is_out_in_cinemas_only_is_not_looked_for(self):
        id = self.ask_for("tomorrows-bread")
        u = self.eventually(lambda: self.one(id)["about"] and self.units(id)[""])
        self.assertEqual(u["status"], "not_out")
        self.never(lambda: self.downloads()["now"] or self.downloads()["next"], wait=3)
        self.assertFalse([r for r in self.mock.asked("newznab") if "read" in str(r).lower() and "tomorrow" in str(r).lower()])
        # Unless its owner says so. A recording from a cinema will not do even then.
        self.mock("posts/new", name="Tomorrows.Bread.2026.1080p.WEB-DL.DDP5.1.H.264-EARLY", title="tomorrows-bread", group="EARLY", bytes=5600000000)
        self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": "all", "early": True})
        self.ready(id)
        self.assertEqual(len(self.on_disk(self.films)), 1)
        self.assertEqual(self.units(id)[""]["file"]["resolution"], "1080p")

    def test_nine_days_later_it_is(self):
        id = self.ask_for("tomorrows-bread")
        self.eventually(lambda: self.one(id)["about"])
        self.mock("clock", advance="10d")
        self.ready(id)

    def test_a_locked_one_waits_for_its_password_while_another_is_tried(self):
        for p in self.mock("posts?title=copperwing"):
            self.mock("posts/" + p["id"], trouble="dead" if p["group"] != "HARBR" else "locked", password="sesame")
        id = self.ask_for("copperwing")
        q = self.eventually(lambda: [q for q in self.api("GET", "/api/questions")["questions"] if q["kind"] == "password"], wait=30)[0]
        self.assertEqual(q["title"]["id"], id)
        self.assertIn("password", self.units(id)[""]["said"].lower() + self.downloads()["now"][0]["said"].lower())
        self.api("POST", "/api/questions/" + q["id"], {"password": "wrong"})
        self.eventually(lambda: self.api("GET", "/api/questions")["questions"] == [], every=0.02)
        self.eventually(lambda: self.api("GET", "/api/questions")["questions"], what="it to be asked again")
        self.api("POST", "/api/questions/" + q["id"], {"password": "sesame"})
        self.ready(id)
        self.eventually(lambda: self.api("GET", "/api/questions")["questions"] == [])

    @a_program
    def test_a_paused_client_is_no_fault_of_anybody(self):
        self.usenet.set(paused=True)
        id = self.ask_for("copperwing")
        o = self.eventually(lambda: self.downloads()["now"])[0]
        self.assertEqual(o["status"], "ordered")
        self.assertEqual(self.eventually(lambda: self.downloads()["now"][0]["problem"])["cause"], "paused")
        self.assertIn("paused", self.units(id)[""]["said"])
        self.assertIn("paused", self.one(id)["said"])
        self.mock("clock", advance="3d")
        self.never(lambda: "set aside" in " ".join(self.news()), wait=3)
        self.usenet.set(paused=False)
        self.ready(id)

    def test_a_long_copy_holds_up_nothing_else(self):
        """The library is on another disk. While one episode is copied there the client is looked after all the same. They are
        small, because where the disk cannot clone every byte of them is written."""
        self.api("PUT", "/api/quality", {"tv": {"resolution": "720p", "size": "small"}, "films": {"resolution": "1080p", "size": "standard"}})
        self.mock("posts", title="kettle-and-co", sites=[])
        for e in ("01", "02"):
            self.mock("posts/new", title="kettle-and-co", name="Kettle.and.Co.S01E{}.720p.WEB-DL.H.264-SMALL".format(e), group="SMALL", units=["kettle-and-co/s01e" + e], resolution=720, bytes=230_000_000)
        id = self.ask_for("kettle-and-co", monitor="none")
        self.eventually(lambda: self.units(id))
        want = lambda which: self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": "unit", "unit": self.units(id)[which]["id"]})
        self.server.inject("apart", "slow 12000")
        want("1x01")
        self.eventually(lambda: "before disk.copy" in self.server.passed(), wait=60, what="the copy to begin")
        want("1x02")

        def finished():
            downloads = {o["label"]: o for o in self.downloads()["now"]}
            return downloads.get("Season 1, episode 2", {}).get("status") == "filing" and downloads
        downloads = self.eventually(finished, wait=15, every=0.1, what="the client to finish the other")
        first = downloads["Season 1, episode 1"]
        self.assertEqual((first["status"], first["problem"], self.on_disk(self.tv)), ("filing", None, []))
        self.assertEqual(len(self.usenet.history()), 2)
        self.server.inject("apart")
        self.ready(id, "1x01")
        self.ready(id, "1x02")
        self.eventually(lambda: not self.usenet.history(), what="the client to be told that it may forget them")
        self.assertEqual([re.search(r"S\d+E\d+", f).group() for f in self.on_disk(self.tv)], ["S01E01", "S01E02"])
        self.eventually(lambda: self.on_disk(self.usenet.folder) == [], what="its folder to go")

    def test_a_full_disk_waits_and_loses_nothing(self):
        self.usenet.set(full=True)
        id = self.ask_for("copperwing")
        o = self.eventually(lambda: self.downloads()["now"] and self.downloads()["now"][0]["problem"] and self.downloads()["now"][0])
        self.assertEqual(o["problem"]["cause"], "storage")
        self.mock("clock", advance="1d")
        self.never(lambda: "set aside" in " ".join(self.news()), wait=2)
        self.usenet.set(full=False, paused=False)
        self.ready(id)

    def test_a_key_that_is_refused_half_way(self):
        self.usenet.set(seconds=30)
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.units(id)[""]["status"] == "fetching")
        self.mock("trouble", service="all", how="refuse")
        health = lambda s: next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == self.ids[s])["problem"]
        # Whoever is in the middle of something hears first that there is nothing more, and at the next sign-in why.
        self.eventually(lambda: health("sabnzbd")["cause"] == "login", wait=40)
        self.assertIn(self.units(id)[""]["status"], ("fetching", "ordered"))
        self.mock("clock", advance="1d")
        self.never(lambda: "set aside" in " ".join(self.news()), wait=2)
        self.mock("trouble", method="DELETE")
        # Nobody tries a password that was refused again and again.
        self.mock("clock", advance="1h")
        self.ready(id)
        self.eventually(lambda: health("sabnzbd") is None)
        self.eventually(lambda: self.downloads()["now"] == [])


    def test_a_disk_that_goes_away_stops_only_what_belongs_on_it(self):
        self.usenet.set(seconds=4)
        for f, name in ((self.films, "x.txt"), (self.tv, "x.txt")):
            self.put(f, name, 5)
        film = self.ask_for("copperwing")
        self.eventually(lambda: self.units(film)[""]["status"] == "fetching")
        away = self.films + ".away"
        os.rename(self.films, away)
        os.makedirs(self.films)
        self.mock("clock", advance="2m")
        self.eventually(lambda: self.api("GET", "/api/folders")["films"]["there"] is False)
        # What was on its way is finished and waits. Nothing new is fetched for that disk, and all goes on for the other.
        other = self.ask_for("slow-thunder")
        show = self.ask_for("eleven-doors-down", monitor="season", season=1)
        self.eventually(lambda: len([u for u in self.units(show).values() if u["status"] == "here"]) == 6, wait=60)
        self.assertIn("different disk", self.eventually(lambda: self.units(film)[""]["status"] == "filing" and self.units(film)[""]["said"]))
        self.assertIn("not found", self.units(other)[""]["said"])
        self.assertFalse([o for o in self.downloads()["now"] if o["title"]["id"] == other])
        self.assertEqual(self.on_disk(self.films), [])
        os.rmdir(self.films)
        os.rename(away, self.films)
        self.mock("clock", advance="2m")
        self.ready(film)
        self.ready(other)


class Shows(Fetching):
    def test_a_season_comes_as_one(self):
        id = self.ask_for("moth-department", monitor="season", season=2)
        self.eventually(lambda: len([u for u in self.units(id).values() if u["status"] == "here"]) == 8, wait=60)
        self.assertEqual({k: u["status"] for k, u in self.units(id).items() if k.startswith("1x")}, {"1x{:02d}".format(i): "unwanted" for i in range(1, 9)})
        files = self.on_disk(self.tv)
        self.assertEqual(len(files), 8)
        self.assertTrue(files[0].startswith("The Moth Department (2025)/Season 02/The Moth Department (2025) - S02E01"), files[0])
        self.assertEqual(len([n for n in self.news() if "found, on its way" in n]), 1, self.news())

    def test_an_episode_on_the_day_it_airs(self):
        id = self.ask_for("tidewater-office", monitor="new")
        self.eventually(lambda: self.units(id))
        self.assertFalse([u for u in self.units(id).values() if u["status"] == "wanted"])
        self.never(lambda: self.downloads()["now"], wait=2)
        coming = [k for k, u in self.units(id).items() if u["status"] == "not_out"][0]
        # It airs in a quarter of an hour and runs for three. The first copy is there soon after, and it is a small one.
        self.mock("clock", advance="70m")
        self.eventually(lambda: self.units(id)[coming]["status"] == "wanted")
        u = self.eventually(lambda: "720p" in (self.units(id)[coming]["said"] or "") and self.units(id)[coming])
        self.assertIn("waiting for better", u["said"])
        self.mock("clock", advance="25m")
        u = self.ready(id, coming)
        self.assertEqual(u["file"]["resolution"], "1080p")
        self.assertEqual(len(self.on_disk(self.tv)), 1)

    def test_a_whole_show_does_not_flood_the_line_and_something_new_goes_first(self):
        self.usenet.set(seconds=600)
        show = self.ask_for("late-with-odalys")
        self.eventually(lambda: len(self.downloads()["now"]) >= 6, wait=40)
        self.never(lambda: len(self.downloads()["now"]) > 8, wait=5)
        payloads = [r for r in self.mock.asked("newznab") if (r.get("query") or {}).get("t") == "get"]
        self.assertLess(len(payloads), 10)
        self.assertGreater(len([u for u in self.units(show).values() if u["status"] == "wanted"]), 10)
        next = self.downloads()["next"]
        self.assertTrue([n for n in next if "Found" in n["said"]], next)
        # Nobody is asked about the rest of it before there is room.
        asked = len(self.mock.asked("newznab"))
        self.never(lambda: len(self.mock.asked("newznab")) > asked + 1, wait=4)
        # Somebody wants a film tonight.
        film = self.ask_for("copperwing")
        at = self.eventually(lambda: [i for i, o in enumerate(self.downloads()["now"]) if o["title"]["id"] == film])[0]
        self.assertLess(at, self.usenet.room + 5)
        self.usenet.set(seconds=0.2)
        self.ready(film)
        # Of last night's there may be only a small copy so far, or none while it is still on, depending on the time of day at
        # which this runs.
        def unsettled():
            all = self.units(show)
            last = max(k for k, u in all.items() if u["status"] != "not_out")
            may_wait = lambda k, u: u["status"] == "wanted" and (k == last or "waiting for better" in u["said"])
            return [k for k, u in all.items() if u["status"] in ("wanted", "ordered", "fetching", "filing") and not may_wait(k, u)]
        self.eventually(lambda: not unsettled(), wait=120, every=0.5)


    def test_one_episode_that_nobody_has_can_be_left_out(self):
        # Listed nowhere, so that a season that is on its way already does not have it in it, however long all this takes.
        self.mock("posts", title="eleven-doors-down", sites=[])
        id = self.ask_for("eleven-doors-down")
        self.eventually(lambda: self.units(id).get("1x03"))
        unit = lambda e: self.units(id)["1x{:02d}".format(e)]
        self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": "none", "unit": unit(3)["id"]})
        self.assertEqual((unit(3)["status"], unit(3)["said"]) if unit(3)["status"] == "unwanted" else None, ("unwanted", "Removed"))
        self.assertEqual([unit(e)["status"] for e in (1, 2, 4, 5, 6)].count("unwanted"), 0)
        self.assertEqual(self.one(id)["monitor"], "all")
        # And all of a season, and then that one again after all.
        self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": "none", "season": 1})
        self.assertEqual({u["status"] for u in self.units(id).values()}, {"unwanted"})
        self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": "unit", "unit": unit(3)["id"]})
        self.assertNotEqual(unit(3)["status"], "unwanted")
        self.assertEqual(self.api.ask("POST", "/api/titles/{}/monitor".format(id), {"monitor": "none", "unit": 99999}).status, 400)
        self.assertEqual(self.api.ask("POST", "/api/titles/{}/monitor".format(id), {"monitor": "none", "season": 9}).status, 400)


class Counted(Fetching):
    """A site that counts what it is asked."""
    def test_when_the_day_is_used_up_the_rest_comes_tomorrow(self):
        self.mock("limits", service="newznab", grabs=1)
        a = self.ask_for("copperwing")
        self.ready(a)
        b = self.ask_for("slow-thunder")
        self.eventually(lambda: self.units(b)[""]["status"] == "wanted" and "daily limit reached" in (self.units(b)[""]["said"] or ""))
        asked = len(self.mock.asked("newznab"))
        self.never(lambda: len(self.mock.asked("newznab")) > asked + 2, wait=4)
        self.mock("limits", service="newznab", grabs=100)
        self.mock("clock", advance="25h")
        self.ready(b)


if __name__ == "__main__":
    unittest.main()
