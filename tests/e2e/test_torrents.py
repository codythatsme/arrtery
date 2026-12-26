"""Torrents: alone, beside Usenet, and shared for as long as is fair while the library goes its own way."""
import os
import unittest

from test_fetching import Fetching

GB = 1000000000
SHARED = {"tide": "torznab", "quay": "torznab2"}


class Torrents(Fetching):
    """A household that has only torrents. Its client needs a second for one, and ten days until as much was given back."""
    sites = ("torznab",)
    downloaders = ("qbittorrent",)

    def setUp(self):
        super().setUp()
        self.client(seconds=1, days=10)

    def client(self, **change):
        return self.mock("qbittorrent", **change)

    def torrents(self):
        return self.client()["torrents"]

    def torrent(self, words):
        return next((t for t in self.torrents() if words in t["name"]), None)

    def only(self, title, *posts, name="Copperwing.2025"):
        """Nothing else was ever posted of this title."""
        self.mock("posts", title=title, sites=[])
        return [self.mock("posts/new", **dict(dict(title=title, group="G{}".format(i), bytes=6 * GB, posted="2026-06-01", name="{}.1080p.WEB-DL.DDP5.1.H.264-G{}".format(name, i)), **p)) for i, p in enumerate(posts)]

    def in_library(self, path):
        return os.path.join(self.films, "Copperwing (2025)", path)

    def shared(self, t, i=0):
        """Where the client has one of its files."""
        return os.path.join(t["folder"], t["files"][i]["name"])


