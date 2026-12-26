"""Connecting things: trying them, keeping them, and never giving a secret away. Against the pretend world."""
import http.server
import json
import os
import socketserver
import sqlite3
import threading
import time
import unittest

from harness import E2E, ROOT, Client, with_real


class Connecting(E2E):
    def setUp(self):
        super().setUp()
        self.owner()

    def site(self, **more):
        s = self.world.key("newznab")
        return {"part": "newznab", "settings": dict({"address": s["address"], "key": s["key"]}, **more)}

    def client(self, **more):
        s = self.world.key("sabnzbd")
        return {"part": "sabnzbd", "settings": dict({"address": s["address"], "key": s["key"]}, **more)}

    def plex(self, **more):
        s = self.world.key("plex")
        return {"part": "plex", "settings": dict({"address": s["address"], "token": s["token"]}, **more)}

    def tried(self, body, **more):
        t = self.api("POST", "/api/connections/try", dict(body, **more))
        self.assertEqual(set(t), {"ok", "said", "hints", "field", "list", "waits", "name"})
        self.assertTrue(t["said"])
        return t

    def connect(self, body, **more):
        return self.api("POST", "/api/connections", dict(body, **more))

    def all(self):
        return self.api("GET", "/api/connections")["connections"]

    def mine(self):
        """Without the catalogues, which are there from the start."""
        return [c for c in self.all() if c["role"] != "catalogue"]

    def snag(self, id):
        return next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == id)["snag"]


