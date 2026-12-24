"""What goes wrong around arrtery while it fetches: the client forgets, disks come and go or fill up, the clock jumps, nobody
answers for a day. Each time: nothing is lost, nothing is fetched twice, no file of anybody else is touched, every order
ends, every video has its subtitles in the end, and what arrtery says meanwhile is so. test_dying.py has what happens to
arrtery itself."""
import os
import sqlite3
import time
import unittest

from test_dying import Dying


class Disasters(Dying):
    texts = ("en",)

    def ask(self, key, n=1, **more):
        id = self.ask_for(key, **more)
        self.asked.append((id, n))
        return id

    def said(self, id, which=""):
        return self.units(id)[which]["said"] or ""

    def client(self, **change):
        return self.world("sab", **change)

    def waiting(self):
        """What the client has not finished."""
        return self.client()["queue"]

    def finished(self):
        return [x for x in self.client()["history"] if x["status"] == "Completed"]

    def at_the_client(self, n, wait=30):
        self.eventually(lambda: len(self.waiting()) == n, wait=wait, what="{} downloads at the client".format(n))

    def away(self, folder):
        """The disk is unplugged. What it was mounted on is an empty folder like any other."""
        os.rename(folder, folder + ".away")
        os.makedirs(folder)

    def back(self, folder):
        self.assertEqual(os.listdir(folder), [], "something was put where the disk should be")
        os.rmdir(folder)
        os.rename(folder + ".away", folder)

    def small_episodes(self, n):
        """Such as can be copied on any machine."""
        self.api("PUT", "/api/quality", {"tv": {"look": "720p", "size": "small"}, "films": {"look": "1080p", "size": "standard"}})
        for i in range(1, n + 1):
            self.world("posts/new", title="kettle-and-co", name="Kettle.and.Co.S01E{:02d}.720p.WEB-DL.H.264-SMALL".format(i), group="SMALL", units=["kettle-and-co/s01e{:02d}".format(i)], look=720, bytes=230_000_000)
        for p in self.world("posts?title=kettle-and-co"):
            if "SMALL" not in p["name"]:
                self.world("posts/" + p["id"], trouble="dead")
        id = self.ask("kettle-and-co", n, want="none")
        self.eventually(lambda: self.units(id))
        for i in range(1, n + 1):
            self.api("POST", "/api/titles/{}/want".format(id), {"want": "unit", "unit": self.units(id)["1x{:02d}".format(i)]["id"]})
        return id


class TheClient(Disasters):
    service = "sabnzbd"
    believed = 30           # so many seconds until it is sure that something is gone

    def test_it_comes_back_and_knows_of_nothing(self):
        self.client(seconds=100_000)
        a, b = self.ask("copperwing"), self.ask("slow-thunder")
        self.at_the_client(2)
        self.eventually(lambda: all(self.units(x)[""]["status"] in ("fetching", "ordered") and "in line" not in self.said(x) for x in (a, b)))
        self.client(forget=True)
        q = self.eventually(lambda: (lambda q: [(x["kind"], x["count"]) for x in q] == [("downloads", 2)] and q)(self.api("GET", "/api/questions")["questions"]), wait=self.believed)
        self.assertIn("vanished", self.said(a))
        # A restart does not forget the question, and nobody answers it by themselves.
        self.server.restart()
        self.world("clock", advance="3d")
        time.sleep(2)
        self.assertEqual(self.waiting(), [])
        self.assertEqual([x["id"] for x in self.api("GET", "/api/questions")["questions"]], [q[0]["id"]])
        self.client(seconds=4)
        self.api("POST", "/api/questions/" + q[0]["id"], {"removed": False})
        self.arrive(40)
        self.assertEqual(sorted(self.parcels().values()), [2, 2], "once, and once more because the owner said so")
        self.assertEqual(self.orders()["now"], [])
        self.assertEqual(self.api("GET", "/api/questions")["questions"], [])

    def test_it_comes_back_without_the_only_one_it_had(self):
        """One alone is mostly removed by somebody. But not while the client itself was gone."""
        self.client(seconds=100_000)
        a = self.ask("copperwing")
        self.at_the_client(1)
        self.eventually(lambda: self.units(a)[""]["status"] == "fetching")
        self.world("trouble", service=self.service, how="away")
        self.eventually(lambda: any(c["snag"] for c in self.api("GET", "/api/health")["connections"] if c["part"] == self.service))
        self.client(forget=True)
        self.world("trouble", method="DELETE")
        q = self.eventually(lambda: self.api("GET", "/api/questions")["questions"], wait=self.believed)
        self.assertEqual((q[0]["kind"], q[0]["count"]), ("downloads", 1))
        self.assertIn("nothing left in it", q[0]["said"])
        self.client(seconds=2)
        self.never(lambda: self.waiting(), wait=2, what="nothing is fetched before somebody says so")
        self.api("POST", "/api/questions/" + q[0]["id"], {"removed": False})
        self.arrive(40)
        self.assertEqual(list(self.parcels().values()), [2])

    def test_its_disk_goes_away_with_a_finished_film_on_it(self):
        self.client(seconds=20)
        a = self.ask("copperwing")
        self.at_the_client(1)
        self.server.kill()
        self.eventually(lambda: self.finished(), wait=30)
        self.away(self.complete)
        self.server.restart()
        self.eventually(lambda: "check that the disk is there" in self.said(a), wait=20)
        for _ in range(3):
            self.world("clock", advance="2h")
            time.sleep(1)
        u = self.units(a)[""]
        self.assertIn(u["status"], ("fetching", "filing"), u)
        self.assertTrue(self.orders()["now"][0]["said"])
        self.assertFalse([n for n in self.news() if "came to nothing" in n])
        self.back(self.complete)
        self.well()

    def test_its_disk_is_full_and_somebody_else_pauses_it(self):
        self.world("sab", seconds=20)
        a = self.ask("copperwing")
        self.at_the_client(1)
        self.world("sab", full=True)
        self.assertIn("full", self.eventually(lambda: "full" in self.said(a).lower() and self.said(a), wait=20).lower())
        self.world("clock", advance="2d")
        time.sleep(1)
        self.world("sab", full=False, paused=True)
        self.assertIn("tell it to go on", self.eventually(lambda: "room again" in self.said(a) and self.said(a), wait=20))
        self.world("clock", advance="2d")
        time.sleep(1)
        self.world("sab", paused=False)
        self.well()


