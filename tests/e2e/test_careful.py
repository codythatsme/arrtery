"""What arrtery must not do: throw away a good copy, fetch one bad one after the other, ask a site again and again, or stand
still because one thing waits for somebody. And what it does when what somebody said yes to cannot be had just now."""
import json
import os
import sqlite3
import time
import unittest

from test_fetching import Fetching

GB = 1000000000


class Careful(Fetching):
    def posts(self, title, *posts, name="Slow.Thunder.2013", keep=()):
        """Nothing else was ever posted of this title."""
        for p in self.world("posts?title=" + title):
            if p["group"] not in keep:
                self.world("posts/" + p["id"], sites=[])
        return [self.world("posts/new", **dict(dict(title=title, group="G{}".format(i), bytes=6 * GB, posted="2026-06-01", name="{}.1080p.WEB-DL.DDP5.1.H.264-G{}".format(name, i)), **p)) for i, p in enumerate(posts)]

    def advanced(self, **more):
        self.api("PUT", "/api/advanced", dict({"avoid": [], "prefer": [], "most_gb_per_hour": None, "replace_by_itself": True}, **more))

    def shelf(self, folder, *names):
        for n in names:
            self.put(folder, n, 100000 + len(n))
        self.api("POST", "/api/recognition", {"do": "go"})
        self.settled()

    def grabs(self, service="newznab"):
        return [r for r in self.world.asked(service) if (r.get("query") or {}).get("t") == "get"]

    def added(self):
        return [r for r in self.world.asked("sabnzbd") if "addfile" in (r.get("body") or "")]

    def suggestions(self):
        return self.api("GET", "/api/suggestions")["suggestions"]

    def questions(self, kind):
        return [q for q in self.api("GET", "/api/questions")["questions"] if q["kind"] == kind]


class Keeping(Careful):
    """What is here and good stays."""
    BOTH = ("Slow Thunder (2013)/Slow Thunder (2013) - 720p.mkv", "Slow Thunder (2013)/Slow Thunder (2013) - 2160p.mkv")

    def new_copy(self, look="1080p", group="NEW", **more):
        """Somebody uploads one, and arrtery hears of it by itself."""
        self.world("posts/new", **dict(dict(name="Slow.Thunder.2013.{}.WEB-DL.DDP5.1.H.264-{}".format(look, group), title="slow-thunder", group=group, bytes=6400000000), **more))
        asked = len(self.world.asked("newznab"))
        self.world("clock", advance="4h")
        self.eventually(lambda: len(self.world.asked("newznab")) > asked)

    def test_two_versions_and_a_copy_that_is_better_than_one_of_them(self):
        self.posts("slow-thunder")
        self.shelf(self.films, *self.BOTH)
        for by_itself in (False, True):
            self.advanced(replace_by_itself=by_itself)
            self.new_copy(group="N{}".format(int(by_itself)))
            self.never(lambda: self.suggestions() or self.orders()["now"], wait=4)
        self.assertEqual(self.on_disk(self.films), sorted(self.BOTH))

    def test_a_film_in_4k_is_never_traded_for_less(self):
        self.posts("slow-thunder")
        self.shelf(self.films, self.BOTH[1])
        self.advanced()
        self.new_copy()
        self.never(lambda: self.orders()["now"], wait=4)
        # Nor when less is what is wanted from now on.
        self.api("PUT", "/api/quality", {"tv": {"look": "1080p", "size": "standard"}, "films": {"look": "720p", "size": "standard"}})
        self.new_copy("720p", "SMALL", bytes=2800000000)
        self.never(lambda: self.suggestions() or self.orders()["now"], wait=4)
        self.assertEqual(self.on_disk(self.films), [self.BOTH[1]])

    def test_what_goes_is_said_before_and_after(self):
        old = "Slow Thunder (2013)/Slow Thunder (2013) - 720p.mkv"
        self.posts("slow-thunder")
        self.shelf(self.films, old)
        self.new_copy()
        s = self.eventually(self.suggestions, wait=30)
        self.assertEqual((s[0]["goes"], s[0]["said"]), ([os.path.basename(old)], "Yours is 720p, and this one is 1080p."))
        self.api("POST", "/api/suggestions/{}".format(s[0]["id"]), {"do": "yes"})
        self.eventually(lambda: self.on_disk(self.films) == ["Slow Thunder (2013)/Slow Thunder (2013) - 1080p.mkv"], wait=40)
        self.eventually(lambda: [n for n in self.news() if "“Slow Thunder (2013) - 720p.mkv”, which was deleted" in n])

    def test_another_copy_is_not_a_lesser_one_and_the_owner_may_still_pick_it(self):
        self.posts("slow-thunder", {}, dict(name="Slow.Thunder.2013.480p.HDTV.x264-OLD", group="OLD", look=480, bytes=1700000000))
        id = self.ask_for("slow-thunder")
        u = self.ready(id)
        self.assertEqual(u["file"]["look"], "1080p")
        self.api("POST", "/api/units/{}/another".format(u["id"]))
        said = self.eventually(lambda: "No other copy" in (self.units(id)[""]["said"] or "") and self.units(id)[""]["said"], wait=30)
        self.assertIn("It is only SD, and yours is 1080p.", said)
        self.never(lambda: self.orders()["now"], wait=3)
        offers = self.eventually(lambda: [o for o in self.api("GET", "/api/units/{}/offers".format(u["id"]))["offers"] if "OLD" in o["name"]])
        self.assertEqual(offers[0]["verdict"], "no")
        self.api("POST", "/api/orders", {"unit": u["id"], "offer": offers[0]["id"]})
        self.eventually(lambda: self.on_disk(self.films) == ["Slow Thunder (2013)/Slow Thunder (2013) - SD.mkv"], wait=40)