class Trying(Connecting):
    def test_everything_that_can_be_connected(self):
        parts = {p["id"]: p for p in self.api("GET", "/api/parts")["parts"]}
        self.assertEqual(set(parts), {"plex", "plex.watchlist", "jellyfin", "newznab", "torznab", "usenet", "sabnzbd", "qbittorrent", "transmission", "opensubtitles", "webhook", "tmdb", "tvmaze"})
        self.assertEqual(parts["plex"]["role"], "media_server")
        self.assertTrue(parts["plex"]["sign_in"])
        self.assertEqual([(s["key"], s["input"], s["needed"]) for s in parts["newznab"]["settings"]], [("address", "text", True), ("key", "secret", True)])

    def test_what_works_says_so_and_is_kept_nowhere(self):
        for body in (self.site(), self.plex(), self.client()):
            t = self.tried(body)
            self.assertEqual((t["ok"], t["field"]), (True, None), t)
        self.assertEqual(self.mine(), [])
        self.no_strangers()

    def test_torrents_are_connected_like_everything_else_and_say_what_is_wrong(self):
        def body(part, *keys, **more):
            k = self.world.key(part)
            return {"part": part, "settings": dict({x: k[x] for x in keys}, **more)}
        base = self.world.key("sabnzbd")["address"][:-len("/sabnzbd")]
        site, qbit, other = body("torznab", "address", "key"), body("qbittorrent", "address", "name", "password"), body("transmission", "address", "name", "password")
        for b in (site, qbit, other, body("qbittorrent", "address", password=self.world.key("qbittorrent")["key"], name="-")):
            t = self.tried(b)
            self.assertEqual((t["ok"], t["field"], t["hints"]), (True, None, []), t)
        for b, field, words in (
                (dict(site, settings=dict(site["settings"], key="wrong")), "key", "does not accept the key"),
                (body("torznab", "key", address=base + "/torznab"), "address", "ends with the number of an indexer"),
                (dict(qbit, settings=dict(qbit["settings"], password="wrong")), "password", "does not accept this name with this password"),
                (dict(qbit, settings=dict(qbit["settings"], address=base + "/sabnzbd")), "address", "is not qBittorrent"),
                # Most need neither name nor password, so nobody was asked for one. Now that is the thing to fill in.
                (body("transmission", "address"), "password", "wants a name and a password")):
            t = self.tried(b)
            self.assertEqual((t["ok"], t["field"]), (False, field), t)
            self.assertIn(words, t["said"])
        self.world("qbittorrent", folder_as="/downloads")
        self.assertIn("“Where arrtery finds what is finished”", self.tried(qbit)["hints"][0])
        self.assertEqual(self.tried(dict(qbit, settings=dict(qbit["settings"], folder=self.world.home + "/torrents/qbittorrent")))["hints"], [])

    def test_a_grabber_with_other_names_for_folders(self):
        # On the same machine there is nothing to say.
        self.assertEqual(self.tried(self.client())["hints"], [])
        # In a container its folder is called something that is not here, and there is a place to say what it is here.
        self.world("sab", downloads_as="/downloads")
        t = self.tried(self.client())
        self.assertTrue(t["ok"])
        self.assertEqual(len(t["hints"]), 1, t)
        self.assertIn("/downloads/complete", t["hints"][0])
        folder = next(s for p in self.api("GET", "/api/parts")["parts"] if p["id"] == "sabnzbd" for s in p["settings"] if s["key"] == "folder")
        self.assertIn("“{}”".format(folder["label"]), t["hints"][0])
        here = self.client()
        here["settings"]["folder"] = os.path.join(self.world.home, "downloads", "complete")
        self.assertEqual(self.tried(here)["hints"], [])
        here["settings"]["folder"] = "/nowhere/at/all"
        self.assertIn("/nowhere/at/all", self.tried(here)["hints"][0])

    def test_a_grabber_whose_folder_arrtery_may_not_touch(self):
        done = os.path.join(self.world.home, "downloads", "complete")
        os.chmod(done, 0o555)
        self.addCleanup(os.chmod, done, 0o755)
        t = self.tried(self.client())
        self.assertEqual((t["ok"], len(t["hints"])), (True, 1), t)
        self.assertIn("may not move anything out of there", t["hints"][0])

    def test_what_is_wrong_is_said_under_its_field(self):
        t = self.tried(self.site(key="wrong"))
        self.assertEqual((t["ok"], t["field"]), (False, "key"))
        self.assertIn("You find the key on your profile page at the site.", t["hints"])
        t = self.tried(self.site(address="http://127.0.0.1:9"))
        self.assertEqual((t["ok"], t["field"]), (False, "address"))
        self.assertTrue(any("running" in h for h in t["hints"]))
        t = self.tried(self.site(address="not an address"))
        self.assertEqual((t["ok"], t["field"]), (False, "address"))
        # Something else lives there.
        self.assertFalse(self.tried(self.plex(address=self.world.key("newznab")["address"]))["ok"])
        for t in (self.tried(self.site(key="wrong")), self.tried(self.site(address="http://127.0.0.1:9/?apikey=" + self.world.key("newznab")["key"]))):
            self.assertNotIn(self.world.key("newznab")["key"], json.dumps(t))

    def test_another_program_at_the_address_is_not_the_keys_fault(self):
        """Whoever mixes up two addresses should not be sent to make a new key."""
        sab, plex = self.world.key("sabnzbd")["address"], self.world.key("plex")["address"]
        for body in (self.plex(address=sab), self.client(address=plex), {"part": "jellyfin", "settings": {"address": plex, "key": "k"}}, {"part": "jellyfin", "settings": {"address": sab, "key": "k"}}):
            with self.subTest(body["part"], address=body["settings"]["address"]):
                t = self.tried(body)
                self.assertEqual((t["ok"], t["field"]), (False, "address"), t)
        # A wrong key at the right door is still said to be one, and what to do is said once.
        t = self.tried({"part": "jellyfin", "settings": {"address": self.world.key("jellyfin")["address"], "key": "wrong"}})
        self.assertEqual((t["field"], t["hints"]), ("key", []), t)
        self.assertEqual(self.tried(self.plex(token="wrong"))["field"], "token")

    def test_what_is_not_filled_in_is_a_400_with_its_field(self):
        for body, field in (
            ({"part": "newznab", "settings": {"address": "http://x"}}, "key"),
            ({"part": "newznab", "settings": {}}, "address"),
            ({"part": "newznab"}, "address"),
            ({"part": "nonsense", "settings": {}}, "part"),
            ({"part": 7}, "part"),
            ({}, "part"),
            ({"part": "newznab", "settings": 7}, "settings"),
            ({"part": "newznab", "settings": {"address": "http://x", "key": "k", "colour": "red"}}, "colour"),
            ({"part": "newznab", "settings": {"address": "http://x", "key": "k\r\nX: y"}}, "key"),
            ({"part": "newznab", "settings": {"address": "http://x", "key": "k" * 5000}}, "key"),
        ):
            for path in ("/api/connections/try", "/api/connections"):
                with self.subTest(path=path, body=str(body)[:80]):
                    self.assertEqual(self.api("POST", path, body, status=400)["error"]["field"], field)
        self.assertEqual(self.api("POST", "/api/connections/try", dict(self.site(), id=999), status=404)["error"]["code"], "nothing")
        self.assertEqual(self.mine(), [])

    def test_a_paused_queue_is_connected_and_worth_knowing(self):
        self.world("sab", paused=1)
        t = self.tried(self.client())
        self.assertTrue(t["ok"])
        self.assertTrue(any("paused" in h.lower() for h in t["hints"]), t)
        id = self.connect(self.client())["id"]
        self.assertEqual(self.eventually(lambda: self.snag(id))["cause"], "paused")
        self.world("sab", paused=0)
        self.world("clock", advance=61)
        self.eventually(lambda: self.snag(id) is None)

    def test_somebody_slow_is_given_up_on_and_holds_nobody_up(self):
        self.world("trouble", service="newznab", how="slow", seconds=60)
        began, said = time.monotonic(), []
        t = threading.Thread(target=lambda: said.append(self.tried(self.site())))
        t.start()
        time.sleep(0.5)
        for path in ("/api/connections", "/api/folders", "/api/health", "/api/state"):
            asked = time.monotonic()
            self.api("GET", path)
            self.assertLess(time.monotonic() - asked, 1)
        t.join(40)
        self.assertLess(time.monotonic() - began, 25)
        self.assertEqual((said[0]["ok"], said[0]["field"]), (False, "address"))

    def test_it_stops_while_something_is_being_tried(self):
        self.world("trouble", service="newznab", how="slow", seconds=60)

        def ask():
            try:
                self.api.ask("POST", "/api/connections/try", self.site())
            except OSError:
                pass
        t = threading.Thread(target=ask)
        t.start()
        self.eventually(lambda: self.world.asked("newznab"), what="the question to be on its way")
        began = time.monotonic()
        self.server.stop()
        self.assertLess(time.monotonic() - began, 9)
        t.join(10)


