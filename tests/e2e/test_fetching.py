"""From asking for something to a file in its place: found, ordered, fetched, checked and filed, against the pretend world."""
import json
import os
import time
import unittest
import urllib.parse

import test_connections
from harness import ROOT, call
from test_recognition import Library


class Fetching(Library):
    """A household with folders, one site and one client, and nothing in them. The client needs a second for a download."""
    seconds = 1
    sites = ("newznab",)

    def setUp(self):
        super().setUp()
        self.world("sab", seconds=self.seconds)
        self.choose()
        self.ids = {}
        for s in self.sites:
            self.ids[s] = self.connect("newznab", s)
        self.ids["sabnzbd"] = self.connect("sabnzbd", "sabnzbd")

    def connect(self, part, service):
        s = self.world.key(service)
        return self.api("POST", "/api/connections", {"part": part, "settings": {"address": s["address"], "key": s["key"]}})["id"]

    def named(self, key):
        """What the world knows about a title."""
        return self.world("titles/" + key)

    def ask_for(self, key, want="all", **more):
        """Asks for a title of the world, as the app does once it is found. Answers our id."""
        t = self.named(key)
        by = "tmdb" if t["kind"] == "film" else "tvmaze"
        return self.api("POST", "/api/titles", dict({"kind": t["kind"], "ids": [{"key": by, "value": str(t[by])}], "want": want}, **more))["id"]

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
            self.fail("{} is not here after {} seconds. It is {}: {}\n{}\n{}".format(which or "it", wait, last.get("status"), last.get("said"), self.orders(), "\n".join(self.news())))

    def orders(self):
        return self.api("GET", "/api/orders")

    def news(self):
        return [n["said"] for n in self.api("GET", "/api/news")["news"]]

    def on_disk(self, folder):
        return sorted(os.path.relpath(os.path.join(d, f), folder) for d, _, files in os.walk(folder) for f in files if not f.startswith("."))

    def grabbed(self):
        """What was handed to the client, by the name of the post."""
        return [r for r in self.world.asked("sabnzbd", "") if "addfile" in str(r)]


