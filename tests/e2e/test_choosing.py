"""Which copy it is to be: names that could mean two things, two sites with the same, what the owner picks, and better ones."""
import os
import unittest

from test_fetching import Fetching


class Unsure(Fetching):
    def only(self, title, *posts):
        """Nothing else was ever posted of this title."""
        for p in self.mock("posts?title=" + title):
            self.mock("posts/" + p["id"], trouble="dead")
        return [self.mock("posts/new", title=title, **p) for p in posts]

    def questions(self, kind="name"):
        return [q for q in self.api("GET", "/api/questions")["questions"] if q["kind"] == kind]

    def test_a_namesake_is_asked_about_once_and_the_answer_is_used_again(self):
        """One group never says which of the two shows it means. When a post is new the day tells; these are from years later."""
        self.only("glass-parish-2021", *[dict(name="The.Glass.Parish.S01E{:02d}.1080p.WEB.H264-VAGUE".format(e), group="VAGUE", units=["glass-parish-2021/s01e{:02d}".format(e)], bytes=2600000000, posted="2026-06-01") for e in range(1, 9)])
        id = self.ask_for("glass-parish-2021", monitor="season", season=1)
        q = self.eventually(self.questions, wait=60)
        self.assertEqual(len(q), 1, q)
        self.assertEqual((q[0]["title"]["id"], q[0]["name"].split("-")[-1]), (id, "VAGUE"))
        self.assertTrue(q[0]["said"])
        self.assertEqual(len([u for u in self.units(id).values() if u["status"] == "here"]), 0)
        self.assertEqual([v["name"] for x in self.one(id)["unsure"] for v in x["videos"]], [q[0]["name"]])
        self.never(lambda: [o for o in self.downloads()["now"] if "VAGUE" in o["name"]], wait=3)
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
        self.assertIn("needs your answer", self.units(id)[""]["said"])
        # It is the other one. Then nothing is fetched, and nobody is asked again.
        self.api("POST", "/api/titles/{}/match".format(id), {"name": q[0]["name"], "never": True})
        self.never(lambda: self.questions() or self.downloads()["now"], wait=4)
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
        self.eventually(lambda: self.downloads()["now"] == [] and self.questions("episode") == [])


class There(Fetching):
    """What somebody asks for may be in the folders already, and nobody knows yet."""
    def test_nothing_is_fetched_that_is_there(self):
        self.mock("shelve", folder=self.films, titles=["copperwing", "slow-thunder", "gravelmouth"], kind="film")
        self.put(self.films, "Harbour Nine/Harbour Nine.mkv", 100000)
        self.mock("trouble", service="tmdb", how="slow", seconds=2)
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: self.recognition()["of"] >= 4)
        id = self.ask_for("gravelmouth")
        other = self.ask_for("harbour-nine-2025")
        self.mock("trouble", method="DELETE")
        self.ready(id)
        self.eventually(lambda: self.recognition()["unclear"])
        self.eventually(lambda: "needs your answer" in (self.units(other)[""]["said"] or ""))
        self.never(lambda: self.downloads()["now"], wait=3)
        self.assertEqual(self.usenet.given(), {})
        # It is the older one of that name. So this one is not here.
        old = self.named("harbour-nine-2017")
        self.api("POST", "/api/recognition/{}".format(self.recognition()["unclear"][0]["id"]), {"kind": "film", "ids": [{"key": "tmdb", "value": str(old["tmdb"])}]})
        self.ready(other)
        self.assertEqual(len(self.on_disk(self.films)), 5)


class Two(Fetching):
    """Two sites that have mostly the same."""
    sites = ("newznab", "newznab2")

    def test_the_same_upload_at_two_sites_is_fetched_once(self):
        for p in self.mock("posts?title=slow-thunder"):
            self.mock("posts/" + p["id"], trouble="dead")
        self.mock("posts/new", name="Slow.Thunder.2013.1080p.WEB-DL.DDP5.1.H.264-TWICE", title="slow-thunder", group="TWICE", bytes=6400000000, posted="2026-06-01", trouble="dead")
        id = self.ask_for("slow-thunder")
        self.eventually(lambda: "all rejected" in (self.units(id)[""]["said"] or ""), wait=60)
        added = self.usenet.given()
        self.assertEqual([times for post, times in added.items() if "TWICE" in post], [1], added)
        # Both had it, and both were asked for it: only opened does it show that they are the same.
        self.assertEqual(len([o for o in self.api("GET", "/api/units/{}/offers".format(self.units(id)[""]["id"]))["offers"] if "TWICE" in o["name"] and "Tried before" in o["said"]]), 2)

    def test_one_site_that_is_down_keeps_nobody_waiting(self):
        self.mock("trouble", service="newznab", how="slow", seconds=25)
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.mock.asked("newznab2", "") and self.api("GET", "/api/titles/{}".format(id))["about"])
        self.mock("trouble", service="newznab", how="away")
        self.ready(id)