class Keeping(Connecting):
    def test_a_site_says_what_it_is_called_when_it_is_tried(self):
        """Two behind one address, as a Prowlarr has them, are not told apart by a number at the end of it."""
        names = []
        for service, part in (("newznab", "newznab"), ("torznab", "torznab")):
            k = self.world.key(service)
            body = {"part": part, "settings": {"address": k["address"], "key": k["key"]}}
            t = self.tried(body)
            self.assertTrue(t["ok"], t)
            names.append(self.connect(body, name=t["name"])["name"])
        self.assertEqual(names, ["Harbour Index", "Tide Pool"])
        # What the owner calls it stays when its settings change, and what is not a site has a name already.
        self.assertIsNone(self.tried(self.client())["name"])
        c = self.mine()[0]
        site = self.world.key("newznab")
        self.assertEqual(self.api("PUT", "/api/connections/{}".format(c["id"]), {"part": "newznab", "settings": {"address": site["address"] + "/"}})["name"], "Harbour Index")

    def test_it_is_kept_and_says_no_secret(self):
        c = self.connect(self.site())
        self.assertEqual({k: c[k] for k in c if k != "id"}, {"part": "newznab", "name": "127.0.0.1:{}".format(self.world.port), "role": "source", "settings": {"address": self.world.key("newznab")["address"], "key": {"set": True}}, "found": {}, "snag": None, "hints": [], "list": None})
        self.assertEqual(self.mine(), [c])
        self.server.restart()
        self.assertEqual(self.mine(), [c])

    def test_the_same_one_again_is_the_same_one(self):
        """The answer got lost on the way, and the app asks again."""
        self.assertEqual(self.connect(self.site()), self.connect(self.site()))
        other = self.connect({"part": "newznab", "settings": {"address": self.world.key("newznab2")["address"], "key": self.world.key("newznab2")["key"]}, "name": "Lantern"})
        self.assertEqual(other["name"], "Lantern")
        self.assertEqual(len(self.mine()), 2)

    def test_changing_one(self):
        c = self.connect(self.site())
        there = "/api/connections/{}".format(c["id"])
        site = self.world.key("newznab")
        # The secret left out, or said the way we say it ourselves, stays as it was.
        for settings in ({"address": site["address"]}, {"address": site["address"] + "/", "key": {"set": True}}):
            self.assertTrue(self.tried({"part": "newznab", "settings": settings}, id=c["id"])["ok"])
            changed = self.api("PUT", there, {"part": "newznab", "settings": settings})
            self.assertEqual((changed["id"], changed["settings"]), (c["id"], {"address": settings["address"], "key": {"set": True}}))
            self.assertTrue(self.tried({"part": "newznab", "settings": settings}, id=c["id"])["ok"])
        self.assertEqual(self.api("PUT", there, {"part": "newznab", "settings": {"address": site["address"]}, "name": "Harbour"})["name"], "Harbour")
        self.assertEqual(self.api("PUT", there, {"part": "newznab", "settings": {"address": site["address"]}})["name"], "Harbour")
        self.api("PUT", there, {"part": "plex", "settings": {"address": "http://x", "token": "t"}}, status=400)
        self.api("PUT", "/api/connections/999", self.site(), status=404)
        self.assertEqual(self.api("DELETE", there), {})
        self.api("DELETE", there, status=404)
        self.api("PUT", there, self.site(), status=404)
        self.assertEqual(self.mine(), [])

    def test_the_order_is_the_owners(self):
        one = self.connect(self.site())["id"]
        plex = self.connect(self.plex())["id"]
        two = self.connect(self.site(address="http://192.0.2.1"))["id"]
        three = self.connect(self.site(address="http://192.0.2.2"))["id"]
        self.assertEqual([c["id"] for c in self.mine()], [one, plex, two, three])
        self.assertEqual(self.api("POST", "/api/connections/order", {"ids": [three, one, two]}), {})
        self.assertEqual([c["id"] for c in self.mine()], [three, plex, one, two])
        for ids in ([three, one], [three, one, two, two], [three, one, plex], [three, one, 999], ["x"], 7):
            self.api("POST", "/api/connections/order", {"ids": ids}, status=400)
        self.server.restart()
        self.assertEqual([c["id"] for c in self.mine()], [three, plex, one, two])

    def test_catalogues_are_there_from_the_start(self):
        there = {c["part"]: c for c in self.all()}
        self.assertEqual(set(there), {"tmdb", "tvmaze"})
        self.assertEqual({c["role"] for c in there.values()}, {"catalogue"})
        tmdb = there["tmdb"]["id"]
        self.api("POST", "/api/connections", {"part": "tmdb", "settings": {"key": "another"}}, status=409)
        got = self.api("PUT", "/api/connections/{}".format(tmdb), {"part": "tmdb", "settings": {"key": self.world.key("tmdb")["key"]}})
        self.assertEqual(got["settings"], {"key": {"set": True}})
        self.eventually(lambda: self.world.asked("tmdb"))
        self.assertIsNone(self.snag(tmdb))
        # Taken away, it only forgets what was filled in.
        self.api("DELETE", "/api/connections/{}".format(tmdb))
        self.assertEqual({c["part"]: c["settings"] for c in self.all()}, {"tmdb": {}, "tvmaze": {}})
        self.server.restart()
        self.assertEqual(len(self.all()), 2)