class Films(Fetching):
    def test_a_film_is_found_fetched_and_filed(self):
        id = self.ask_for("copperwing")
        seen = {}

        def look():
            o = self.orders()
            for x in o["now"]:
                seen.setdefault(x["status"], x)
            return self.units(id).get("", {}).get("status") == "here"
        self.eventually(look, wait=60, every=0.1)
        u = self.units(id)[""]
        self.assertEqual((u["file"]["look"], u["said"]), ("1080p", None))
        self.assertEqual(self.on_disk(self.films), ["Copperwing (2025)/Copperwing (2025) - 1080p.mkv"])
        self.assertEqual(self.one(id)["status"], "here")
        self.assertIn("fetching", seen)
        o = seen["fetching"]
        self.assertEqual((o["title"]["title"], o["label"], o["grabber"], o["said"], o["snag"]), ("Copperwing", None, "SABnzbd", "Downloading", None))
        self.assertEqual(self.orders(), {"now": [], "next": []})
        # Nothing is left behind, neither at the client nor in its folder.
        self.assertEqual(self.on_disk(os.path.join(self.world.home, "downloads", "complete")), [])
        self.eventually(lambda: not self.world("sab")["history"] and not self.world("sab")["queue"])
        self.no_strangers()

    def test_it_is_looked_for_within_a_second_or_two(self):
        self.eventually(lambda: self.api("GET", "/api/health") and self.world.asked("newznab", "t=search") or self.world.asked("newznab"))
        since = self.world.asked()[-1]["n"]
        began = self.world.asked()[-1]["at"]
        self.ask_for("copperwing")
        first = self.eventually(lambda: [r for r in self.world.asked("newznab", since=since)], every=0.05)[0]
        self.assertLess(first["at"] - began, 3)

    def test_an_upload_that_is_gone_is_followed_by_the_next(self):
        self.world("posts", title="copperwing", group="HARBR", trouble="dead")
        id = self.ask_for("copperwing")
        self.ready(id)
        self.assertTrue([n for n in self.news() if "gone for good" in n], self.news())

    def test_so_are_a_broken_one_and_one_that_is_not_what_it_says(self):
        """The first is broken, the second a clip of a minute and a half. What is left is good."""
        first = self.world("posts/new", name="Copperwing.2025.1080p.WEB-DL.DDP5.1.H.264-FIRST", title="copperwing", group="FIRST", bytes=5900000000, posted="2026-06-01", trouble="damaged")
        second = self.world("posts/new", name="Copperwing.2025.1080p.WEB-DL.DDP5.1.H.264-SECOND", title="copperwing", group="SECOND", bytes=5800000000, posted="2026-06-01", trouble="fake")
        self.assertTrue(first and second)
        for g in ("HARBR", "MOSSY", "CRUMB", "LANTRN", "KITE"):
            for p in self.world("posts?title=copperwing&group=" + g):
                self.world("posts/" + p["id"], trouble="dead")
        good = self.world("posts/new", name="Copperwing.2025.1080p.WEB-DL.DDP5.1.H.264-THIRD", title="copperwing", group="THIRD", bytes=5000000000, posted="2026-06-01")
        id = self.ask_for("copperwing")
        self.ready(id, wait=90)
        self.assertTrue(good)
        news = "\n".join(self.news())
        for words in ("does not open", "not what it says"):
            self.assertIn(words, news)

    def test_one_that_is_out_in_cinemas_only_is_not_looked_for(self):
        id = self.ask_for("tomorrows-bread")
        u = self.eventually(lambda: self.one(id)["about"] and self.units(id)[""])
        self.assertEqual(u["status"], "not_out")
        self.never(lambda: self.orders()["now"] or self.orders()["next"], wait=3)
        self.assertFalse([r for r in self.world.asked("newznab") if "read" in str(r).lower() and "tomorrow" in str(r).lower()])
        # Unless its owner says so. A recording from a cinema will not do even then.
        self.world("posts/new", name="Tomorrows.Bread.2026.1080p.WEB-DL.DDP5.1.H.264-EARLY", title="tomorrows-bread", group="EARLY", bytes=5600000000)
        self.api("POST", "/api/titles/{}/want".format(id), {"want": "all", "early": True})
        self.ready(id)
        self.assertEqual(len(self.on_disk(self.films)), 1)
        self.assertEqual(self.units(id)[""]["file"]["look"], "1080p")

    def test_nine_days_later_it_is(self):
        id = self.ask_for("tomorrows-bread")
        self.eventually(lambda: self.one(id)["about"])
        self.world("clock", advance="10d")
        self.ready(id)

    def test_a_locked_one_waits_for_its_password_while_another_is_tried(self):
        for p in self.world("posts?title=copperwing"):
            self.world("posts/" + p["id"], trouble="dead" if p["group"] != "HARBR" else "locked", password="sesame")
        id = self.ask_for("copperwing")
        q = self.eventually(lambda: [q for q in self.api("GET", "/api/questions")["questions"] if q["kind"] == "password"], wait=30)[0]
        self.assertEqual(q["title"]["id"], id)
        self.assertIn("password", self.units(id)[""]["said"].lower() + self.orders()["now"][0]["said"].lower())
        self.api("POST", "/api/questions/" + q["id"], {"password": "wrong"})
        self.eventually(lambda: self.api("GET", "/api/questions")["questions"] == [], every=0.02)
        self.eventually(lambda: self.api("GET", "/api/questions")["questions"], what="it to be asked again")
        self.api("POST", "/api/questions/" + q["id"], {"password": "sesame"})
        self.ready(id)
        self.eventually(lambda: self.api("GET", "/api/questions")["questions"] == [])

    def test_a_paused_client_is_no_fault_of_anybody(self):
        self.world("sab", paused=True)
        id = self.ask_for("copperwing")
        o = self.eventually(lambda: self.orders()["now"])[0]
        self.assertEqual(o["status"], "ordered")
        self.assertEqual(self.eventually(lambda: self.orders()["now"][0]["snag"])["cause"], "paused")
        self.assertIn("paused", self.units(id)[""]["said"])
        self.assertIn("paused", self.one(id)["said"])
        self.world("clock", advance="3d")
        self.never(lambda: "set aside" in " ".join(self.news()), wait=3)
        self.world("sab", paused=False)
        self.ready(id)

    def test_a_full_disk_waits_and_loses_nothing(self):
        self.world("sab", full=True)
        id = self.ask_for("copperwing")
        o = self.eventually(lambda: self.orders()["now"] and self.orders()["now"][0]["snag"] and self.orders()["now"][0])
        self.assertEqual(o["snag"]["cause"], "storage")
        self.world("clock", advance="1d")
        self.never(lambda: "set aside" in " ".join(self.news()), wait=2)
        self.world("sab", full=False, paused=False)
        self.ready(id)

    def test_a_key_that_is_refused_half_way(self):
        self.world("sab", seconds=30)
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.units(id)[""]["status"] == "fetching")
        self.world("trouble", service="all", how="refuse")
        health = lambda s: next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == self.ids[s])["snag"]
        self.assertEqual(self.eventually(lambda: health("sabnzbd"))["cause"], "login")
        self.assertIn(self.units(id)[""]["status"], ("fetching", "ordered"))
        self.world("clock", advance="1d")
        self.never(lambda: "set aside" in " ".join(self.news()), wait=2)
        self.world("trouble", method="DELETE")
        self.ready(id)
        self.eventually(lambda: health("sabnzbd") is None)
        self.assertEqual(len(self.orders()["now"]), 0)


    def test_a_disk_that_goes_away_stops_only_what_belongs_on_it(self):
        self.world("sab", seconds=4)
        for f, name in ((self.films, "x.txt"), (self.tv, "x.txt")):
            self.put(f, name, 5)
        film = self.ask_for("copperwing")
        self.eventually(lambda: self.units(film)[""]["status"] == "fetching")
        away = self.films + ".away"
        os.rename(self.films, away)
        os.makedirs(self.films)
        self.world("clock", advance="2m")
        self.eventually(lambda: self.api("GET", "/api/folders")["films"]["there"] is False)
        # What was on its way is finished and waits. Nothing new is fetched for that disk, and all goes on for the other.
        other = self.ask_for("slow-thunder")
        show = self.ask_for("eleven-doors-down", want="season", season=1)
        self.eventually(lambda: len([u for u in self.units(show).values() if u["status"] == "here"]) == 6, wait=60)
        self.assertIn("not there", self.eventually(lambda: self.units(film)[""]["status"] == "filing" and self.units(film)[""]["said"]))
        self.assertIn("not there", self.units(other)[""]["said"])
        self.assertFalse([o for o in self.orders()["now"] if o["title"]["id"] == other])
        self.assertEqual(self.on_disk(self.films), [])
        os.rmdir(self.films)
        os.rename(away, self.films)
        self.world("clock", advance="2m")
        self.ready(film)
        self.ready(other)