class Alone(Torrents):
    def test_a_film_is_linked_shared_for_a_week_and_then_cleaned_up(self):
        self.only("copperwing", {"group": "KITE"})
        id = self.ask_for("copperwing")
        self.ready(id)
        here = self.in_library("Copperwing (2025) - 1080p.mkv")
        t = self.torrent("Copperwing")
        # One file with two names takes the room of one.
        self.assertTrue(os.path.samefile(here, self.shared(t)))
        self.eventually(lambda: self.downloads()["now"] == [])
        self.eventually(lambda: self.torrent("Copperwing")["tags"] == [])
        self.assertEqual((self.torrent("Copperwing")["category"], self.torrent("Copperwing")["stopped"]), ("arrtery", False))
        # Nobody is told of it as if it were somebody else's.
        self.assertEqual(self.api("GET", "/api/untracked-downloads")["untracked_downloads"], [])
        self.mock("clock", advance="7d")
        self.never(lambda: not self.torrent("Copperwing"), wait=3)
        self.mock("clock", advance="4d")
        self.eventually(lambda: not self.torrents(), what="it to be shared for long enough")
        self.assertEqual((os.path.getsize(here), os.stat(here).st_nlink), (6 * GB, 1))
        # Not even an empty folder stays, once a day has passed.
        self.mock("clock", advance="2d")
        self.eventually(lambda: os.listdir(os.path.join(self.mock.home, "torrents", "qbittorrent", "arrtery")) == [], what="the empty folder to go")
        self.assertEqual(self.units(id)[""]["status"], "here")
        self.no_strangers()

    def test_what_was_shared_for_long_enough_waits_while_arrtery_only_looks_and_is_no_trouble(self):
        """What would be cleared away stays, and nobody takes the program for one that is broken: others go by /api/health."""
        self.mock("transmission", seconds=1, days=2)
        self.only("copperwing", {"group": "KITE"})
        self.only("slow-thunder", {"group": "KITE"}, name="Slow.Thunder.2013")
        self.ready(self.ask_for("copperwing"))
        self.api("DELETE", "/api/connections/{}".format(self.ids["qbittorrent"]))
        self.ids["transmission"] = self.connect("transmission", "transmission")
        self.ready(self.ask_for("slow-thunder"))
        self.ids["qbittorrent"] = self.connect("qbittorrent", "qbittorrent")
        self.eventually(lambda: self.downloads()["now"] == [])
        there = lambda: len(self.torrents()) + len(self.mock("transmission")["torrents"])
        self.assertEqual(there(), 2)
        self.api("PUT", "/api/dry-run", {"only": True})
        troubled = lambda: [c["problem"] for c in self.api("GET", "/api/health")["connections"] if c["problem"]]
        for _ in range(4):
            self.mock("clock", advance="8d")
            self.never(troubled, wait=2)
        self.assertEqual(there(), 2)
        self.assertEqual([line for line in self.server.tail(400).splitlines() if line.endswith("Dry run")], [])
        self.assertEqual([line for line in self.server.tail(400).splitlines() if "error:" in line or "Transmission" in line or "qBittorrent" in line], [])
        self.api("PUT", "/api/dry-run", {"only": False})
        self.eventually(lambda: there() == 0, what="both to be cleared away")

    def test_on_another_disk_it_is_copied_and_shared_all_the_same(self):
        self.server.inject("apart")
        # Small enough to be copied on any machine.
        self.api("PUT", "/api/quality", {"tv": {"resolution": "720p", "size": "small"}, "films": {"resolution": "1080p", "size": "standard"}})
        self.mock("posts", title="kettle-and-co", sites=[])
        self.mock("posts/new", title="kettle-and-co", name="Kettle.and.Co.S01E01.720p.WEB-DL.H.264-SMALL", group="KITE", units=["kettle-and-co/s01e01"], resolution=720, bytes=230_000_000)
        id = self.ask_for("kettle-and-co", monitor="none")
        self.eventually(lambda: self.units(id))
        self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": "unit", "unit": self.units(id)["1x01"]["id"]})
        self.ready(id, "1x01")
        here, t = os.path.join(self.tv, self.on_disk(self.tv)[0]), self.torrent("Kettle")
        self.assertFalse(os.path.samefile(here, self.shared(t)))
        self.assertEqual(os.path.getsize(here), os.path.getsize(self.shared(t)))
        self.mock("clock", advance="7d")
        self.never(lambda: not self.torrent("Kettle"), wait=2)
        self.mock("clock", advance="8d")
        self.eventually(lambda: not self.torrents())
        self.assertTrue(os.path.exists(here))

    def test_somebody_who_shares_nothing_has_it_moved(self):
        """And one whose site has rules shares it for as long as those say."""
        c = self.mock.key("qbittorrent")
        self.api("PUT", "/api/connections/{}".format(self.ids["qbittorrent"]), {"part": "qbittorrent", "settings": {"address": c["address"], "name": c["name"], "share": "none"}})
        self.connect("torznab", "torznab2")
        self.only("copperwing", {"sites": ["quay"], "group": "KITE"})
        self.mock("posts", title="slow-thunder", sites="tide")
        a, b = self.ask_for("copperwing"), self.ask_for("slow-thunder")
        self.ready(a)
        self.ready(b)
        self.eventually(lambda: [t["name"].split(".")[0] for t in self.torrents()] == ["Slow"], what="the one without rules to go")
        self.assertEqual(os.stat(self.in_library("Copperwing (2025) - 1080p.mkv")).st_nlink, 1)
        self.mock("clock", advance="4d")
        self.eventually(lambda: not self.torrents(), what="three days to be enough")

    def test_of_a_season_only_what_is_missing_is_fetched(self):
        for e in (1, 2, 5):
            self.put(self.tv, "Kettle & Co. (2009)/Season 02/Kettle & Co. (2009) - S02E{:02d} - 1080p.mkv".format(e), 100000 + e)
        self.api("POST", "/api/recognition", {"do": "go"})
        self.settled()
        # Nothing but the whole season is to be had.
        for p in self.mock("posts?title=kettle-and-co"):
            self.mock("posts/" + p["id"], sites=["tide"] if len(p["units"]) > 1 else [])
        self.client(seconds=120)
        id = self.ask_for("kettle-and-co", monitor="season", season=2)
        off = lambda: [f["name"] for t in self.torrents() for f in t["files"] if not f["wanted"]]
        self.eventually(lambda: sorted(n.split("S02E")[1][:2] for n in off() if n.endswith(".mkv")) == ["01", "02", "05"], what="what is here already to be switched off")
        off = off()
        self.client(seconds=4)
        self.eventually(lambda: len([k for k, u in self.units(id).items() if k.startswith("2x") and u["status"] == "here"]) == 8, wait=60)
        self.assertEqual(len(self.on_disk(self.tv)), 8)
        # A little of the first came before anybody knew what is in it.
        self.assertLess(sum(f["have"] for f in self.torrents()[0]["files"] if f["name"] in off), GB // 10)

    def test_a_better_copy_takes_its_place_while_the_old_one_is_still_shared(self):
        self.api("PUT", "/api/advanced", {"avoid": [], "prefer": [], "most_gb_per_hour": None, "replace_by_itself": True})
        self.only("copperwing", {"group": "SOFT", "resolution": 720, "bytes": 2600000000, "name": "Copperwing.2025.720p.WEB-DL.DDP5.1.H.264-SOFT"})
        id = self.ask_for("copperwing")
        self.ready(id)
        self.assertEqual(self.on_disk(self.films), ["Copperwing (2025)/Copperwing (2025) - 720p.mkv"])
        old = self.torrent("SOFT")
        self.mock("posts/new", name="Copperwing.2025.1080p.WEB-DL.DDP5.1.H.264-SHARP", title="copperwing", group="SHARP", bytes=6 * GB)
        self.mock("clock", advance="4h")
        self.eventually(lambda: self.on_disk(self.films) == ["Copperwing (2025)/Copperwing (2025) - 1080p.mkv"], wait=40)
        # What others are given is as it was.
        self.assertEqual(os.path.getsize(self.shared(old)), 2600000000)
        self.eventually(lambda: [t["tags"] for t in self.torrents()] == [[], []])
        self.assertFalse(any(t["stopped"] for t in self.torrents()))
        self.mock("clock", advance="15d")
        self.eventually(lambda: not self.torrents())
        self.assertEqual(self.units(id)[""]["file"]["resolution"], "1080p")

    def test_one_that_nobody_has_is_given_up_in_good_time(self):
        self.only("copperwing", {"trouble": "dead", "seeds": 200}, {"bytes": 4 * GB})
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.torrent("-G0"))
        self.eventually(lambda: "No sources online" in (self.units(id)[""]["said"] or ""))
        self.never(lambda: self.torrent("-G1"), wait=2)
        # After ten minutes another one is tried beside it, and whichever comes first is kept.
        self.mock("clock", advance="11m")
        self.ready(id)
        self.eventually(lambda: not self.torrent("-G0"), what="the dead one to go")

    def test_and_so_it_is_when_there_is_no_other(self):
        self.only("copperwing", {"trouble": "dead", "seeds": 200})
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.torrent("-G0"))
        for minutes in range(0, 900, 10):
            # Nobody looks away for hours, so time passes in steps, as it does.
            self.mock("clock", advance="10m")
            seen = len(self.mock.asked("qbittorrent"))
            self.eventually(lambda: len(self.mock.asked("qbittorrent")) > seen + 1)
            if not self.torrents():
                break
        self.assertTrue(350 <= minutes <= 660, minutes)         # six hours, and a tired machine may miss some of its looks
        self.assertIn("Stalled", " ".join(self.news()))
        self.assertEqual(self.units(id)[""]["status"], "wanted")

    def test_what_a_person_added_can_be_filed_and_stays_theirs(self):
        post = self.mock("posts?title=slow-thunder&resolution=1080&group=HARBR")[0]
        # Somebody asked for it, and it is not to be had anywhere else.
        self.mock("posts", title="slow-thunder", sites=[])
        id = self.ask_for("slow-thunder")
        self.eventually(lambda: self.units(id)[""]["status"] == "wanted")
        self.mock("qbittorrent/add", post=post["id"], site="tide", folder="mine")
        s = self.eventually(lambda: [s for s in self.api("GET", "/api/untracked-downloads")["untracked_downloads"] if s["can_file"]])[0]
        self.api("POST", "/api/untracked-downloads/{}".format(s["id"]), {"do": "file"})
        self.eventually(lambda: [f for f in self.on_disk(self.films) if f.startswith("Slow Thunder")], wait=30)
        self.mock("clock", advance="60d")
        self.never(lambda: not self.torrent("Slow.Thunder"), wait=3)
        self.assertEqual((self.torrent("Slow.Thunder")["tags"], self.torrent("Slow.Thunder")["stopped"]), ([], False))


