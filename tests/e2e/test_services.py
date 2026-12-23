"""Jellyfin, OpenSubtitles, messages and watchlists, connected through the real server and the pretend world."""
import json
import unittest

from harness import E2E


class Services(E2E):
    def setUp(self):
        super().setUp()
        self.owner()

    def key(self, service):
        return self.world.key(service)

    def tried(self, part, **settings):
        return self.api("POST", "/api/connections/try", {"part": part, "settings": settings})

    def connect(self, part, **settings):
        return self.api("POST", "/api/connections", {"part": part, "settings": settings})

    def test_jellyfin_by_the_address_in_somebodys_browser(self):
        s = self.key("jellyfin")
        t = self.tried("jellyfin", address=s["address"] + "/web/index.html#/home", key=s["key"])
        self.assertTrue(t["ok"], t)
        t = self.tried("jellyfin", address=s["address"], key="wrong")
        self.assertEqual((t["ok"], t["field"]), (False, "key"))
        self.assertIn("Make a new one", t["said"])
        c = self.connect("jellyfin", address=s["address"], key=s["key"])
        self.assertEqual((c["role"], c["settings"]["key"]), ("media_server", {"set": True}))
        self.no_strangers()
        self.assertFalse(self.tried("jellyfin", address=self.key("sabnzbd")["address"], key=s["key"])["ok"])       # it is another program

    def test_opensubtitles_with_a_name_and_never_a_key(self):
        part = next(p for p in self.api("GET", "/api/parts")["parts"] if p["id"] == "opensubtitles")
        self.assertEqual([s["key"] for s in part["settings"]], ["name", "password"])
        s = self.key("opensubtitles")
        for _ in range(3):
            t = self.tried("opensubtitles", name=s["name"], password="wrong")
            self.assertEqual((t["ok"], t["field"]), (False, "password"), t)
        logins = lambda: [q["status"] for q in self.world.asked("opensubtitles", path="/login")]
        self.assertEqual(logins(), [401])               # they ask not to be asked twice
        t = self.tried("opensubtitles", name=s["name"], password=s["password"])
        self.assertTrue(t["ok"], t)
        self.connect("opensubtitles", name=s["name"], password=s["password"])
        self.eventually(lambda: len(self.world.asked("opensubtitles", path="/subtitles")) >= 2, what="the connection to be looked after")
        self.assertEqual(logins(), [401, 200])          # and one pass serves everybody here
        self.assertEqual([q for q in self.world.asked("opensubtitles") if q["status"] == 301], [])
        self.assertNotIn(s["password"], self.server.tail(1000) + json.dumps(self.api("GET", "/api/connections")))
        self.no_strangers()

    def test_a_message_arrives_when_it_is_tried_and_not_by_itself(self):
        hook = self.world.address + "/hook/discord/1/s3cret-address"
        t = self.tried("webhook", address=hook, kind="Discord")
        self.assertTrue(t["ok"], t)
        came = self.world.asked("hook")
        self.assertEqual([(q["status"], json.loads(q["body"])["embeds"][0]["title"]) for q in came], [(200, "arrtery can reach you")])
        c = self.connect("webhook", address=hook, kind="Discord")
        self.assertEqual((c["role"], c["settings"]["address"]), ("notifier", {"set": True}))
        self.world("trouble", service="hook", how="refuse")
        t = self.tried("webhook", address=hook, kind="Discord")
        self.assertFalse(t["ok"])
        self.assertIn("Make a new one", t["said"])
        self.never(lambda: len(self.world.asked("hook")) > 2, wait=3)
        self.assertNotIn("s3cret-address", self.server.tail(1000) + json.dumps([t, c]))

    def test_watchlists_with_friends_and_without(self):
        self.world("watchlist", who="rowan", title="copperwing")
        self.world("watchlist", who="imke", title="moth-department")
        token = self.key("plex")["token"]
        self.assertTrue(self.tried("plex.watchlist", token=token)["ok"])
        self.assertTrue(self.world.asked("plextv", path="/api"))
        before = len(self.world.asked("plextv"))
        self.assertTrue(self.tried("plex.watchlist", token=token, alone=True)["ok"])
        self.assertFalse([q for q in self.world.asked("plextv")[before:] if q["host"] == "community.plex.tv"])
        t = self.tried("plex.watchlist", token="old")
        self.assertEqual((t["ok"], t["field"]), (False, "token"))
        self.no_strangers()


if __name__ == "__main__":
    unittest.main()