class Choosing(Fetching):
    def offers(self, unit):
        def look():
            o = self.api("GET", "/api/units/{}/offers".format(unit))
            return o if not o["looking"] and o["at"] else None
        return self.eventually(look, wait=30)

    def test_the_owner_looks_and_chooses(self):
        id = self.ask_for("copperwing", monitor="none")
        unit = self.eventually(lambda: self.units(id)[""]["id"])
        self.assertTrue(self.api("GET", "/api/units/{}/offers".format(unit))["looking"])
        o = self.offers(unit)
        self.assertEqual([x["verdict"] for x in o["offers"]].count("best"), 1)
        self.assertEqual(o["offers"][0]["verdict"], "best")
        self.assertTrue(all(x["said"] for x in o["offers"] if x["verdict"] == "no"))
        sharp = next(x for x in o["offers"] if x["resolution"] == "4k")
        self.assertEqual(sharp["verdict"], "no")
        self.assertIn("4K", sharp["said"])
        # Whatever arrtery thinks of it.
        self.api("POST", "/api/downloads", {"unit": unit, "offer": sharp["id"]})
        self.eventually(lambda: [n for n in self.offers(unit)["offers"] if n["verdict"] == "coming"] or self.units(id)[""]["status"] == "here")
        self.assertEqual(self.ready(id)["file"]["resolution"], "4k")
        self.assertEqual(self.api.ask("POST", "/api/downloads", {"unit": unit, "offer": "f1"}).status, 409)
        self.assertEqual(self.api.ask("POST", "/api/downloads", {"unit": 999, "offer": "f1"}).status, 404)
        # Until its download is closed, a moment later, it still counts as coming.
        here = self.eventually(lambda: [x["name"] for x in self.offers(unit)["offers"] if x["verdict"] == "here"])
        self.assertEqual(here, [sharp["name"]])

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
        self.never(lambda: self.downloads()["now"], wait=3)

    def test_what_the_owner_says_is_something_else_is_not_deleted_by_a_copy_on_its_way(self):
        """The library is on another disk, so a copy takes a while, and in the middle of it they say what the old one is not."""
        for key, old in (("copperwing", "Copperwing (2025)/Copperwing (2025) - 1080p.mkv"), ("slow-thunder", "Slow Thunder (2013)/what we had.mkv")):
            path = self.mock("files", folder=self.films, title=key, **{"as": old})["made"][0]
            had = os.stat(path).st_ino
            self.api("POST", "/api/recognition", {"do": "go"})
            t = self.eventually(lambda: self.title(old.split(" (")[0]), what="the old one to be known")
            self.server.inject("apart", "slow 4000")
            self.api("POST", "/api/units/{}/another".format(t["unit"]["id"]))
            self.eventually(lambda: [f for _, _, files in os.walk(self.films) for f in files if f.endswith(".part")], wait=60, every=0.05, what="the copy to be on its way")
            self.api("POST", "/api/titles/{}/not-it".format(t["id"]), {"path": os.path.dirname(path)})
            self.server.inject("apart")
            self.eventually(lambda: len(self.on_disk(self.films)) == 2 and self.downloads()["now"] == [], wait=60, what="the new one to be there as well")
            self.assertEqual(os.stat(path).st_ino, had)
            self.assertEqual([u["path"] for u in self.recognition()["unclear"]], [os.path.dirname(path)])
            self.assertEqual([n for n in self.news() if "replaced and deleted" in n], [])
            self.api("DELETE", "/api/titles/{}?files=delete".format(t["id"]))
            os.remove(path)
            self.api("POST", "/api/recognition", {"do": "go"})
            self.eventually(lambda: self.on_disk(self.films) == [] and self.recognition()["unclear"] == [])

    def test_not_this_one_the_next(self):
        self.usenet.set(seconds=300)
        id = self.ask_for("copperwing")
        o = self.eventually(lambda: self.downloads()["now"])[0]
        self.api("DELETE", "/api/downloads/{}?then=next".format(o["id"]))
        two = self.eventually(lambda: [x for x in self.downloads()["now"] if x["id"] != o["id"]])[0]
        self.assertNotEqual(o["name"], two["name"])
        self.assertEqual(self.api.ask("DELETE", "/api/downloads/{}?then=next".format(o["id"])).status, 404)
        # And now nothing any more.
        self.api("DELETE", "/api/downloads/{}?then=stop".format(two["id"]))
        self.never(lambda: self.downloads()["now"], wait=3)
        self.assertEqual((self.units(id)[""]["status"], self.units(id)[""]["said"]), ("unwanted", "Removed"))
        self.eventually(lambda: not self.usenet.queue())
        self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": "all"})
        self.assertEqual(self.eventually(lambda: self.downloads()["now"])[0]["title"]["id"], id)


