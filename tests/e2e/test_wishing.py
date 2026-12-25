"""What people put on their watchlists: who is asked, what comes of it, and who hears about it."""
import json
import os
import shutil
import sqlite3
import unittest

import test_connections
from harness import ROOT
from test_watching import Sofa


class Wishes(Sofa):
    def setUp(self):
        super().setUp()
        self.known()

    def lists(self, **more):
        return self.api("POST", "/api/connections", {"part": "plex.watchlist", "settings": dict({"token": self.world.key("plex")["token"]}, **more)})["id"]

    def wants(self, state="asked"):
        return self.api("GET", "/api/wants?state=" + state)["wants"]

    def names(self, state="asked"):
        return sorted((w["who"]["name"], w["title"]["title"]) for w in self.wants(state))

    def waiting(self, *names):
        """Until exactly these wait for a yes."""
        return self.eventually(lambda: self.names() == sorted(names) and (self.wants() or True), what="{} to wait".format(names))

    def looked(self):
        """Until the lists were looked at twice more."""
        since = self.world.asked()[-1]["n"]
        self.eventually(lambda: len(self.world.asked("plextv", "/library/sections/watchlist", since=since)) >= 3, what="the lists to be looked at")

    def asked_by(self, name):
        return next((r for r in self.api("GET", "/api/requesters")["requesters"] if r["name"] == name), None)


