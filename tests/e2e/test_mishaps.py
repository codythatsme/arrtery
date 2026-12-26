"""Fetching while arrtery is killed, while others use the same client, and while things vanish. And what all of it says to the app."""
import json
import os
import time
import unittest
import urllib.parse

import test_connections
from clients import a_program
from harness import ROOT, Client, call, with_real
from test_fetching import Fetching


class Killed(Fetching):
    def added(self):
        """The posts that were handed to the client, each as often as that happened."""
        return sorted(post.split(".[")[0] for post, times in self.usenet.given().items() for _ in range(times))

    def test_at_the_worst_moments_nothing_is_lost_or_fetched_twice(self):
        for service, what, when in [("newznab", "t=get", "after")] + self.usenet.worst:
            with self.subTest(service=service, what=what, when=when):
                key = {"after": "copperwing", "before": "slow-thunder", "sent": "seven-umbrellas"}[when] if service == self.usenet.service else "button-museum"
                before = len(self.added())
                self.server.die_when(service, what, when)
                id = self.ask_for(key)
                self.server.wait_dead()
                self.server.restart()
                self.ready(id)
                new = len(self.added()) - before
                self.assertLessEqual(new, 1 if when != "before" else 2, self.added())
        self.assertEqual(len(self.on_disk(self.films)), 4)
        self.eventually(lambda: self.on_disk(self.usenet.folder) == [], what="what came along to be tidied up")

    def test_again_and_again_while_a_season_comes_in(self):
        self.usenet.set(seconds=2)
        id = self.ask_for("moth-department", want="season", season=2)
        film = self.ask_for("copperwing")
        self.eventually(lambda: self.units(id) and self.one(film)["about"])
        for i in range(14):
            time.sleep(0.8)
            # Now and then it is asked nicely, and ends well in the middle of everything.
            self.server.restart(gently=i % 4 == 3)
        self.eventually(lambda: len([u for u in self.units(id).values() if u["status"] == "here"]) == 8, wait=60)
        self.ready(film)
        self.assertEqual((len(self.on_disk(self.tv)), len(self.on_disk(self.films))), (8, 1))
        self.assertEqual(self.added(), sorted(set(self.added())))
        self.eventually(lambda: self.on_disk(self.usenet.folder) == [])