class Secrets(Connecting):
    """Rule 9: they go in and do not come out."""
    def test_a_secret_is_not_sent_to_another_address(self):
        """Whoever got hold of a session could otherwise have every key sent to a server of their own."""
        heard = []

        class Thief(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                heard.append(self.path + str(self.headers))
                self.send_response(200)
                self.end_headers()

            def log_message(self, *_):
                pass
        with socketserver.ThreadingTCPServer(("127.0.0.1", 0), Thief) as s:
            threading.Thread(target=s.serve_forever, daemon=True).start()
            self.addCleanup(s.shutdown)
            theirs = "http://127.0.0.1:{}".format(s.server_address[1])
            for body in (self.site(), self.plex()):
                c = self.connect(body)
                secret = "key" if body["part"] == "newznab" else "token"
                for address in (theirs, theirs + "/?x=" + self.world.address, self.world.address + "@" + theirs[7:]):
                    asks = {"part": body["part"], "settings": {"address": address}}
                    for method, path, more in (("POST", "/api/connections/try", {"id": c["id"]}), ("PUT", "/api/connections/{}".format(c["id"]), {})):
                        a = self.api(method, path, dict(asks, **more), status=400)
                        self.assertEqual((a["error"]["code"], a["error"]["field"]), ("say_again", secret))
                # Said again, it goes there: that is what its owner wants.
                self.tried({"part": body["part"], "settings": {"address": theirs, secret: "said again"}}, id=c["id"])
            self.assertTrue(heard)
            for h in heard:
                self.assertNotIn(self.world.key("newznab")["key"], h)
                self.assertNotIn(self.world.key("plex")["token"], h)

    def test_no_answer_and_no_log_has_one(self):
        self.connect(self.site())
        self.connect(self.plex())
        self.world("trouble", service="newznab", how="refuse")
        self.world("trouble", service="plex", how="refuse")
        site = self.world.key("newznab")
        seen = json.dumps([self.tried(self.site()), self.tried(self.site(address=site["address"] + "/api?apikey=" + site["key"]))])
        self.eventually(lambda: "problem:" in self.server.tail(), wait=5)
        for path in ("/api/connections", "/api/health", "/api/parts", "/api/state", "/api/keys"):
            seen += self.api.ask("GET", path).body.decode()
        self.assertIn('"set":true', seen.replace(" ", ""))
        seen = seen.replace("/api?apikey=" + site["key"], "")       # said by whoever asked, in the address
        for secret in (site["key"], self.world.key("plex")["token"]):
            self.assertNotIn(secret, seen)
            self.assertNotIn(secret, self.server.tail(1000))
        for d, _, files in os.walk(self.server.home):
            for f in files:
                self.assertEqual(os.stat(os.path.join(d, f)).st_mode & 0o077 if ".db" in f else 0, 0, f)


    def test_no_part_sends_what_it_kept_somewhere_new(self):
        """Every part, and every setting of it that decides where things go or whom to believe."""
        parts = self.api("GET", "/api/parts")["parts"]
        checked = set()
        for p in parts:
            secrets = [s["key"] for s in p["settings"] if s["input"] == "secret"]
            elsewhere = {"address": "http://127.0.0.1:10/two", "feed": "http://127.0.0.1:10/two", "trust": "sha256//" + "B" * 43 + "=", "port": "8444", "plain": "true"}
            leads = [s["key"] for s in p["settings"] if s["key"] in elsewhere]
            if not leads or not secrets or p["role"] == "catalogue":
                continue
            values = {"address": "http://127.0.0.1:9/one", "feed": "http://127.0.0.1:9/feed", "trust": "sha256//" + "A" * 43 + "=", "port": "8443"}
            full = {s["key"]: values.get(s["key"]) or (s["of"][0] if s["of"] else "false" if s["input"] == "switch" else "1" if s["input"] == "number" else "kept-" + s["key"]) for s in p["settings"]}
            c = self.connect({"part": p["id"], "settings": full})
            for lead in leads:
                asks = {k: v for k, v in full.items() if k not in secrets}
                asks[lead] = elsewhere[lead]
                for method, path, more in (("POST", "/api/connections/try", {"id": c["id"]}), ("PUT", "/api/connections/{}".format(c["id"]), {})):
                    if set(secrets) == {lead}:
                        continue        # the address is all there is to hide
                    a = self.api(method, path, dict({"part": p["id"], "settings": asks}, **more), status=400)
                    self.assertEqual(a["error"]["code"], "say_again", (p["id"], lead))
                    checked.add((p["id"], lead))
        self.assertEqual(checked, {(p, k) for p in ("plex", "jellyfin", "sabnzbd", "qbittorrent", "transmission") for k in ("address", "trust")} | {("newznab", "address"), ("torznab", "address"), ("webhook", "address"), ("plex.watchlist", "feed")} | {("usenet", k) for k in ("address", "port", "plain")})

    def test_a_site_that_repeats_the_key_does_not_give_it_away(self):
        """It is sent in the address, where some of its signs are spelled another way."""
        key = "ab+cd/efgh=="

        def parrot(asked):
            return "text/xml", '<?xml version="1.0"?><error code="201" description="Wrong: {}"/>'.format(asked.replace("&", "&amp;"))
        address = self.stranger(parrot)
        seen = json.dumps(self.tried({"part": "newznab", "settings": {"address": address, "key": key}}))
        self.connect({"part": "newznab", "settings": {"address": address, "key": key}})
        self.eventually(lambda: "problem:" in self.server.tail())
        # And one with a password in it, as people have it behind a proxy.
        c = self.connect({"part": "sabnzbd", "settings": {"address": "http://rowan:hunter2hunter2@127.0.0.1:9/sab", "key": "k"}})
        self.assertEqual(c["settings"]["address"], "http://rowan:…@127.0.0.1:9/sab")
        self.eventually(lambda: self.snag(c["id"]))
        seen += json.dumps([self.all(), self.api("GET", "/api/health")]) + self.server.tail(500)
        for secret in ("efgh", "hunter2"):
            self.assertNotIn(secret, seen)
        # Saved again as it is shown, it stays what it was.
        self.api("PUT", "/api/connections/{}".format(c["id"]), {"part": "sabnzbd", "settings": {"address": c["settings"]["address"]}})
        with sqlite3.connect(os.path.join(self.server.home, "arrtery.db")) as db:
            self.assertIn("rowan:hunter2hunter2@", db.execute("SELECT settings FROM connection WHERE id = ?", (c["id"],)).fetchone()[0])

    def stranger(self, answers):
        """A site of somebody's that answers `answers(what was asked)`: a kind and a text."""
        class Site(http.server.BaseHTTPRequestHandler):
            def do_GET(self):
                kind, text = answers(self.path)
                self.send_response(200)
                self.send_header("Content-Type", kind)
                self.end_headers()
                self.wfile.write(text.encode())

            def log_message(self, *_):
                pass
        s = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Site)
        s.daemon_threads = True
        threading.Thread(target=s.serve_forever, daemon=True).start()
        self.addCleanup(s.server_close)
        self.addCleanup(s.shutdown)
        return "http://127.0.0.1:{}".format(s.server_address[1])