class Shows(Fetching):
    def test_a_season_comes_as_one(self):
        id = self.ask_for("moth-department", want="season", season=2)
        self.eventually(lambda: len([u for u in self.units(id).values() if u["status"] == "here"]) == 8, wait=60)
        self.assertEqual({k: u["status"] for k, u in self.units(id).items() if k.startswith("1x")}, {"1x{:02d}".format(i): "unwanted" for i in range(1, 9)})
        files = self.on_disk(self.tv)
        self.assertEqual(len(files), 8)
        self.assertTrue(files[0].startswith("The Moth Department (2025)/Season 02/The Moth Department (2025) - S02E01"), files[0])
        self.assertEqual(len([n for n in self.news() if "were found" in n]), 1, self.news())

    def test_an_episode_on_the_day_it_airs(self):
        id = self.ask_for("tidewater-office", want="new")
        self.eventually(lambda: self.units(id))
        self.assertFalse([u for u in self.units(id).values() if u["status"] == "wanted"])
        self.never(lambda: self.orders()["now"], wait=2)
        coming = [k for k, u in self.units(id).items() if u["status"] == "not_out"][0]
        # It airs in a quarter of an hour and runs for three. The first copy is there soon after, and it is a small one.
        self.world("clock", advance="70m")
        self.eventually(lambda: self.units(id)[coming]["status"] == "wanted")
        u = self.eventually(lambda: "720p" in (self.units(id)[coming]["said"] or "") and self.units(id)[coming])
        self.assertIn("if nothing better comes", u["said"])
        self.world("clock", advance="25m")
        u = self.ready(id, coming)
        self.assertEqual(u["file"]["look"], "1080p")
        self.assertEqual(len(self.on_disk(self.tv)), 1)

    def test_a_whole_show_does_not_flood_the_line_and_something_new_goes_first(self):
        self.world("sab", seconds=600)
        show = self.ask_for("late-with-odalys")
        self.eventually(lambda: len(self.orders()["now"]) >= 6, wait=40)
        self.never(lambda: len(self.orders()["now"]) > 8, wait=5)
        parcels = [r for r in self.world.asked("newznab") if (r.get("query") or {}).get("t") == "get"]
        self.assertLess(len(parcels), 10)
        self.assertGreater(len([u for u in self.units(show).values() if u["status"] == "wanted"]), 10)
        next = self.orders()["next"]
        self.assertTrue(next and "Found" in next[0]["said"], next)
        # Nobody is asked about the rest of it before there is room.
        asked = len(self.world.asked("newznab"))
        self.never(lambda: len(self.world.asked("newznab")) > asked + 1, wait=4)
        # Somebody wants a film tonight.
        film = self.ask_for("copperwing")
        at = self.eventually(lambda: [i for i, o in enumerate(self.orders()["now"]) if o["title"]["id"] == film])[0]
        self.assertLess(at, 8)
        self.world("sab", seconds=0.2)
        self.ready(film)
        self.eventually(lambda: not [u for u in self.units(show).values() if u["status"] in ("wanted", "ordered", "fetching", "filing")], wait=120, every=0.5)