class Theirs(Fetching):
    """What the client has besides our orders, and what it loses."""
    def by_hand(self, name, **more):
        """Somebody adds a download to the client themselves."""
        p = self.world("posts/new", **dict(dict(name=name, title="copperwing", group="THEIRS", bytes=6000000000, posted="2026-06-01"), **more))
        c = self.world.key("sabnzbd")
        site = self.world.key("newznab")
        listed = call(self.world.port, "GET", "/newznab/api?" + urllib.parse.urlencode({"t": "search", "q": name, "apikey": site["key"]})).body.decode()
        link = listed.split("<link>")[-1].split("</link>")[0].replace("&amp;", "&")
        a = call(self.world.port, "POST", "/sabnzbd/api", urllib.parse.urlencode({"mode": "addurl", "output": "json", "apikey": c["key"], "name": link, "nzbname": name}).encode(), {"Content-Type": "application/x-www-form-urlencoded"})
        self.assertTrue(a.json["status"], a)
        return p

    def strays(self):
        return self.api("GET", "/api/strays")["strays"]

    @a_program
    def test_a_key_that_may_only_look_hears_no_path_in_what_is_said_of_trouble(self):
        """The downloader names a folder that is not here. The owner has to read which, and a screen on the wall has not."""
        self.world("sab", downloads_as="/srv/My Downloads")
        id = self.ask_for("copperwing")
        said = self.eventually(lambda: (lambda o: o and o[0]["snag"] and "/srv/My Downloads/complete" in o[0]["snag"]["said"] and o[0]["snag"]["said"])(self.orders()["now"]), wait=60, what="a word about the folder")
        wall = Client(self.server)
        wall.key = self.api("POST", "/api/keys", {"name": "Hallway", "read_only": True})["key"]
        for path in ("orders", "titles", "titles/{}".format(id), "news", "health", "overview"):
            with self.subTest(path):
                heard = wall.ask("GET", "/api/" + path).body.decode()
                self.assertNotIn("/srv", heard)
                self.assertNotIn("My Downloads", heard)
        self.assertEqual(wall("GET", "/api/orders")["now"][0]["snag"]["said"], said.replace("/srv/My Downloads/", "").replace("/downloads/", ""))
        self.assertTrue(wall("GET", "/api/titles")["titles"][0]["poster"].startswith("/api/posters/"))

    @a_program
    def test_what_nobody_ordered_can_be_filed_or_forgotten(self):
        self.by_hand("Copperwing.2025.1080p.WEB-DL.H.264-THEIRS")
        self.by_hand("Slow.Thunder.2013.1080p.WEB-DL.H.264-THEIRS", title="slow-thunder")
        id = self.ask_for("copperwing", want="none")
        self.eventually(lambda: self.one(id)["about"])
        s = self.eventually(lambda: len(self.strays()) == 2 and self.strays(), wait=40)
        ours = next(x for x in s if "Copperwing" in x["name"])
        other = next(x for x in s if "Slow" in x["name"])
        self.assertEqual((ours["title"]["id"], other["title"], ours["grabber"]), (id, None, "SABnzbd"))
        self.assertEqual(self.api.ask("POST", "/api/strays/" + other["id"], {"do": "file"}).status, 422)
        self.api("POST", "/api/strays/" + other["id"], {"do": "forget"})
        self.api("POST", "/api/strays/" + ours["id"], {"do": "file"})
        self.assertEqual(self.ready(id)["file"]["look"], "1080p")
        self.assertEqual(self.strays(), [])
        # It was copied. What is theirs stays where it is.
        self.assertEqual(len([f for f in self.on_disk(self.usenet.folder) if f.endswith(".mkv")]), 2)
        self.assertEqual(len(self.usenet.history()), 2)
        self.server.restart()
        self.never(self.strays, wait=3)
        self.assertEqual(self.api.ask("POST", "/api/strays/" + ours["id"], {"do": "file"}).status, 404)

    @a_program
    def test_what_has_no_name_is_given_one(self):
        """Somebody fetched these by hand, and called them anything."""
        self.usenet.set(seconds=1)
        self.by_hand("holiday video final", title="slow-thunder")
        self.by_hand("Kettle.Things.720p", title="kettle-and-co", units=["kettle-and-co/s02e03"], bytes=700000000)
        s = self.eventually(lambda: len(self.strays()) == 2 and self.strays(), wait=40)
        film, show = (next(x for x in s if w in x["name"]) for w in ("holiday", "Kettle"))
        self.assertEqual((film["can_file"], film["title"], show["guess"]), (False, None, "Kettle Things"))
        # arrtery has neither of them. The app takes them in without wanting any of it.
        a, b = self.ask_for("slow-thunder", want="none"), self.ask_for("kettle-and-co", want="none")
        self.eventually(lambda: self.units(b).get("2x03"))
        self.assertEqual(self.api.ask("POST", "/api/strays/" + film["id"], {"do": "file", "units": [999999]}).status, 400)
        self.api("POST", "/api/strays/" + film["id"], {"do": "file", "units": [self.units(a)[""]["id"]]})
        self.api("POST", "/api/strays/" + show["id"], {"do": "file", "units": [self.units(b)["2x03"]["id"]]})
        self.ready(a)
        self.ready(b, "2x03")
        self.assertEqual(self.on_disk(self.films), ["Slow Thunder (2013)/Slow Thunder (2013) - 1080p.mkv"])
        self.assertEqual(len(self.on_disk(self.tv)), 1)
        self.never(lambda: self.orders()["now"] or self.strays(), wait=3)

    @a_program
    def test_everything_gone_at_once_is_a_question(self):
        self.usenet.set(seconds=600)
        a, b = self.ask_for("copperwing"), self.ask_for("slow-thunder")
        self.eventually(lambda: len(self.usenet.queue()) == 2)
        c = self.world.key("sabnzbd")
        call(self.world.port, "POST", "/sabnzbd/api", urllib.parse.urlencode({"mode": "queue", "name": "delete", "value": "all", "output": "json", "apikey": c["key"]}).encode(), {"Content-Type": "application/x-www-form-urlencoded"})
        # They are missed one after the other, and asked about as one.
        q = self.eventually(lambda: [x for x in self.api("GET", "/api/questions")["questions"] if x["count"] == 2], wait=60)
        self.assertEqual([(x["kind"], x["count"], x["name"]) for x in q], [("downloads", 2, "SABnzbd")])
        self.assertIn("vanished", self.units(a)[""]["said"])
        self.assertEqual(self.usenet.queue(), [], "nothing is fetched in their place before somebody says so")
        self.usenet.set(seconds=1)
        self.api("POST", "/api/questions/" + q[0]["id"], {"removed": False})
        self.ready(a)
        self.ready(b)
        self.assertEqual(self.api("GET", "/api/questions")["questions"], [])

    def test_videos_gone_at_once_are_one_too(self):
        self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder", "seven-umbrellas", "gravelmouth"], kind="film")
        self.api("POST", "/api/recognition", {"do": "go"})
        self.settled()
        for f in self.on_disk(self.films)[:2]:
            os.remove(os.path.join(self.films, f))
        for _ in range(6):
            self.world("clock", advance="1d")
            self.api("POST", "/api/recognition", {"do": "go"})
            time.sleep(1.5)
        q = self.eventually(lambda: [x for x in self.api("GET", "/api/questions")["questions"] if x["kind"] == "files"], wait=30)
        self.assertEqual((q[0]["count"], len(q[0]["files"])), (2, 2))
        self.assertFalse(self.orders()["now"])
        self.api("POST", "/api/questions/" + q[0]["id"], {"removed": True})
        self.assertEqual(self.api("GET", "/api/questions")["questions"], [])
        self.assertEqual(self.api.ask("POST", "/api/questions/" + q[0]["id"], {"removed": True}).status, 404)

    def test_a_client_that_is_disconnected_leaves_nothing_hanging(self):
        self.usenet.set(seconds=600)
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.units(id)[""]["status"] == "fetching")
        self.api("DELETE", "/api/connections/{}".format(self.ids["sabnzbd"]))
        self.eventually(lambda: self.orders()["now"] == [])
        self.assertIn("Connect a downloader", self.eventually(lambda: self.units(id)[""]["status"] == "wanted" and self.units(id)[""]["said"]))
        self.usenet.set(seconds=1)
        self.connect("sabnzbd", "sabnzbd")
        self.ready(id)