class Wishing(Wishes):
    def test_friends_are_asked_about_and_the_owner_is_not(self):
        self.world("watchlist", who="rowan", title="marrow-and-tin")
        self.world("watchlist", who="imke", title="moth-department")
        self.world("watchlist", who="teodor", title="grandmother-moon")
        self.lists()
        w = {x["who"]["name"]: x for x in self.waiting(("imke.osei", "The Moth Department"), ("teodorv", "Grandmother Versus the Moon"))}
        self.assertEqual(self.title("Marrow & Tin")["want"], "all")
        self.assertEqual(self.title("Marrow & Tin")["asked_by"], [])
        # What waits is no part of the library yet, and has a page all the same.
        self.assertIsNone(self.title("The Moth Department"))
        moth = w["imke.osei"]["title"]["id"]
        t = self.eventually(lambda: (lambda t: t["about"] and t["poster"] and t)(self.api("GET", "/api/titles/{}".format(moth))))
        self.assertEqual((t["status"], t["asked_by"]), ("unwanted", ["imke.osei"]))
        film = self.eventually(lambda: next(x for x in self.wants() if x["who"]["name"] == "teodorv" and x["about"] and x["about_bytes"] and x["title"]["poster"]), what="what it is about")
        self.assertEqual((film["part"], film["state"], film["title"]["kind"]), ("all", "asked", "film"))
        self.assertTrue(1e9 < film["about_bytes"] < 2e10, film)
        # Yes, but in another look than usual.
        self.api("POST", "/api/wants/{}".format(film["id"]), {"do": "approve", "look": "4k"})
        t = self.api("GET", "/api/titles/{}".format(film["title"]["id"]))
        self.assertEqual((t["quality"], t["want"], t["status"]), ({"look": "4k", "size": "standard", "own": True}, "all", "wanted"))
        self.assertEqual([p["name"] for p in self.api("GET", "/api/requesters")["requesters"]], ["imke.osei", "teodorv"])
        self.assertEqual({k: v for k, v in self.asked_by("teodorv").items() if k != "id"}, {"name": "teodorv", "through": "Plex watchlists", "approve": "ask", "asked": 1})
        said = [n["said"] for n in self.api("GET", "/api/news")["news"]]
        for line in ("You asked for Marrow & Tin.", "imke.osei asked for The Moth Department.", "You said yes to Grandmother Versus the Moon."):
            self.assertIn(line, said)
        self.no_strangers()

    def test_a_list_of_years_does_not_come_all_at_once(self):
        had = {t["title"] for t in self.titles()}
        films = [t["key"] for t in self.world("titles") if t["kind"] == "film" and t["title"] not in had and t["key"] not in ("paper-astronaut", "tomorrows-bread")][:16]
        later = self.world("titles/" + films.pop())
        for k in films:
            self.world("watchlist", who="rowan", title=k)
        for k in films[:3]:
            self.world("watchlist", who="imke", title=k)
        list = {"part": "plex.watchlist", "settings": {"token": self.world.key("plex")["token"]}}
        # Whoever connects it hears how much that is before anything is kept.
        t = self.api("POST", "/api/connections/try", list)
        self.assertEqual((t["ok"], {k: v for k, v in t["list"].items() if k != "about_bytes"}), (True, {"count": 18, "yours": 15, "films": 15, "episodes": 0, "ask": True}))
        self.assertTrue(5e10 < t["list"]["about_bytes"] < 3e11, t["list"])
        id = self.lists()
        def mine():
            return next(c for c in self.api("GET", "/api/connections")["connections"] if c["id"] == id)["list"]
        self.eventually(lambda: mine() == {"begin": "usual", "passed": 18})
        self.assertIn("18 titles were on the list already, and arrtery leaves them alone. It goes by what is added from now on. You can change that in Settings, where the list is.", [n["said"] for n in self.api("GET", "/api/news")["news"]])
        self.world("watchlist", who="rowan", title=later["key"])
        self.eventually(lambda: self.title(later["title"]))
        self.assertEqual((len(self.titles()), self.wants()), (len(had) + 1, []))
        # And then all of it, without saying the secret again.
        self.assertEqual(self.api("PUT", "/api/connections/{}".format(id), dict(list, settings={}, begin="all"))["list"]["begin"], "all")
        self.eventually(lambda: len(self.titles()) == len(had) + 16 and mine()["passed"] == 0, wait=40)
        self.assertEqual(self.api.ask("PUT", "/api/connections/{}".format(id), dict(list, settings={}, begin="soon")).status, 400)
        self.no_strangers()

    def test_three_shows_are_a_short_list_and_a_long_evening(self):
        """Of one the household has kept the last season, as people do who delete what they have seen. The others are not here."""
        self.world("shelve", folder=self.tv, titles=["sable-junction"], kind="show")
        show = next(d for d in os.listdir(self.tv) if d.startswith("Sable"))
        for s in ("Season 01", "Season 02"):
            shutil.rmtree(os.path.join(self.tv, show, s))
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: self.title("Sable Junction") and self.title("Sable Junction")["here"] > 3)
        for t in ("sable-junction", "kettle-and-co", "copperwing"):
            self.world("watchlist", who="rowan", title=t)
        t = self.api("POST", "/api/connections/try", {"part": "plex.watchlist", "settings": {"token": self.world.key("plex")["token"]}})["list"]
        # The list of episodes of the one that is not here was looked up for this.
        self.assertEqual((t["count"], t["ask"], t["films"]), (3, True, 0 if self.title("Copperwing") else 1))
        self.assertTrue(15 < t["episodes"] < 60 and t["about_bytes"] > 5e10, t)
        # Nobody said what to do with it, so it is left alone, and that is said.
        id = self.lists()
        self.eventually(lambda: next(c for c in self.api("GET", "/api/connections")["connections"] if c["id"] == id)["list"]["passed"] == 3)
        self.assertEqual(self.title("Sable Junction")["want"], "none")
        # Put on the list later it is about what comes next: nobody watches a show from the beginning that they are in the middle of.
        self.world("watchlist?who=rowan&title=sable-junction", method="DELETE")
        self.looked()
        self.world("clock", advance="3h")
        self.looked()
        self.world("watchlist", who="rowan", title="sable-junction")
        self.eventually(lambda: self.title("Sable Junction")["want"] == "new", wait=40)
        self.assertIn("You asked for Sable Junction. Some of it is here, so arrtery fetches what comes out from now on. For the rest, ask on the page of the show.", [n["said"] for n in self.api("GET", "/api/news")["news"]])
        self.assertEqual({u["status"] for s in self.title("Sable Junction")["seasons"] if s["number"] in (1, 2) for u in s["units"]}, {"unwanted"})
        # And whoever wants all of it says so.
        self.api("PUT", "/api/connections/{}".format(id), {"part": "plex.watchlist", "settings": {}, "begin": "all"})
        self.eventually(lambda: self.title("Kettle & Co.") and self.title("Kettle & Co.")["want"] == "all", wait=40)
        self.no_strangers()

    def test_no_is_not_asked_again_and_always_is_not_asked_at_all(self):
        self.world("watchlist", who="imke", title="moth-department")
        self.world("watchlist", who="imke", title="grandmother-moon")
        self.lists()
        w = self.waiting(("imke.osei", "The Moth Department"), ("imke.osei", "Grandmother Versus the Moon"))
        self.api("POST", "/api/wants/{}".format(next(x["id"] for x in w if "Moth" in x["title"]["title"])), {"do": "decline"})
        self.looked()
        self.waiting(("imke.osei", "Grandmother Versus the Moon"))
        self.assertEqual(self.names("declined"), [("imke.osei", "The Moth Department")])
        # From now on always: what waits already goes with it, and a no stays a no.
        self.api("PUT", "/api/requesters/{}".format(self.asked_by("imke.osei")["id"]), {"approve": "always"})
        self.assertEqual((self.names(), self.names("approved")), ([], [("imke.osei", "Grandmother Versus the Moon")]))
        self.world("watchlist", who="imke", title="marrow-and-tin")
        self.eventually(lambda: len(self.names("approved")) == 2)
        self.assertEqual((self.names(), len(self.names("declined"))), ([], 1))
        self.assertEqual(self.title("Marrow & Tin")["asked_by"], ["imke.osei"])

    def test_a_yes_to_less_of_a_long_show(self):
        self.world("watchlist", who="imke", title="sable-junction")
        self.lists()
        w = self.waiting(("imke.osei", "Sable Junction"))[0]
        self.eventually(lambda: self.wants()[0]["much"], what="how long it is")
        self.assertRegex(self.wants()[0]["much"], r"^\d+ seasons, \d+ episodes$")
        self.api("POST", "/api/wants/{}".format(w["id"]), {"do": "approve", "only": "latest"})
        t = self.api("GET", "/api/titles/{}".format(w["title"]["id"]))
        # The third is the latest that has begun.
        self.assertEqual({s["number"]: {u["status"] for u in s["units"]} for s in t["seasons"] if s["number"]}, {1: {"unwanted"}, 2: {"unwanted"}, 3: {"wanted"}, 4: {"not_out"}})

    def test_what_is_here_is_answered_at_once(self):
        """A film that is here, and a show that goes on, of which everything is here."""
        self.world("shelve", folder=self.tv, titles=["tidewater-office"], kind="show")
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: self.title("The Tidewater Office"))
        for t in ("copperwing", "tidewater-office"):
            self.world("watchlist", who="imke", title=t)
        self.lists()
        self.eventually(lambda: self.asked_by("imke.osei")["asked"] == 2)
        self.assertEqual((self.names(), self.names("approved")), ([], [("imke.osei", "Copperwing")]))
        self.assertEqual(self.title("The Tidewater Office")["want"], "none", "new episodes are for the owner to say")
        self.assertIn("imke.osei asked for The Tidewater Office. It is here already.", [n["said"] for n in self.api("GET", "/api/news")["news"]])

    def test_a_wish_taken_back(self):
        self.world("watchlist", who="imke", title="moth-department")
        self.world("watchlist", who="rowan", title="marrow-and-tin")
        self.lists()
        id = self.waiting(("imke.osei", "The Moth Department"))[0]["title"]["id"]
        for who, t in (("imke", "moth-department"), ("rowan", "marrow-and-tin")):
            self.world("watchlist?who={}&title={}".format(who, t), method="DELETE")
        self.looked()
        # It may be a slip, so it is not believed for some hours.
        self.world("clock", advance="1h")
        self.looked()
        self.assertEqual(len(self.names()), 1)
        self.world("clock", advance="3h")
        self.waiting()
        self.assertEqual(self.api.ask("GET", "/api/titles/{}".format(id)).status, 404)
        self.eventually(lambda: self.title("Marrow & Tin") is None)
        self.assertIn("You took Marrow & Tin off the list, so arrtery does not look for it any more.", [n["said"] for n in self.api("GET", "/api/news")["news"]])

    def test_what_the_owner_took_out_stays_out(self):
        self.world("watchlist", who="rowan", title="marrow-and-tin")
        self.lists()
        id = self.eventually(lambda: self.title("Marrow & Tin"))["id"]
        self.api("DELETE", "/api/titles/{}?files=delete".format(id))
        self.looked()
        self.server.restart()
        self.looked()
        self.assertIsNone(self.title("Marrow & Tin"))
        said = [n["said"] for n in self.api("GET", "/api/news")["news"] if "still on" in n["said"]]
        self.assertEqual(said, ["Marrow & Tin is still on your own list. You took it out, so it does not come back by itself. To have it again, ask for it in arrtery, or take it off the list and put it on again some hours later."])
        # Off the list and on again is asking for it.
        self.world("watchlist?who=rowan&title=marrow-and-tin", method="DELETE")
        self.looked()
        self.world("clock", advance="3h")
        self.looked()
        self.world("watchlist", who="rowan", title="marrow-and-tin")
        self.eventually(lambda: self.title("Marrow & Tin"))

    def test_numbers_that_come_later_and_numbers_that_never_come(self):
        self.world("watchlist", who="imke", title="moth-department", nameless=True)
        self.world("watchlist", who="imke", title="grandmother-moon", nameless=True)
        self.lists()
        self.looked()
        self.assertEqual(self.names(), [])
        self.world("watchlist", who="imke", title="moth-department", nameless=False)
        self.waiting(("imke.osei", "The Moth Department"))
        # Whoever knows what exists knows the other one by its name.
        self.world("clock", advance="11m")
        self.waiting(("imke.osei", "The Moth Department"), ("imke.osei", "Grandmother Versus the Moon"))

    def test_a_list_that_cannot_be_read_takes_nothing_back(self):
        self.world("watchlist", who="imke", title="moth-department")
        list = self.lists()
        self.waiting(("imke.osei", "The Moth Department"))
        self.world("trouble", service="plextv", how="error")
        self.eventually(lambda: next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == list)["snag"])
        self.world("clock", advance="3h")
        self.server.restart()
        self.assertEqual(self.names(), [("imke.osei", "The Moth Department")])
        self.world("trouble", method="DELETE")
        self.eventually(lambda: next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == list)["snag"] is None)
        self.assertEqual(len(self.names()), 1)
        # Neither does an end in the middle of it ask anybody twice.
        self.world("watchlist", who="imke", title="grandmother-moon")
        self.server.die_when("plextv", "/library/sections/watchlist", "sent")
        self.server.wait_dead()
        self.server.restart()
        self.waiting(("imke.osei", "The Moth Department"), ("imke.osei", "Grandmother Versus the Moon"))
        self.assertEqual(self.asked_by("imke.osei")["asked"], 2)

    def test_what_falls_off_a_list_of_the_newest_is_still_wanted(self):
        """The feed of what friends want says neither who, nor what they wanted before that."""
        self.world("watchlist", who="imke", title="moth-department")
        self.lists(feed="https://rss.plex.tv/pretend-feed-friends")
        self.waiting(("A friend", "The Moth Department"))
        self.world("watchlist?who=imke&title=moth-department", method="DELETE")
        for _ in range(3):
            self.looked()
            self.world("clock", advance="3h")
        self.assertEqual(self.names(), [("A friend", "The Moth Department")])

    def test_one_person_on_a_server_and_on_a_list(self):
        """Plex knows them by one number on the server and by another one everywhere else."""
        self.world("watchlist", who="imke", title="moth-department")
        self.lists()
        self.waiting(("imke.osei", "The Moth Department"))
        self.ready(self.plex(), self.jellyfin())
        self.world("watching", who="imke", unit="copperwing")
        self.world("watching", who="rowan", unit="slow-thunder")
        on = {s["title"]["title"]: s["who"] for s in self.shown(2)}
        self.assertEqual(on["Copperwing"], {"id": self.asked_by("imke.osei")["id"], "name": "imke.osei"})
        # The owner goes by the name they sign in with.
        self.assertEqual(on["Slow Thunder"], {"id": 1, "name": "rowan"})
        self.world("watching", server="jellyfin", who="mirele", unit="two-moons")
        other = next(s for s in self.shown(3) if s["title"]["title"].startswith("Two Moons"))["who"]
        self.assertNotIn(other["id"], (1, on["Copperwing"]["id"]))
        # And when only the owner knows that two are one, they can say so.
        self.api("PUT", "/api/requesters/{}".format(other["id"]), {"same_as": on["Copperwing"]["id"]})
        self.assertEqual({s["who"]["name"] for s in self.now()}, {"rowan", "imke.osei"})
        self.assertEqual({p["id"] for p in self.api("GET", "/api/people")["people"]}, {1, on["Copperwing"]["id"]})

    def test_nonsense(self):
        self.assertEqual(self.api.ask("GET", "/api/wants?state=maybe").status, 400)
        for method, path, body in (("POST", "wants/99", {"do": "approve"}), ("POST", "wants/x", {"do": "approve"}), ("PUT", "requesters/99", {"approve": "ask"}), ("PUT", "requesters/1", {"approve": "ask"}), ("POST", "wants/99999999999999999999", {"do": "decline"})):
            with self.subTest(path):
                self.assertEqual(self.api.ask(method, "/api/" + path, body).status, 404)
        self.world("watchlist", who="imke", title="moth-department")
        self.lists()
        id = self.waiting(("imke.osei", "The Moth Department"))[0]["id"]
        for body in ({"do": "maybe"}, {}, {"do": "approve", "look": "8k"}, {"do": "approve", "size": "huge"}):
            with self.subTest(body):
                self.assertEqual(self.api.ask("POST", "/api/wants/{}".format(id), body).status, 400)
        self.assertEqual(self.api.ask("PUT", "/api/requesters/{}".format(self.asked_by("imke.osei")["id"]), {"approve": "maybe"}).status, 400)
        self.assertEqual(len(self.names()), 1)