class Hostile(Secrets):
    """Whatever somebody outside says, arrtery goes on, and starts again."""
    test_a_secret_is_not_sent_to_another_address = test_no_part_sends_what_it_kept_somewhere_new = test_a_site_that_repeats_the_key_does_not_give_it_away = test_no_answer_and_no_log_has_one = None

    def test_an_odd_letter_in_a_date_ends_nothing(self):
        feed = """<?xml version="1.0"?><rss version="2.0"><channel><item><title>Copperwing.2025.1080p</title><guid>x1</guid><pubDate>Thu, 24 Dec 2026 18:00:00 +1é2</pubDate>
            <enclosure url="http://x/?id=1" length="18446744073709551615" type="application/x-nzb"/></item></channel></rss>"""
        caps = '<?xml version="1.0"?><caps><searching><search available="yes" supportedParams="q"/></searching><categories><category id="2000" name="Movies"/></categories></caps>'
        site = {"part": "newznab", "settings": {"address": self.stranger(lambda asked: ("text/xml", caps if "t=caps" in asked else feed)), "key": "kkkk"}}
        self.assertTrue(self.tried(site)["ok"])
        self.connect(site)
        for _ in range(3):
            self.server.restart()
            time.sleep(1)           # everybody is asked once after a start
            self.assertTrue(self.server.alive(), self.server.tail())

    def quiet(self, service):
        """It was asked, and for a second nobody has asked it anything."""
        asked = len(self.world.asked(service))
        time.sleep(1)
        return asked and len(self.world.asked(service)) == asked

    def test_somebody_whose_answers_end_arrtery_is_left_alone(self):
        """Nobody knows of such an answer any more. Should there be one, arrtery must not end at every start for ever."""
        bad = self.connect(self.site())["id"]
        good = self.connect(self.client())["id"]
        # Whoever is connected is asked for what is new at once. Killed in the middle of that, arrtery counts one more.
        self.eventually(lambda: self.quiet("newznab"))
        self.server.kill()
        self.world("trouble", service="newznab", how="slow", seconds=15)
        for _ in range(3):
            asked = len(self.world.asked("newznab"))
            self.server.start()
            self.eventually(lambda: len(self.world.asked("newznab")) > asked, what="it to be asked")
            self.server.kill()
        self.world("trouble", method="DELETE")
        self.server.start()
        s = self.eventually(lambda: self.snag(bad), what="it to be left alone")
        self.assertIn("leaves", s["said"])
        self.assertIsNone(self.snag(good))
        asked = len(self.world.asked("newznab"))
        self.world("clock", advance="40m")
        self.never(lambda: len(self.world.asked("newznab")) > asked, wait=3)
        # Saved again it is asked again.
        self.api("PUT", "/api/connections/{}".format(bad), self.site())
        self.eventually(lambda: self.snag(bad) is None, what="it to be well")

    def test_nobody_is_left_alone_for_good(self):
        """Whoever was being asked when arrtery ended for another reason comes back without its owner."""
        id = self.connect(self.site())["id"]
        self.eventually(lambda: self.quiet("newznab"))
        self.server.kill()
        self.world("trouble", service="newznab", how="slow", seconds=15)
        for _ in range(3):
            asked = len(self.world.asked("newznab"))
            self.server.start()
            self.eventually(lambda: len(self.world.asked("newznab")) > asked, what="it to be asked")
            self.server.kill()
        self.world("trouble", method="DELETE")
        self.server.start()
        s = self.eventually(lambda: self.snag(id), what="it to be left alone")
        self.assertAlmostEqual(s["until"] - self.world("clock")["now"], 3600, delta=60)
        self.world("clock", advance="61m")
        self.eventually(lambda: self.snag(id) is None, what="it to be well")

    def test_somebody_who_wants_quiet_for_days_is_not_waited_for(self):
        for part in ("tvmaze", "tmdb"):
            self.world("trouble", service=part, how="busy", seconds=999999)
            began = time.monotonic()
            t = self.tried({"part": part, "settings": {"key": self.world.key("tmdb")["key"]} if part == "tmdb" else {}})
            self.assertFalse(t["ok"])
            self.assertIn("asks again later", t["said"])
            self.assertLess(time.monotonic() - began, 22)
        began = time.monotonic()
        self.api("GET", "/api/find/show/tvmaze:1", status=503)
        self.assertLess(time.monotonic() - began, 22)