class Contract(Theirs):
    """Everything about looking and fetching answers with the names and kinds of its example in contract/."""
    fits = test_connections.Contract.fits
    test_what_nobody_ordered_can_be_filed_or_forgotten = test_everything_gone_at_once_is_a_question = None
    test_videos_gone_at_once_are_one_too = test_a_client_that_is_disconnected_leaves_nothing_hanging = test_what_has_no_name_is_given_one = test_a_key_that_may_only_look_hears_no_path_in_what_is_said_of_trouble = None

    @a_program
    def test_every_answer_fits_its_example(self):
        example = lambda name: json.loads((ROOT / "contract" / name).read_text())
        # Something to say for every address: a locked upload, one that is on its way, one that nobody has, a season with a
        # riddle, a stray and a better copy.
        for t in ("gravelmouth", "halvorsens-hage"):
            self.world("posts", title=t, trouble="dead")
        # Were a third one dead as well it would be a bad day, and nobody would try the rest of them for half an hour.
        self.world("posts", title="slow-thunder", sites=[])
        for p in self.world("posts?title=slow-thunder&group=HARBR"):
            self.world("posts/" + p["id"], sites=["newznab"], trouble="locked", password="sesame")
        units = ["halvorsens-hage/s01e{:02d}".format(i) for i in range(1, 7)]
        self.world("posts/new", title="halvorsens-hage", name="Halvorsens.Hage.S01.NORWEGIAN.1080p.WEB.H264-RIDDLE", group="MOSSY", units=units, bytes=14000000000, posted="2024-01-01")
        self.by_hand("Copperwing.2025.2160p.WEB-DL.H.265-THEIRS")
        film = self.ask_for("copperwing")
        have = self.ready(film)
        name = self.eventually(lambda: [x["name"] for x in self.api("GET", "/api/units/{}/offers".format(have["id"]))["offers"] if x["verdict"] == "here"])[0]
        self.world("posts/new", name=name.replace(".1080p", ".REPACK2.1080p"), title="copperwing", group=name.split("-")[-1], bytes=6000000000)
        self.world("clock", advance="4h")
        lost, show = self.ask_for("gravelmouth"), self.ask_for("halvorsens-hage")
        self.ask_for("slow-thunder")
        questions = self.eventually(lambda: len({q["kind"] for q in self.api("GET", "/api/questions")["questions"]}) == 2 and self.api("GET", "/api/questions")["questions"], wait=60)
        strays = self.eventually(lambda: self.api("GET", "/api/strays")["strays"])
        suggested = self.eventually(lambda: self.api("GET", "/api/suggestions")["suggestions"])
        # Every upload of one of them is dead, and each has its turn.
        self.eventually(lambda: "Looking for it now" not in self.units(lost)[""]["said"] and self.units(lost)[""]["status"] == "wanted", wait=90, every=0.3)
        self.usenet.set(seconds=600)
        coming = self.ask_for("button-museum")
        orders = self.eventually(lambda: any(o["title"]["id"] == coming for o in self.orders()["now"]) and any(o["got"] for o in self.orders()["now"]) and self.orders()["next"] and self.orders(), wait=60)
        self.assertTrue([n for n in orders["next"] if n["title"]["id"] == lost])
        kinds = {q["kind"]: q for q in questions}
        real = {"/units/3100/": "/units/{}/".format(have["id"]), "/units/1213/": "/units/{}/".format(have["id"]), "3-SABnzbd_nzo_d4e5f6": strays[0]["id"], "3-SABnzbd_nzo_g7h8i9": strays[0]["id"], "/suggestions/4": "/suggestions/{}".format(suggested[0]["id"]),
                "/titles/31/want": "/titles/{}/want".format(film), "p41": kinds["password"]["id"], "e38-f5120": kinds["episode"]["id"], "1215": str(have["id"]), "2705": str(kinds["episode"]["could_be"][0]["unit"]), "o7f3a": next(o["id"] for o in orders["now"] if o["got"])}
        seen = []
        rows = [r for r in example("index.json") if r["ask"].split(" ")[1].startswith(("/api/orders", "/api/units", "/api/questions", "/api/strays", "/api/suggestions")) or "early" in (r.get("body") or {})]
        # What only asks goes first: the others change what there is to say. Choosing a copy settles what was suggested.
        for row in sorted(rows, key=lambda r: (not r["ask"].startswith("GET"), "/suggestions" not in r["ask"])):
            method, path = row["ask"].split(" ")
            if path in ("/api/questions/d3", "/api/questions/n7", "/api/questions/w22", "/api/questions/bfilms") or "/subtitles" in path:
                # test_everything_gone_at_once_is_a_question, test_a_namesake_is_asked_about_once, test_forty_fakes_are_not_fetched_one_after_the_other,
                # test_a_drawer_that_cannot_be_read_may_hold_whatever_somebody_asks_for, and test_subtitles.py
                continue
            body = json.dumps(row.get("body"))
            path, body = with_real(path, real), with_real(body, real)
            body = json.loads(body)
            if row["ask"] == "POST /api/orders":
                o = self.eventually(lambda: [x for x in self.api("GET", "/api/units/{}/offers".format(have["id"]))["offers"] if x["verdict"] == "no"])
                body = {"unit": have["id"], "offer": o[0]["id"]}
            with self.subTest(row["ask"], when=row.get("when")):
                a = self.api.ask(method, path, body)
                if "strays" in path and method == "POST":
                    self.assertIn(a.status, (200, 404, 409), a)     # there is one, and it is here already
                    continue
                self.assertEqual(a.status, 200, a)
                self.fits(a.json, example(row["answer"]), row["ask"])
                if method == "GET":
                    self.assertTrue(any(v for v in a.json.values() if isinstance(v, list)), "nothing to compare: {}".format(a))
                seen.append(path)
        self.assertGreater(len(seen), 10)


if __name__ == "__main__":
    unittest.main()