class Shapes(Wishes):
    fits = test_connections.Contract.fits

    def test_every_answer_about_people_fits_its_example(self):
        self.world("watchlist", who="imke", title="moth-department")
        self.world("watchlist", who="imke", title="sable-junction")
        self.world("watched", who="teodor", unit="copperwing", at="2026-12-01T20:00:00Z")
        self.lists()
        self.ready(self.plex())
        self.world("watching", who="imke", unit="kettle-and-co/s02e03", at=60, delivery="convert", captions="nl")
        self.shown(1)
        want, show = sorted(self.waiting(("imke.osei", "The Moth Department"), ("imke.osei", "Sable Junction")), key=lambda w: w["title"]["title"], reverse=True)
        self.eventually(lambda: all(w["about_bytes"] and w["title"]["poster"] and w["much"] for w in self.wants()))
        seen = 0
        for row in json.loads((ROOT / "contract" / "index.json").read_text()):
            method, path = row["ask"].split(" ")
            if not path.startswith(("/api/now", "/api/plays", "/api/people", "/api/wants", "/api/requesters", "/api/overview")) or "same_as" in row.get("body", {}):
                continue
            with self.subTest(row["ask"], when=row.get("when")):
                a = self.api.ask(method, path.replace("/71", "/{}".format(want["id"])).replace("/69", "/{}".format(show["id"])).replace("/requesters/3", "/requesters/{}".format(want["who"]["id"])), row.get("body"))
                self.assertEqual(a.status, 200, a)
                self.fits(a.json, json.loads((ROOT / "contract" / row["answer"]).read_text()), row["ask"])
                seen += 1
        self.assertGreater(seen, 12)