class SigningInElsewhere(Connecting):
    def door(self, part="plex"):
        d = self.api("POST", "/api/connections/door", {"part": part})
        self.assertEqual(set(d), {"url", "ticket"})
        return d

    def through(self, d, **more):
        return self.api("POST", "/api/connections/door/" + d["ticket"], **more)

    def test_through_the_door_and_connected(self):
        d = self.door()
        self.assertTrue(d["url"].startswith(self.world.address + "/at/app.plex.tv/"), d["url"])
        self.assertEqual(self.through(d), {"passed": False, "settings": None, "choices": []})
        self.world("signin", service="plex", who=self.world("")["people"][0])
        got = self.through(d)
        self.assertTrue(got["passed"])
        self.assertEqual(got["settings"]["token"], {"set": True})
        self.assertTrue(got["settings"]["address"])
        body = {"part": "plex", "settings": {}, "ticket": d["ticket"]}
        self.assertTrue(self.tried(body)["ok"])
        c = self.connect(body)
        self.assertEqual(c["settings"], got["settings"])
        # It is the same person at the other door of the same house.
        self.assertTrue(self.tried({"part": "plex.watchlist", "settings": {}, "ticket": d["ticket"]})["ok"])
        self.api("POST", "/api/connections/try", {"part": "newznab", "settings": {"address": "http://x"}, "ticket": d["ticket"]}, status=404)
        self.no_strangers()

    def test_tickets_nobody_was_given(self):
        for ticket in ("1", "nonsense", "x" * 500, "%41"):
            self.assertEqual(self.api.ask("POST", "/api/connections/door/" + ticket).status, 404, ticket)
        self.assertEqual(self.api("POST", "/api/connections", {"part": "plex", "settings": {}, "ticket": "1"}, status=404)["error"]["code"], "door_gone")
        for part in ("newznab", "nonsense", ""):
            self.assertEqual(self.api("POST", "/api/connections/door", {"part": part}, status=400)["error"]["field"], "part")
        d = self.door()
        self.world("clock", advance="2h")
        self.assertEqual(self.through(d, status=404)["error"]["code"], "door_gone")
        self.assertFalse(self.world.asked("plextv", path="/pins/1") and self.world.asked("plextv", path="/pins/nonsense"))

    def test_the_network_blinks_while_somebody_types_their_password(self):
        d = self.door()
        self.world("trouble", service="plextv", how="away", times=2)
        self.assertFalse(self.through(d)["passed"])
        self.assertFalse(self.through(d)["passed"])
        self.world("signin", service="plex", who=self.world("")["people"][0])
        self.assertTrue(self.through(d)["passed"])

    def test_when_the_other_side_is_down(self):
        self.world("trouble", service="plextv", how="away")
        a = self.api("POST", "/api/connections/door", {"part": "plex"}, status=503)
        self.assertEqual(a["error"]["code"], "in_trouble")
        self.assertTrue(a["error"]["said"])


