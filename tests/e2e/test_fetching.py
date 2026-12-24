"""From asking for something to a file in its place: found, ordered, fetched, checked and filed, against the pretend world."""
import os
import unittest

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
        return self.eventually(lambda: self.units(id)[which]["status"] == "here" and self.units(id)[which], wait=wait, every=0.3, what="{} to be here. It is: {}".format(which or "it", self.units(id).get(which)))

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
        for trouble in ("dead", "damaged", "fake"):
            self.world("posts", title="copperwing", group="HARBR", trouble=trouble)
            break
        id = self.ask_for("copperwing")
        self.ready(id)
        self.assertTrue([n for n in self.news() if "gone for good" in n], self.news())


if __name__ == "__main__":
    unittest.main()