class Better(Fetching):
    def test_a_repair_is_suggested_and_replaces_nothing_unasked(self):
        self.mock("posts", title="copperwing", words="repack", trouble="dead")
        id = self.ask_for("copperwing")
        self.ready(id)
        had = self.on_disk(self.films)
        old = os.stat(os.path.join(self.films, had[0])).st_ino
        name = self.eventually(lambda: [x["name"] for x in self.api("GET", "/api/units/{}/offers".format(self.units(id)[""]["id"]))["offers"] if x["verdict"] == "here"])[0]
        self.mock("posts/new", name=name.replace(".1080p", ".REPACK2.1080p"), title="copperwing", group=name.split("-")[-1], bytes=6000000000)
        self.mock("clock", advance="4h")
        s = self.eventually(lambda: self.api("GET", "/api/suggestions")["suggestions"], wait=30)
        self.assertEqual((len(s), s[0]["title"]["id"], s[0]["now"]["resolution"], s[0]["then"]["resolution"]), (1, id, "1080p", "1080p"))
        self.assertEqual(s[0]["said"], "Repaired version")
        self.never(lambda: self.downloads()["now"], wait=2)
        self.api("POST", "/api/suggestions/{}".format(s[0]["id"]), {"do": "yes"})
        self.eventually(lambda: self.on_disk(self.films) == had and os.stat(os.path.join(self.films, had[0])).st_ino != old, wait=40)
        self.assertEqual(self.api("GET", "/api/suggestions")["suggestions"], [])
        self.assertEqual(self.api.ask("POST", "/api/suggestions/{}".format(s[0]["id"]), {"do": "yes"}).status, 404)

    def test_unless_the_owner_said_that_it_may(self):
        self.api("PUT", "/api/advanced", {"avoid": [], "prefer": [], "most_gb_per_hour": None, "replace_by_itself": True})
        self.api("PUT", "/api/quality", {"tv": {"resolution": "1080p", "size": "standard"}, "films": {"resolution": "720p", "size": "standard"}})
        for g in ("HARBR", "CRUMB", "LANTRN", "MOSSY"):
            self.mock("posts", title="slow-thunder", group=g, trouble="dead")
        id = self.ask_for("slow-thunder")
        self.assertEqual(self.ready(id, wait=90)["file"]["resolution"], "720p")
        self.api("PUT", "/api/quality", {"tv": {"resolution": "1080p", "size": "standard"}, "films": {"resolution": "1080p", "size": "standard"}})
        self.mock("posts/new", name="Slow.Thunder.2013.1080p.WEB-DL.DDP5.1.H.264-NEW", title="slow-thunder", group="NEW", bytes=6400000000)
        self.mock("clock", advance="4h")
        self.eventually(lambda: self.units(id)[""]["file"]["resolution"] == "1080p", wait=60)
        self.eventually(lambda: len(self.on_disk(self.films)) == 1)
        self.assertEqual(self.api("GET", "/api/suggestions")["suggestions"], [])
        # A repair of the very same thing is one as well, and once it is here it is no better than itself.
        self.mock("posts/new", name="Slow.Thunder.2013.REPACK.1080p.WEB-DL.DDP5.1.H.264-NEW", title="slow-thunder", group="NEW", bytes=6400000000)
        self.mock("clock", advance="4h")
        found = lambda: len([n for n in self.news() if "Slow Thunder: found" in n])
        self.eventually(lambda: found() == 3, wait=60)
        self.eventually(lambda: self.downloads()["now"] == [], wait=30)
        for _ in range(2):
            self.mock("clock", advance="4h")
            self.never(lambda: found() > 3, wait=3)


if __name__ == "__main__":
    unittest.main()