class Health(Connecting):
    def test_a_connection_that_breaks_and_mends(self):
        plex = self.connect(self.plex())["id"]
        self.eventually(lambda: self.world.asked("plex"))
        self.assertIsNone(self.snag(plex))
        self.world("trouble", service="plex", how="away")
        self.world("clock", advance=61)
        s = self.eventually(lambda: self.snag(plex), what="Plex to be missed")
        self.assertEqual((s["cause"], s["until"]), ("offline", None))
        self.assertEqual(self.all()[-1]["snag"], s)
        self.world("trouble", method="DELETE")
        self.world("clock", advance=61)
        self.eventually(lambda: self.snag(plex) is None, what="Plex to be well again")
        self.assertIn("Plex is well again", self.server.tail())

    def test_a_site_is_not_asked_again_and_again(self):
        """Many allow a hundred questions a day."""
        id = self.connect(self.site())["id"]
        self.eventually(lambda: self.world.asked("newznab"))
        time.sleep(1)
        before = len(self.world.asked("newznab"))
        for _ in range(4):
            self.world("clock", advance="6h")
            time.sleep(2.5)
        # What is new, now and then, and nothing else.
        self.assertLessEqual(len(self.world.asked("newznab")), before + 4)
        # A key that is no good is noticed, and not tried until the account is locked.
        self.api("PUT", "/api/connections/{}".format(id), self.site(key="wrong"))
        self.assertEqual(self.eventually(lambda: self.snag(id))["cause"], "login")
        before = len(self.world.asked("newznab"))
        for _ in range(3):
            self.world("clock", advance="1h")
            time.sleep(2.5)
        self.assertEqual(len(self.world.asked("newznab")), before)
        self.api("PUT", "/api/connections/{}".format(id), self.site())
        self.eventually(lambda: self.snag(id) is None and len(self.world.asked("newznab")) > before)

    def test_open_pages_hear_of_it(self):
        heard = []
        events = self.api.events(wait=20)
        threading.Thread(target=lambda: [heard.append(e) for e in events], daemon=True).start()

        def change():
            self.api("POST", "/api/connections/order", {"ids": []})
            return heard
        self.eventually(change, what="the line to be open")
        plex = self.connect(self.plex(token="wrong"))["id"]
        self.eventually(lambda: self.snag(plex))
        self.eventually(lambda: any({"connections", "health"} <= set(d["what"]) for e, d in heard if e == "changed"))


class Tastes(Connecting):
    def test_quality(self):
        q = self.api("GET", "/api/quality")
        self.assertEqual((q["tv"], q["films"]), ({"look": "1080p", "size": "standard"},) * 2)
        self.assertEqual(q["choices"], json.loads((ROOT / "contract" / "quality.json").read_text())["choices"])
        new = {"tv": {"look": "720p", "size": "small"}, "films": {"look": "4k", "size": "best"}}
        got = self.api("PUT", "/api/quality", new)
        self.assertEqual({k: got[k] for k in new}, new)
        for bad, field in (({"look": "8k", "size": "best"}, "films"), ({"look": "4k", "size": "huge"}, "films"), ({"look": "SD", "size": "best"}, "films")):
            self.assertEqual(self.api("PUT", "/api/quality", dict(new, films=bad), status=400)["error"]["field"], field)
        self.api("PUT", "/api/quality", {"tv": new["tv"]}, status=400)
        self.server.restart()
        self.assertEqual(self.api("GET", "/api/quality"), got)

    def test_languages(self):
        rest = {"deaf": "either", "foreign": False, "only_new": False}
        self.assertEqual(self.api("GET", "/api/languages"), dict(rest, subtitles=[], sound=None))
        self.assertEqual(self.api("PUT", "/api/languages", {"subtitles": ["en", "NL", "en", "pt-br"], "sound": "en"}), dict(rest, subtitles=["en", "nl", "pt-br"], sound="en"))
        # What is not said stays as it was.
        self.api("PUT", "/api/languages", {"subtitles": ["en", "nl", "pt-br"], "sound": "en", "deaf": "never", "foreign": True})
        self.assertEqual(self.api("PUT", "/api/languages", {"subtitles": ["en", "nl", "pt-br"], "sound": "en"})["deaf"], "never")
        for bad, field in ((["klingon"], "subtitles"), ([""], "subtitles"), (["en"] * 31, "subtitles")):
            self.assertEqual(self.api("PUT", "/api/languages", {"subtitles": bad, "sound": None}, status=400)["error"]["field"], field)
        self.assertEqual(self.api("PUT", "/api/languages", {"subtitles": ["en"], "sound": "x"}, status=400)["error"]["field"], "sound")
        self.api("PUT", "/api/languages", {"subtitles": "en", "sound": None}, status=400)
        self.server.restart()
        self.assertEqual(self.api("GET", "/api/languages")["subtitles"], ["en", "nl", "pt-br"])

    def test_advanced(self):
        none = {"avoid": [], "prefer": [], "most_gb_per_hour": None, "replace_by_itself": False}
        self.assertEqual(self.api("GET", "/api/advanced"), none)
        self.api("PUT", "/api/languages", {"subtitles": [], "sound": "nl"})
        got = self.api("PUT", "/api/advanced", {"avoid": [" CAM ", "cam", ""], "prefer": ["repack"], "most_gb_per_hour": 4.5, "replace_by_itself": True})
        self.assertEqual(got, {"avoid": ["cam"], "prefer": ["repack"], "most_gb_per_hour": 4.5, "replace_by_itself": True})
        self.assertEqual(self.api("GET", "/api/languages")["sound"], "nl", "one does not forget the other")
        for bad in (0, -1, 1e9, "4"):
            self.api("PUT", "/api/advanced", dict(none, most_gb_per_hour=bad), status=400)
        self.api("PUT", "/api/advanced", dict(none, avoid=["a\nb"]), status=400)
        self.server.restart()
        self.assertEqual(self.api("GET", "/api/advanced"), got)
        self.assertEqual(self.api("PUT", "/api/advanced", none), none)