class OtherClient(Torrents):
    """The same with Transmission, and with magnet links."""
    sites = ("torznab2",)
    downloaders = ("transmission",)

    def client(self, **change):
        return self.mock("transmission", **change)

    def test_a_film_and_a_season_come_are_shared_and_go(self):
        film, show = self.ask_for("copperwing"), self.ask_for("moth-department", monitor="season", season=2)
        self.ready(film)
        self.eventually(lambda: len([u for u in self.units(show).values() if u["status"] == "here"]) == 8, wait=60)
        self.eventually(lambda: self.downloads()["now"] == [])
        self.assertTrue(all(os.stat(os.path.join(self.films, f)).st_nlink == 2 for f in self.on_disk(self.films)))
        self.eventually(lambda: not [t for t in self.torrents() if [l for l in t["tags"] if l.startswith("[")]])
        self.mock("clock", advance="7d")
        n = len(self.torrents())
        self.never(lambda: len(self.torrents()) < n, wait=2)
        self.mock("clock", advance="8d")
        self.eventually(lambda: not self.torrents())
        self.assertEqual((len(self.on_disk(self.films)), len(self.on_disk(self.tv))), (1, 8))
        self.no_strangers()


class Dying(Torrents):
    def test_killed_when_the_client_hears_of_it_there_is_still_one_of_everything(self):
        for n, (contains, when) in enumerate((("torrents/add", "before"), ("torrents/add", "after"), ("torrents/deleteTags", "before"), ("torrents/deleteTags", "after"))):
            title = ("copperwing", "slow-thunder", "nine-quiet-engines", "up-down-strange")[n]
            with self.subTest(contains=contains, when=when):
                self.server.die_when("qbittorrent", contains, when)
                id = self.ask_for(title)
                self.server.wait_dead()
                self.server.restart()
                self.ready(id)
                self.eventually(lambda: self.downloads()["now"] == [])
                self.eventually(lambda: [t["tags"] for t in self.torrents()] == [[]] * (n + 1))
        self.assertEqual(len(self.on_disk(self.films)), 4)
        self.assertEqual(len({t["hash"] for t in self.torrents()}), 4)