class Unsure(Fetching):
    def only(self, title, *posts):
        """Nothing else was ever posted of this title."""
        for p in self.world("posts?title=" + title):
            self.world("posts/" + p["id"], trouble="dead")
        return [self.world("posts/new", title=title, **p) for p in posts]

    def questions(self, kind="name"):
        return [q for q in self.api("GET", "/api/questions")["questions"] if q["kind"] == kind]

    def test_a_namesake_is_asked_about_once_and_the_answer_is_used_again(self):
        """One group never says which of the two shows it means. When a post is new the day tells; these are from years later."""
        self.only("glass-parish-2021", *[dict(name="The.Glass.Parish.S01E{:02d}.1080p.WEB.H264-VAGUE".format(e), group="VAGUE", units=["glass-parish-2021/s01e{:02d}".format(e)], bytes=2600000000, posted="2026-06-01") for e in range(1, 9)])
        id = self.ask_for("glass-parish-2021", want="season", season=1)
        q = self.eventually(self.questions, wait=60)
        self.assertEqual(len(q), 1, q)
        self.assertEqual((q[0]["title"]["id"], q[0]["name"].split("-")[-1]), (id, "VAGUE"))
        self.assertTrue(q[0]["said"])
        self.assertEqual(len([u for u in self.units(id).values() if u["status"] == "here"]), 0)
        self.assertEqual([x["name"] for x in self.one(id)["unsure"]], [q[0]["name"]])
        self.never(lambda: [o for o in self.orders()["now"] if "VAGUE" in o["name"]], wait=3)
        # One word, and all eight of them come.
        self.api("POST", "/api/questions/" + q[0]["id"], {"units": [q[0]["could_be"][0]["unit"]]})
        self.eventually(lambda: len([u for k, u in self.units(id).items() if k.startswith("1x") and u["status"] == "here"]) == 8, wait=90)
        self.assertEqual(self.questions(), [])
        self.api("POST", "/api/questions/" + q[0]["id"], {"units": [1]}, status=404)

    def test_a_film_of_the_same_name_as_another(self):
        self.only("harbour-nine-2025", dict(name="Harbour.Nine.1080p.WEB-DL.DDP5.1.H.264-VAGUE", group="VAGUE", bytes=6100000000, posted="2026-06-01"), dict(name="Harbour.Nine.1080p.WEB.H264-VAGUE", group="VAGUE", bytes=6000000000, posted="2026-06-02"))
        id = self.ask_for("harbour-nine-2025")
        q = self.eventually(self.questions, wait=40)
        self.assertEqual(len(q), 1, q)
        self.assertEqual(self.units(id)[""]["status"], "wanted")
        self.assertIn("only you can say", self.units(id)[""]["said"])
        # It is the other one. Then nothing is fetched, and nobody is asked again.
        self.api("POST", "/api/titles/{}/match".format(id), {"name": q[0]["name"], "never": True})
        self.never(lambda: self.questions() or self.orders()["now"], wait=4)
        # They changed their mind.
        self.api("POST", "/api/titles/{}/match".format(id), {"name": q[0]["name"], "units": [self.units(id)[""]["id"]]})
        self.ready(id)

    def test_a_video_that_does_not_say_which_episode_it_is(self):
        """A season with one file that is called anything."""
        units = ["halvorsens-hage/s01e{:02d}".format(i) for i in range(1, 7)]
        self.only("halvorsens-hage", dict(name="Halvorsens.Hage.S01.NORWEGIAN.1080p.WEB.H264-RIDDLE", group="MOSSY", units=units, bytes=14000000000, posted="2024-01-01"))
        id = self.ask_for("halvorsens-hage")
        q = self.eventually(lambda: self.questions("episode"), wait=60)
        self.assertTrue(q[0]["name"].endswith(".mkv"))
        self.assertEqual(len(q[0]["could_be"]), 6)
        self.assertEqual(len(q), 6)
        for x, unit in zip(q, [u["unit"] for u in q[0]["could_be"]]):
            self.api("POST", "/api/questions/" + x["id"], {"units": [unit]})
        self.eventually(lambda: len(self.on_disk(self.tv)) == 6, wait=60)
        self.eventually(lambda: self.orders()["now"] == [] and self.questions("episode") == [])