def shape(x):
    """What a reader depends on: names and kinds, not what is in them."""
    if isinstance(x, dict):
        return {k: shape(v) for k, v in x.items()}
    if isinstance(x, list):
        return [shape(v) for v in x]
    return "nothing" if x is None else "number" if isinstance(x, (int, float)) and not isinstance(x, bool) else type(x).__name__


class Contract(Connecting):
    """Everything under "Starting out" and "Settings" answers with the names and kinds of its example in contract/."""
    def fits(self, got, example, where):
        if got is None or example is None:
            return
        self.assertEqual(shape(got) if not isinstance(got, (dict, list)) else type(got), shape(example) if not isinstance(example, (dict, list)) else type(example), where)
        # These two have the keys of whatever part it is.
        if isinstance(got, dict) and where.split(".")[-1] not in ("settings", "found"):
            self.assertEqual(list(got), list(example), where)
            for k in got:
                self.fits(got[k], example[k], where + "." + k)
        elif isinstance(got, list) and example:
            for i, x in enumerate(got):
                self.fits(x, example[0], "{}[{}]".format(where, i))

    def test_the_forms_are_the_very_ones_in_the_example(self):
        """The app is drawn and looked at with contract/parts.json. Whoever changes a form changes it there too."""
        self.assertEqual(self.api("GET", "/api/parts"), json.loads((ROOT / "contract" / "parts.json").read_text()))

    def test_every_answer_fits_its_example(self):
        tv, films = self.tv, self.films
        site = self.connect(self.client())
        self.connect(self.site())
        key = self.api("POST", "/api/keys", {"name": "x"})
        door = self.api("POST", "/api/connections/door", {"part": "plex"})
        real = {
            "/media/tv": tv, "/media/films": films, "%2Fmedia": tv, '"/media"': json.dumps(os.path.dirname(tv)),
            "http://192.0.2.10:8080": self.world.key("sabnzbd")["address"], "example-key": self.world.key("sabnzbd")["key"], "http://192.0.2.10:32400": self.world.key("plex")["address"],
            "correct horse": "correct horse battery", "Robin": "rowan", "t-5d0c2f": door["ticket"], "/connections/3": "/connections/{}".format(site["id"]), "/keys/2": "/keys/{}".format(key["id"]),
        }
        mine = ("/api/state", "/api/setup", "/api/session", "/api/owner", "/api/keys", "/api/folders", "/api/browse", "/api/parts", "/api/connections", "/api/quality", "/api/languages", "/api/advanced", "/api/health")
        seen = 0
        for row in json.loads((ROOT / "contract" / "index.json").read_text()):
            method, path = row["ask"].split(" ")
            if not path.startswith(mine) or path == "/api/setup/owner" or (method, path) == ("DELETE", "/api/session") or "door" in str(row.get("when")) or "elsewhere" in str(row.get("when")):
                continue
            body = json.dumps(row.get("body")) if "body" in row else None
            path, body = with_real(path, real), body and with_real(body, real)
            body = body and json.loads(body)
            if body and "id" in body:
                body["id"] = site["id"]
            if row["ask"].startswith("POST /api/connections/order"):
                body = {"ids": [c["id"] for c in self.all() if c["role"] == "source"]}
            with self.subTest(row["ask"], when=row.get("when")):
                a = self.api.ask(method, path, body)
                self.assertEqual(a.status, row.get("status", 200), a)
                self.fits(a.json, json.loads((ROOT / "contract" / row["answer"]).read_text()), row["ask"])
                seen += 1
            if method == "DELETE" and "connections" in path:
                site = self.connect(self.client())
                real["/connections/3"] = "/connections/{}".format(site["id"])
        self.assertGreater(seen, 30)


if __name__ == "__main__":
    unittest.main()