class Sparing(Careful):
    """Nothing is fetched for nothing, not for long."""
    def test_forty_fakes_are_not_fetched_one_after_the_other(self):
        self.posts("slow-thunder", *[dict(trouble="fake") for _ in range(40)])
        id = self.ask_for("slow-thunder")
        q = self.eventually(lambda: self.questions("spoilt"), wait=60)
        self.assertEqual((q[0]["title"]["id"], q[0]["count"], len(q[0]["files"])), (id, 3, 3))
        self.assertIn("3 copies of it came, and none of them was any good", self.units(id)[""]["said"])
        self.never(lambda: self.orders()["now"], wait=4)
        self.assertEqual(len(self.added()), 3)
        self.assertEqual(len([n for n in self.news() if "Is arrtery to go on trying?" in n]), 1)
        self.assertTrue([n for n in self.news() if "It runs for 1 minute and should run for about 126." in n], self.news())
        # Half a day later it tries one more by itself, and then waits for longer.
        self.world("clock", advance="13h")
        self.eventually(lambda: len(self.added()) == 4, wait=30)
        self.eventually(lambda: self.questions("spoilt") and self.orders()["now"] == [], wait=30)
        self.world("clock", advance="13h")
        self.never(lambda: len(self.added()) > 4, wait=4)
        # The owner has seen that the next one is real.
        self.posts("slow-thunder", dict(name="Slow.Thunder.2013.1080p.WEB-DL.DDP5.1.H.264-REAL", group="REAL"))
        self.api("POST", "/api/questions/" + self.questions("spoilt")[0]["id"], {"go_on": True})
        self.assertEqual(self.questions("spoilt"), [])
        self.eventually(lambda: len(self.added()) > 4, wait=30)

    def test_so_much_in_a_day_and_everything_waits(self):
        """Every copy is refused, whatever it is of. The reason may be arrtery's own."""
        titles = {"slow-thunder": "Slow.Thunder.2013", "copperwing": "Copperwing.2025"}
        self.api("PUT", "/api/quality", {"tv": {"look": "1080p", "size": "standard"}, "films": {"look": "1080p", "size": "best"}})
        for t, name in titles.items():
            self.posts(t, *[dict(trouble="fake", bytes=30 * GB) for _ in range(4)], name=name)
        ids = [self.ask_for(t) for t in titles]
        q = self.eventually(lambda: [x for x in self.questions("spoilt") if x["title"] is None], wait=90)
        self.assertRegex(q[0]["said"], r"^\d downloads of the last day were no good, 1[0-9]0 GB in all\.")
        self.eventually(lambda: self.orders()["now"] == [], wait=30)
        n = len(self.added())
        self.posts("button-museum", dict(bytes=25 * GB), name="Midnight.at.the.Button.Museum.2025")
        other = self.ask_for("button-museum")
        self.eventually(lambda: "no good" in (self.units(other)[""]["said"] or ""))
        self.never(lambda: len(self.added()) > n, wait=4)
        self.api("POST", "/api/questions/" + q[0]["id"], {"go_on": True})
        self.ready(other)
        self.assertEqual({self.units(i)[""]["status"] for i in ids}, {"wanted"})

    def test_a_site_that_gives_no_more_today_is_asked_once(self):
        self.posts("slow-thunder", *[{} for _ in range(40)])
        self.world("limits", service="newznab", grabs=0)
        id = self.ask_for("slow-thunder")
        self.eventually(lambda: "all that your account may have in a day" in (self.units(id)[""]["said"] or ""), wait=30)
        # Nor for anything else that is asked for in the meantime.
        self.posts("copperwing", {}, name="Copperwing.2025")
        other = self.ask_for("copperwing")
        self.eventually(lambda: "all that your account may have in a day" in (self.units(other)[""]["said"] or ""), wait=30)
        self.never(lambda: len(self.grabs()) > 1, wait=5)
        self.api("DELETE", "/api/titles/{}?files=delete".format(other))
        self.world("clock", advance="65m")
        self.eventually(lambda: len(self.grabs()) == 2, wait=30)
        self.never(lambda: len(self.grabs()) > 2, wait=4)
        self.world("limits", service="newznab", grabs=100)
        self.world("clock", advance="65m")
        self.ready(id)

    def test_a_bad_day_at_the_other_end_is_held_against_nobody(self):
        """For some hours nothing has all its parts, whatever it is."""
        keys = ("slow-thunder", "copperwing", "button-museum", "seven-umbrellas", "gravelmouth", "marrow-and-tin")
        for k in keys:
            self.world("posts", title=k, trouble="dead")
        ids = {k: self.ask_for(k) for k in keys}
        health = lambda: next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == self.ids["sabnzbd"])["snag"]
        s = self.eventually(health, wait=60)
        self.assertIn("downloads there failed because parts of them were missing", s["said"])
        self.assertGreater(s["until"], 0)
        n = len(self.added())
        self.assertLessEqual(n, 12)
        self.never(lambda: len(self.added()) > n, wait=4)
        # The day is over. The first that comes through clears all the others.
        for k in keys:
            self.world("posts", title=k, trouble="fine")
        self.world("clock", advance="7h")
        for k in keys:
            self.ready(ids[k], wait=90)
        self.assertIsNone(health())
        self.assertTrue([n for n in self.news() if "probably not to blame" in n], self.news())

    def test_three_that_wait_for_a_password_are_in_nobodys_way(self):
        self.posts("slow-thunder", *[dict(trouble="locked", password="tide") for _ in range(5)])
        id = self.ask_for("slow-thunder")
        self.eventually(lambda: len([o for o in self.orders()["now"] if o["question"]]) == 3, wait=60)
        # They are asked about one of them.
        self.assertEqual(len(self.questions("password")), 1)
        self.assertEqual({o["question"] for o in self.orders()["now"]}, {self.questions("password")[0]["id"]})
        self.assertEqual(len([n for n in self.news() if "is locked" in n]), 1)
        other = self.ask_for("copperwing")
        self.ready(other)
        self.api("POST", "/api/questions/" + self.questions("password")[0]["id"], {"password": "tide"})
        self.ready(id)
        self.eventually(lambda: self.orders()["now"] == [] and not self.world("sab")["queue"], wait=30)