class Two(Fetching):
    """Two sites that have mostly the same."""
    sites = ("newznab", "newznab2")

    def test_the_same_upload_at_two_sites_is_fetched_once(self):
        for p in self.world("posts?title=slow-thunder"):
            self.world("posts/" + p["id"], trouble="dead")
        self.world("posts/new", name="Slow.Thunder.2013.1080p.WEB-DL.DDP5.1.H.264-TWICE", title="slow-thunder", group="TWICE", bytes=6400000000, posted="2026-06-01", trouble="dead")
        id = self.ask_for("slow-thunder")
        self.eventually(lambda: "none of them will do" in (self.units(id)[""]["said"] or ""), wait=60)
        added = [r["body"].split('name="nzbname"')[1][:120].strip() for r in self.world.asked("sabnzbd") if "addfile" in (r.get("body") or "")]
        self.assertEqual(len([a for a in added if "TWICE" in a]), 1, added)
        # Both had it, and both were asked for it: only opened does it show that they are the same.
        self.assertEqual(len([o for o in self.api("GET", "/api/units/{}/offers".format(self.units(id)[""]["id"]))["offers"] if "TWICE" in o["name"] and "tried before" in o["said"]]), 2)

    def test_one_site_that_is_down_keeps_nobody_waiting(self):
        self.world("trouble", service="newznab", how="slow", seconds=25)
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.world.asked("newznab2", "") and self.api("GET", "/api/titles/{}".format(id))["about"])
        self.world("trouble", service="newznab", how="away")
        self.ready(id)


class Counted(Fetching):
    """A site that counts what it is asked."""
    def test_when_the_day_is_used_up_the_rest_comes_tomorrow(self):
        self.world("limits", service="newznab", grabs=1)
        a = self.ask_for("copperwing")
        self.ready(a)
        b = self.ask_for("slow-thunder")
        self.eventually(lambda: self.units(b)[""]["status"] == "wanted" and "Nobody can be asked" in (self.units(b)[""]["said"] or ""))
        asked = len(self.world.asked("newznab"))
        self.never(lambda: len(self.world.asked("newznab")) > asked + 2, wait=4)
        self.world("limits", service="newznab", grabs=100)
        self.world("clock", advance="25h")
        self.ready(b)