class Messages(Wishes):
    EVERYTHING, NEEDS, READY = "Everything worth knowing", "Only when arrtery needs you", "Only when something is ready to watch"

    def messenger(self, name, tell=None):
        body = {"part": "webhook", "name": name, "settings": dict({"address": self.world.address + "/hook/" + name, "kind": "Something else"}, **({"tell": tell} if tell else {}))}
        self.api("POST", "/api/connections", body)
        # It hears of what comes from now on, so wait until it listens.
        def listens():
            with sqlite3.connect("file:{}/arrtery.db?mode=ro".format(self.server.home), uri=True) as db:
                return db.execute("SELECT count(*) FROM notified n JOIN connection c ON c.id = n.connection WHERE c.name = ?", (name,)).fetchone()[0]
        self.eventually(listens)

    def heard(self, name):
        return [json.loads(q["body"]) for q in self.world.asked("hook", "/" + name) if q["status"] == 200]

    def noted(self, topic):
        with sqlite3.connect("file:{}/arrtery.db?mode=ro".format(self.server.home), uri=True) as db:
            return db.execute("SELECT count(*) FROM notice WHERE topic = ?", (topic,)).fetchone()[0]

    def quiet_for(self, how="2m"):
        self.world("clock", advance=how)

    def test_several_wishes_are_one_message_and_none_comes_twice(self):
        self.messenger("all")
        self.messenger("needs", self.NEEDS)
        for t in ("moth-department", "grandmother-moon", "marrow-and-tin"):
            self.world("watchlist", who="imke", title=t)
        self.lists()
        self.eventually(lambda: len(self.wants()) == 3)
        self.never(lambda: self.heard("all"), wait=2, what="more may follow")
        self.quiet_for()
        m = self.eventually(lambda: self.heard("all"))[0]
        self.assertEqual(m["weight"], "quiet")
        self.assertRegex(m["subject"], r"^imke\.osei would like .*, .* and .*\.$")
        self.server.restart()
        self.quiet_for("1h")
        self.never(lambda: len(self.heard("all")) > 1 or self.heard("needs"), wait=3)

    def test_what_was_asked_for_is_ready(self):
        self.messenger("ready", self.READY)
        self.world("watchlist", who="imke", title="marrow-and-tin")
        self.lists()
        w = self.eventually(self.wants)[0]
        # Whoever says yes on a phone has come by an address that a phone knows.
        self.api("GET", "/api/state", headers={"Host": "192.0.2.10:4747"})
        self.api("POST", "/api/wants/{}".format(w["id"]), {"do": "approve"})
        # Nobody downloads anything yet, so somebody puts it there.
        self.world("shelve", folder=self.films, titles=["marrow-and-tin", "harbour-nine-2025"], kind="film")
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: self.title("Marrow & Tin")["status"] == "here")
        self.eventually(lambda: self.title("Harbour Nine") and self.noted("ready"))
        self.quiet_for()
        m = self.eventually(lambda: self.heard("ready"))
        self.assertEqual([(x["subject"], x["words"]) for x in m], [("Marrow & Tin is ready to watch.", "imke.osei asked for it.")])
        self.assertEqual(m[0]["link"], "http://192.0.2.10:4747/#/title/{}".format(self.title("Marrow & Tin")["id"]))

    def test_arrtery_needs_somebody_and_the_messenger_was_away(self):
        self.messenger("needs", self.NEEDS)
        plex = self.plex()
        self.ready(plex)
        self.world("trouble", service="plex", how="refuse")
        self.world("trouble", service="hook", how="error")
        self.eventually(lambda: next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == plex)["snag"])
        self.never(lambda: self.world.asked("hook"), wait=2, what="it may mend itself")
        self.quiet_for("6m")
        self.eventually(lambda: self.noted("needs"))
        self.quiet_for()
        self.eventually(lambda: self.world.asked("hook"), what="it to be tried")
        self.world("trouble?service=hook", method="DELETE")
        m = self.eventually(lambda: self.heard("needs"), wait=30)
        self.assertEqual((m[0]["subject"], m[0]["weight"]), ("arrtery needs you", "normal"))
        self.assertIn("Plex does not accept this token", m[0]["words"])
        self.quiet_for("3h")
        self.never(lambda: len(self.heard("needs")) > 1, wait=2)


if __name__ == "__main__":
    unittest.main()