class Beside(Torrents):
    """Usenet and torrents, Usenet first because it was connected first."""
    sites = ("newznab", "torznab")
    downloaders = ("sabnzbd", "qbittorrent")

    def downloader_of(self, id):
        return [o["downloader"] for o in self.downloads()["now"] if o["title"]["id"] == id]

    def test_usenet_goes_first_and_torrents_when_that_comes_to_nothing(self):
        # The torrent is nearer to the size that is wanted, and that does not matter.
        self.only("copperwing", {"sites": ["newznab"], "trouble": "dead", "bytes": 8 * GB}, {"sites": ["newznab"], "trouble": "damaged", "bytes": 8 * GB}, {"sites": ["tide"], "bytes": 6 * GB})
        id = self.ask_for("copperwing")
        seen = []

        def look():
            for g in self.downloader_of(id):
                if g not in seen:
                    seen.append(g)
            return self.units(id)[""]["status"] == "here"
        self.eventually(look, wait=60, every=0.05)
        self.assertEqual(seen, ["SABnzbd", "qBittorrent"])
        self.assertEqual(len([n for n in self.news() if "copy failed" in n]), 2, self.news())

    def test_the_owner_says_which_goes_first(self):
        self.only("copperwing", {"sites": ["newznab"]}, {"sites": ["tide"]})
        self.only("slow-thunder", {"sites": ["newznab"]}, {"sites": ["tide"]}, name="Slow.Thunder.2013")
        self.ready(self.ask_for("copperwing"))
        self.assertEqual(self.torrents(), [])
        self.api("POST", "/api/connections/order", {"ids": [self.ids["qbittorrent"], self.ids["sabnzbd"]]})
        self.ready(self.ask_for("slow-thunder"))
        self.assertEqual(len(self.torrents()), 1)

    def test_when_usenet_stands_still_a_torrent_is_fetched_beside_it(self):
        self.only("copperwing", {"sites": ["newznab"]}, {"sites": ["tide"]})
        # So slow that nothing ever moves.
        self.mock("sab", seconds=10 ** 13)
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.downloader_of(id) == ["SABnzbd"] and self.mock("sab")["queue"])
        self.never(lambda: self.torrents(), wait=2)
        self.mock("clock", advance="11m")
        self.ready(id)
        self.eventually(lambda: not self.mock("sab")["queue"], what="the slow one to be let go")
        self.assertEqual(len(self.on_disk(self.films)), 1)

    def test_while_usenet_cannot_work_torrents_do(self):
        self.only("copperwing", {"sites": ["newznab"]}, {"sites": ["tide"]})
        self.mock("sab", paused=True)
        self.eventually(lambda: next(c for c in self.api("GET", "/api/health")["connections"] if c["part"] == "sabnzbd")["problem"])
        self.ready(self.ask_for("copperwing"))
        self.assertEqual((len(self.torrents()), self.mock("sab")["queue"]), (1, []))


if __name__ == "__main__":
    unittest.main()