class Choosing(Fetching):
    def offers(self, unit):
        def look():
            o = self.api("GET", "/api/units/{}/offers".format(unit))
            return o if not o["looking"] and o["at"] else None
        return self.eventually(look, wait=30)

    def test_the_owner_looks_and_chooses(self):
        id = self.ask_for("copperwing", want="none")
        unit = self.eventually(lambda: self.units(id)[""]["id"])
        self.assertTrue(self.api("GET", "/api/units/{}/offers".format(unit))["looking"])
        o = self.offers(unit)
        self.assertEqual([x["verdict"] for x in o["offers"]].count("best"), 1)
        self.assertEqual(o["offers"][0]["verdict"], "best")
        self.assertTrue(all(x["said"] and x["source"] == "newznab" or x["said"] for x in o["offers"]))
        sharp = next(x for x in o["offers"] if x["look"] == "4k")
        self.assertEqual(sharp["verdict"], "no")
        self.assertIn("4K", sharp["said"])
        # Whatever arrtery thinks of it.
        self.api("POST", "/api/orders", {"unit": unit, "offer": sharp["id"]})
        self.eventually(lambda: [n for n in self.offers(unit)["offers"] if n["verdict"] == "coming"] or self.units(id)[""]["status"] == "here")
        self.assertEqual(self.ready(id)["file"]["look"], "4k")
        self.assertEqual(self.api.ask("POST", "/api/orders", {"unit": unit, "offer": "f1"}).status, 409)
        self.assertEqual(self.api.ask("POST", "/api/orders", {"unit": 999, "offer": "f1"}).status, 404)
        self.assertEqual([x["name"] for x in self.offers(unit)["offers"] if x["verdict"] == "here"], [sharp["name"]])

    def test_another_copy_takes_the_place_of_the_one_there_is(self):
        id = self.ask_for("copperwing")
        u = self.ready(id)
        first = self.on_disk(self.films)
        had = [x["name"] for x in self.offers(u["id"])["offers"] if x["verdict"] == "here"]
        self.assertEqual(len(had), 1)
        self.api("POST", "/api/units/{}/another".format(u["id"]))
        self.assertEqual(self.units(id)[""]["status"], "here", "it stays until there is another")
        self.eventually(lambda: "nother copy" in (self.units(id)[""]["said"] or "") or "better copy" in (self.units(id)[""]["said"] or ""))
        now = self.eventually(lambda: [x["name"] for x in self.api("GET", "/api/units/{}/offers".format(u["id"]))["offers"] if x["verdict"] == "here" and x["name"] not in had], wait=60)
        self.assertEqual(len(now), 1)
        self.eventually(lambda: self.units(id)[""]["said"] is None)
        self.assertEqual(len(self.on_disk(self.films)), 1)
        self.assertEqual(first, self.on_disk(self.films), "it has the same name, and is another file")
        self.never(lambda: self.orders()["now"], wait=3)

    def test_not_this_one_the_next(self):
        self.world("sab", seconds=300)
        id = self.ask_for("copperwing")
        o = self.eventually(lambda: self.orders()["now"])[0]
        self.api("DELETE", "/api/orders/{}?then=next".format(o["id"]))
        two = self.eventually(lambda: [x for x in self.orders()["now"] if x["id"] != o["id"]])[0]
        self.assertNotEqual(o["name"], two["name"])
        self.assertEqual(self.api.ask("DELETE", "/api/orders/{}?then=next".format(o["id"])).status, 404)
        # And now nothing any more.
        self.api("DELETE", "/api/orders/{}?then=stop".format(two["id"]))
        self.never(lambda: self.orders()["now"], wait=3)
        self.assertEqual((self.units(id)[""]["status"], self.units(id)[""]["said"]), ("unwanted", "You let it go."))
        self.eventually(lambda: not self.world("sab")["queue"])
        self.api("POST", "/api/titles/{}/want".format(id), {"want": "all"})
        self.assertEqual(self.eventually(lambda: self.orders()["now"])[0]["title"]["id"], id)


class Better(Fetching):
    def test_a_repair_is_suggested_and_replaces_nothing_unasked(self):
        self.world("posts", title="copperwing", words="repack", trouble="dead")
        id = self.ask_for("copperwing")
        self.ready(id)
        had = self.on_disk(self.films)
        old = os.stat(os.path.join(self.films, had[0])).st_ino
        name = [x["name"] for x in self.api("GET", "/api/units/{}/offers".format(self.units(id)[""]["id"]))["offers"] if x["verdict"] == "here"][0]
        self.world("posts/new", name=name.replace(".1080p", ".REPACK2.1080p"), title="copperwing", group=name.split("-")[-1], bytes=6000000000)
        self.world("clock", advance="4h")
        s = self.eventually(lambda: self.api("GET", "/api/suggestions")["suggestions"], wait=30)
        self.assertEqual((len(s), s[0]["title"]["id"], s[0]["now"]["look"], s[0]["then"]["look"]), (1, id, "1080p", "1080p"))
        self.assertIn("repaired", s[0]["said"])
        self.never(lambda: self.orders()["now"], wait=2)
        self.api("POST", "/api/suggestions/{}".format(s[0]["id"]), {"do": "yes"})
        self.eventually(lambda: self.on_disk(self.films) == had and os.stat(os.path.join(self.films, had[0])).st_ino != old, wait=40)
        self.assertEqual(self.api("GET", "/api/suggestions")["suggestions"], [])
        self.assertEqual(self.api.ask("POST", "/api/suggestions/{}".format(s[0]["id"]), {"do": "yes"}).status, 404)

    def test_unless_the_owner_said_that_it_may(self):
        self.api("PUT", "/api/advanced", {"avoid": [], "prefer": [], "most_gb_per_hour": None, "replace_by_itself": True})
        self.api("PUT", "/api/quality", {"tv": {"look": "1080p", "size": "standard"}, "films": {"look": "720p", "size": "standard"}})
        for g in ("HARBR", "CRUMB", "LANTRN", "MOSSY"):
            self.world("posts", title="slow-thunder", group=g, trouble="dead")
        id = self.ask_for("slow-thunder")
        self.assertEqual(self.ready(id, wait=90)["file"]["look"], "720p")
        self.api("PUT", "/api/quality", {"tv": {"look": "1080p", "size": "standard"}, "films": {"look": "1080p", "size": "standard"}})
        self.world("posts/new", name="Slow.Thunder.2013.1080p.WEB-DL.DDP5.1.H.264-NEW", title="slow-thunder", group="NEW", bytes=6400000000)
        self.world("clock", advance="4h")
        self.eventually(lambda: self.units(id)[""]["file"]["look"] == "1080p", wait=60)
        self.eventually(lambda: len(self.on_disk(self.films)) == 1)
        self.assertEqual(self.api("GET", "/api/suggestions")["suggestions"], [])