class TheSharingClient(TheClient):
    """The same with torrents, which stay at the client for as long as they are shared."""
    service = "qbittorrent"
    believed = 90           # it may be reading its list still, and gets a minute for that
    sites, grabbers = ("torznab",), ("qbittorrent",)

    def setUp(self):
        super().setUp()
        self.complete = os.path.join(self.world.home, "torrents", "qbittorrent")

    def client(self, **change):
        return self.world("qbittorrent", **change)

    def waiting(self):
        return [t for t in self.torrents() if not t["done"]]

    def finished(self):
        return [t for t in self.torrents() if t["done"]]

    def test_its_disk_is_full_and_somebody_else_pauses_it(self):
        self.client(seconds=20)
        a = self.ask("copperwing")
        self.at_the_client(1)
        self.client(full=True)
        self.assertIn("full", self.eventually(lambda: "full" in self.said(a).lower() and self.said(a), wait=20).lower())
        self.world("clock", advance="2d")
        time.sleep(1)
        self.client(full=False)
        self.well()


class TheLibrary(Disasters):
    def test_its_disk_goes_away_in_the_middle_of_a_copy(self):
        self.always = ["apart", "slow 2500"]
        self.server.pull(*self.always)
        id = self.small_episodes(2)
        self.eventually(lambda: "during disk.copy" in self.server.passed() or os.path.exists(self.tv) and any(f.endswith(".part") for _, _, fs in os.walk(self.tv) for f in fs), wait=40, every=0.05, what="a copy to begin")
        self.away(self.tv)
        # The next copy takes no time, and begins before anybody has had a look at the folder.
        self.server.pull("apart")
        self.assertIn("not the disk with your shows", self.eventually(lambda: "not the disk" in " ".join(u["said"] or "" for u in self.units(id).values()) and " ".join(u["said"] or "" for u in self.units(id).values()), wait=40))
        self.assertEqual(self.on_disk(self.tv), [])
        self.world("clock", advance="1d")
        time.sleep(1.5)
        self.assertFalse([n for n in self.news() if "came to nothing" in n])
        self.back(self.tv)
        self.well()

    def test_an_empty_folder_is_mounted_in_place_of_a_whole_library(self):
        for key in ("copperwing", "slow-thunder", "marrow-and-tin"):
            self.ask(key)
        self.arrive(60)
        given = self.parcels()
        self.away(self.films)
        self.eventually(lambda: self.api("GET", "/api/folders")["films"]["there"] is False, wait=30)
        new = self.ask_for("two-moons")
        for _ in range(4):
            self.world("clock", advance="1d")
            self.api("POST", "/api/recognition", {"do": "go"})
            time.sleep(1)
        # Nothing is taken for deleted, nothing is fetched again, and nobody is asked about it.
        self.assertEqual({self.units(id)[""]["status"] for id, _ in self.asked} - {"here", "suspect"}, set())
        self.assertEqual(self.parcels(), given)
        self.assertEqual(self.api("GET", "/api/questions")["questions"], [])
        self.assertIn("not there", self.said(new))
        self.back(self.films)
        self.asked.append((new, 1))
        self.well()

    def test_a_disk_that_is_full_is_said_before_anything_is_fetched_and_during_a_copy(self):
        self.server.env["ARRTERY_ROOM"] = "53"
        self.server.restart()
        a = self.ask("copperwing")
        said = self.eventually(lambda: "arrtery leaves 50 GB of it alone" in self.said(a) and self.said(a), wait=30)
        self.assertIn("The disk with your films has 53 GB free.", said)
        self.assertEqual(self.parcels(), {})
        self.world("clock", advance="1d")
        time.sleep(1)
        # What the owner picks is refused in the same words, at once.
        unit = self.units(a)[""]["id"]
        offers = self.eventually(lambda: (lambda o: not o["looking"] and o["offers"])(self.api("GET", "/api/units/{}/offers".format(unit))))
        refused = self.api("POST", "/api/orders", {"unit": unit, "offer": offers[0]["id"]}, status=422)["error"]
        self.assertEqual(refused["code"], "no_room")
        self.assertIn("This one takes", refused["said"])
        self.assertEqual(self.parcels(), {})
        # Somebody makes room. Then a copy finds no more all the same: somebody else was faster.
        self.server.env["ARRTERY_ROOM"] = "900"
        self.server.pull("apart", "full")
        self.server.restart()
        id = self.small_episodes(1)
        self.world("clock", advance="20m")
        self.assertIn("full", self.eventually(lambda: "full" in self.said(id, "1x01") and self.said(id, "1x01"), wait=60))
        self.assertEqual([f for f in self.ours(self.tv)], [])
        self.server.pull()
        self.well()