class Waiting(Careful):
    def test_a_yes_outlives_a_bad_moment_of_its_site(self):
        self.shelf(self.films, "Slow Thunder (2013)/Slow Thunder (2013) - 720p.mkv")
        self.posts("slow-thunder")
        self.world("posts/new", name="Slow.Thunder.2013.1080p.WEB-DL.DDP5.1.H.264-NEW", title="slow-thunder", group="NEW", bytes=6400000000)
        self.world("clock", advance="4h")
        s = self.eventually(self.suggestions, wait=30)
        id = s[0]["title"]["id"]
        self.world("trouble", service="newznab", how="error")
        self.api("POST", "/api/suggestions/{}".format(s[0]["id"]), {"do": "yes"})
        said = self.eventually(lambda: "cannot be had just now" in (self.units(id)[""]["said"] or "") and self.units(id)[""]["said"], wait=30)
        self.assertIn("trouble of its own", said)
        self.server.restart()
        self.world("clock", advance="3h")
        self.never(lambda: self.orders()["now"], wait=3)
        self.assertEqual(len([n for n in self.news() if "cannot be fetched" in n]), 1, self.news())
        self.world("trouble", method="DELETE")
        self.world("clock", advance="7h")
        self.eventually(lambda: self.on_disk(self.films) == ["Slow Thunder (2013)/Slow Thunder (2013) - 1080p.mkv"], wait=60)

    def test_videos_only_the_owner_can_name_are_not_fetched_again(self):
        # Something in the folder says what it is, or arrtery would think that it is the folder for films.
        self.world("shelve", folder=self.tv, titles=["sable-junction"], kind="show")
        for i in range(1, 7):
            self.put(self.tv, "Halvorsens hage/opptak {}.mkv".format("abcdef"[i - 1]), 100000 + i)
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: self.recognition()["episodes"], wait=60)
        id = self.recognition()["episodes"][0]["title"]["id"]
        self.api("POST", "/api/titles/{}/want".format(id), {"want": "season", "season": 1})
        first = self.eventually(lambda: "6 videos in your folder may be this" in (self.units(id)["1x01"]["said"] or "") and self.units(id)["1x01"])
        self.never(lambda: self.orders()["now"], wait=4)
        self.assertEqual(self.added(), [])
        # One is named. The others are nothing of it, and what is missing is fetched.
        names = [v["name"] for u in self.one(id)["unsure"] for v in u["videos"]]
        self.api("POST", "/api/titles/{}/match".format(id), {"name": names[0], "units": [first["id"]]})
        for n in names[1:]:
            self.api("POST", "/api/titles/{}/match".format(id), {"name": n, "never": True})
        self.eventually(lambda: len([u for u in self.units(id).values() if u["status"] == "here"]) == 6, wait=90)

    def test_a_downloader_that_is_taken_out_and_put_in_again_goes_on(self):
        self.world("sab", seconds=600)
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.units(id)[""]["status"] == "fetching")
        self.api("DELETE", "/api/connections/{}".format(self.ids["sabnzbd"]))
        self.eventually(lambda: self.orders()["now"] == [])
        self.connect("sabnzbd", "sabnzbd")
        self.eventually(lambda: self.units(id)[""]["status"] == "fetching", wait=30)
        self.never(lambda: len(self.added()) > 1, wait=3)
        self.world("sab", seconds=1)
        self.ready(id)
        self.assertEqual(self.api("GET", "/api/strays")["strays"], [])


class Evenings(Careful):
    sites = ("newznab", "newznab2")

    def test_one_evening_of_a_show_that_goes_by_its_days(self):
        id = self.ask_for("late-with-odalys", want="none")
        units = self.eventually(lambda: self.units(id))
        day, u = max(((u["airs"], u) for u in units.values() if u["airs"] and u["airs"] < "2026-12-15"), key=lambda x: x[0])
        # What came in as new in the meantime does not help: this is weeks ago.
        self.api("POST", "/api/titles/{}/want".format(id), {"want": "unit", "unit": u["id"]})
        self.eventually(lambda: next(x for x in self.units(id).values() if x["id"] == u["id"])["status"] == "here", wait=60)
        self.assertTrue([r for r in self.world.asked("newznab") if (r.get("query") or {}).get("ep") == day[5:].replace("-", "/")], day)


if __name__ == "__main__":
    unittest.main()