class Killed(Fetching):
    def added(self):
        """The posts that were handed to the client, each as often as that happened."""
        return sorted(r["body"].split('name="nzbname"')[1][:200].strip().split(".[")[0] for r in self.world.asked("sabnzbd") if "addfile" in (r.get("body") or ""))

    def test_at_the_worst_moments_nothing_is_lost_or_fetched_twice(self):
        for service, what, when in (("newznab", "t=get", "after"), ("sabnzbd", "addfile", "before"), ("sabnzbd", "addfile", "after"), ("sabnzbd", "addfile", "sent")):
            with self.subTest(service=service, what=what, when=when):
                key = {"after": "copperwing", "before": "slow-thunder", "sent": "seven-umbrellas"}[when] if service == "sabnzbd" else "button-museum"
                before = len(self.added())
                self.server.die_when(service, what, when)
                id = self.ask_for(key)
                self.server.wait_dead()
                self.server.restart()
                self.ready(id)
                new = len(self.added()) - before
                self.assertLessEqual(new, 1 if when != "before" else 2, self.added())
        self.assertEqual(len(self.on_disk(self.films)), 4)
        self.assertEqual(self.on_disk(os.path.join(self.world.home, "downloads", "complete")), [])

    def test_again_and_again_while_a_season_comes_in(self):
        self.world("sab", seconds=2)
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
        self.eventually(lambda: self.on_disk(os.path.join(self.world.home, "downloads", "complete")) == [])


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
        self.assertEqual(len([f for f in self.on_disk(os.path.join(self.world.home, "downloads", "complete")) if f.endswith(".mkv")]), 2)
        self.assertEqual(len(self.world("sab")["history"]), 2)
        self.server.restart()
        self.never(self.strays, wait=3)
        self.assertEqual(self.api.ask("POST", "/api/strays/" + ours["id"], {"do": "file"}).status, 404)

    def test_everything_gone_at_once_is_a_question(self):
        self.world("sab", seconds=600)
        a, b = self.ask_for("copperwing"), self.ask_for("slow-thunder")
        self.eventually(lambda: len(self.world("sab")["queue"]) == 2)
        c = self.world.key("sabnzbd")
        call(self.world.port, "POST", "/sabnzbd/api", urllib.parse.urlencode({"mode": "queue", "name": "delete", "value": "all", "output": "json", "apikey": c["key"]}).encode(), {"Content-Type": "application/x-www-form-urlencoded"})
        # They are missed one after the other, and asked about as one.
        q = self.eventually(lambda: [x for x in self.api("GET", "/api/questions")["questions"] if x["count"] == 2], wait=60)
        self.assertEqual([(x["kind"], x["count"], x["name"]) for x in q], [("downloads", 2, "SABnzbd")])
        self.assertIn("vanished", self.units(a)[""]["said"])
        self.assertEqual(self.world("sab")["queue"], [], "nothing is fetched in their place before somebody says so")
        self.world("sab", seconds=1)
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
        self.world("sab", seconds=600)
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.units(id)[""]["status"] == "fetching")
        self.api("DELETE", "/api/connections/{}".format(self.ids["sabnzbd"]))
        self.eventually(lambda: self.orders()["now"] == [])
        self.assertIn("Connect a downloader", self.eventually(lambda: self.units(id)[""]["status"] == "wanted" and self.units(id)[""]["said"]))
        self.world("sab", seconds=1)
        self.connect("sabnzbd", "sabnzbd")
        self.ready(id)