class TheRest(Disasters):
    def test_the_clock_jumps(self):
        # A download so slow that nobody sees it move.
        self.world("sab", seconds=10**12)
        a = self.ask("copperwing")
        self.at_the_client(1)
        time.sleep(1.5)
        # Somebody sets it three weeks ahead. It did not stand still for three weeks, and gets no rival.
        self.world("clock", jump="21d")
        time.sleep(3)
        self.assertEqual([o["title"]["id"] for o in self.orders()["now"]], [a])
        # What is asked for now, and could not be looked for yet, is asked for "in three weeks" once it is set right again.
        self.world("trouble", service="newznab", how="away")
        self.ask("slow-thunder")
        time.sleep(1.5)
        self.server.restart()
        self.world("clock", jump="-21d")
        time.sleep(1.5)
        self.world("trouble", method="DELETE")
        self.world("clock", advance="5m")
        # And a small board that begins its day in 1970 hears after a while what time it is.
        now = self.world("clock")["now"]
        self.server.kill()
        self.world("clock", jump=86_400 - now)
        self.server.restart()
        time.sleep(1.5)
        self.assertEqual(self.api("GET", "/api/titles/{}".format(a))["title"], "Copperwing")
        self.world("clock", jump=now - 86_400)
        self.ask("marrow-and-tin")
        self.world("sab", seconds=4)
        self.well()

    def test_the_site_is_down_for_a_day(self):
        self.world("trouble", service="newznab", how="away")
        a = self.ask("copperwing")
        self.assertIn("Nobody can be asked right now", self.eventually(lambda: "Nobody can be asked" in self.said(a) and self.said(a), wait=30))
        for _ in range(4):
            self.world("clock", advance="6h")
            time.sleep(1)
        # It is not asked every second for that, and nobody is told that there is nothing.
        self.assertLess(len(self.world.asked("newznab")), 60)
        self.assertNotIn("Nobody has it", self.said(a))
        self.server.restart()
        self.world("trouble", method="DELETE")
        self.world("clock", advance="1h")
        self.well()

    def test_the_media_server_is_gone_from_the_beginning(self):
        self.world("library", films=self.films, tv=self.tv)
        self.world("trouble", service="plex", how="away")
        s = self.world.key("plex")
        plex = self.api("POST", "/api/connections", {"part": "plex", "settings": {"address": s["address"], "token": s["token"]}})["id"]
        # It was never there yet, and arrtery ends before it could be asked at all. That it is to be told is written down.
        self.server.kill()
        with sqlite3.connect("file:{}/arrtery.db?mode=ro".format(self.server.home), uri=True) as db:
            self.assertEqual(db.execute("SELECT connection FROM server_state").fetchall(), [(plex,)])
        db.close()
        self.server.restart()
        a = self.ask("copperwing")
        self.arrive()
        self.server.restart()
        self.world("clock", advance="5h")
        snag = self.eventually(lambda: next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == plex)["snag"])
        self.assertEqual(snag["cause"], "offline")
        self.assertEqual(self.units(a)[""]["status"], "here")
        self.world("trouble", method="DELETE")
        self.eventually(lambda: any("Copperwing" in f["path"] and f["path"].endswith(".mkv") for f in self.world("library")["plex"]["files"]), wait=40, what="the media server to have the film")
        self.eventually(lambda: next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == plex)["snag"] is None)
        self.well()


del Dying, Disasters
if __name__ == "__main__":
    unittest.main()