class Contract(Theirs):
    """Everything about looking and fetching answers with the names and kinds of its example in contract/."""
    fits = test_connections.Contract.fits
    test_what_nobody_ordered_can_be_filed_or_forgotten = test_everything_gone_at_once_is_a_question = None
    test_videos_gone_at_once_are_one_too = test_a_client_that_is_disconnected_leaves_nothing_hanging = None

    def test_every_answer_fits_its_example(self):
        example = lambda name: json.loads((ROOT / "contract" / name).read_text())
        # Something to say for every address: a locked upload, one that is on its way, one that nobody has, a season with a
        # riddle, a stray and a better copy.
        for t in ("slow-thunder", "gravelmouth", "halvorsens-hage"):
            self.world("posts", title=t, trouble="dead")
        for p in self.world("posts?title=slow-thunder&group=HARBR"):
            self.world("posts/" + p["id"], trouble="locked", password="sesame")
        units = ["halvorsens-hage/s01e{:02d}".format(i) for i in range(1, 7)]
        self.world("posts/new", title="halvorsens-hage", name="Halvorsens.Hage.S01.NORWEGIAN.1080p.WEB.H264-RIDDLE", group="MOSSY", units=units, bytes=14000000000, posted="2024-01-01")
        self.by_hand("Copperwing.2025.2160p.WEB-DL.H.265-THEIRS")
        film = self.ask_for("copperwing")
        have = self.ready(film)
        name = [x["name"] for x in self.api("GET", "/api/units/{}/offers".format(have["id"]))["offers"] if x["verdict"] == "here"][0]
        self.world("posts/new", name=name.replace(".1080p", ".REPACK2.1080p"), title="copperwing", group=name.split("-")[-1], bytes=6000000000)
        self.world("clock", advance="4h")
        lost, show = self.ask_for("gravelmouth"), self.ask_for("halvorsens-hage")
        self.ask_for("slow-thunder")
        questions = self.eventually(lambda: len({q["kind"] for q in self.api("GET", "/api/questions")["questions"]}) == 2 and self.api("GET", "/api/questions")["questions"], wait=60)
        strays = self.eventually(lambda: self.api("GET", "/api/strays")["strays"])
        suggested = self.eventually(lambda: self.api("GET", "/api/suggestions")["suggestions"])
        self.world("sab", seconds=600)
        coming = self.ask_for("button-museum")
        orders = self.eventually(lambda: any(o["title"]["id"] == coming and o["got"] for o in self.orders()["now"]) and self.orders()["next"] and self.orders(), wait=60)
        self.assertTrue([n for n in orders["next"] if n["title"]["id"] == lost])
        kinds = {q["kind"]: q for q in questions}
        real = {"/units/3100/": "/units/{}/".format(have["id"]), "/units/1213/": "/units/{}/".format(have["id"]), "3-SABnzbd_nzo_d4e5f6": strays[0]["id"], "3-SABnzbd_nzo_g7h8i9": strays[0]["id"], "/suggestions/4": "/suggestions/{}".format(suggested[0]["id"]),
                "/titles/31/want": "/titles/{}/want".format(film), "p41": kinds["password"]["id"], "e38-f5120": kinds["episode"]["id"], "2705": str(kinds["episode"]["could_be"][0]["unit"]), "o7f3a": next(o["id"] for o in orders["now"] if o["title"]["id"] == coming)}
        seen = []
        rows = [r for r in example("index.json") if r["ask"].split(" ")[1].startswith(("/api/orders", "/api/units", "/api/questions", "/api/strays", "/api/suggestions")) or "early" in (r.get("body") or {})]
        # What only asks goes first: the others change what there is to say.
        for row in sorted(rows, key=lambda r: not r["ask"].startswith("GET")):
            method, path = row["ask"].split(" ")
            if path in ("/api/questions/d3", "/api/questions/n7"):
                continue        # test_everything_gone_at_once_is_a_question and test_a_namesake_is_asked_about_once
            body = json.dumps(row.get("body"))
            for a, b in real.items():
                path, body = path.replace(a, b), body.replace(a, b)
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
