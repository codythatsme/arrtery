"""The owner, their browsers and their keys, and everybody who is not the owner."""
import concurrent.futures
import http.client
import json
import os
import re
import sqlite3
import threading
import time
import unittest

from harness import E2E, Client, Server, call

OWNER = {"name": "rowan", "password": "correct horse battery"}


class Owner(E2E):
    """These follow docs/api.md."""
    def test_the_owner_can_be_set_once(self):
        self.assertEqual(self.owner(), {"name": "rowan"})
        s = self.api("GET", "/api/state")
        self.assertTrue(s["signed_in"])
        self.assertEqual(s["setup"], "folders")
        a = Client(self.server).ask("POST", "/api/setup/owner", {"name": "intruder", "password": "let me in please"})
        self.assertEqual((a.status, a.json["error"]["code"]), (409, "taken"))
        self.assertTrue(a.json["error"]["said"])
        self.assertEqual(self.api("GET", "/api/owner"), {"name": "rowan"})

    def test_two_at_once_make_one_owner(self):
        def make(n):
            return Client(self.server).ask("POST", "/api/setup/owner", {"name": "person {}".format(n), "password": "correct horse battery"}).status
        with concurrent.futures.ThreadPoolExecutor(8) as pool:
            self.assertEqual(sorted(pool.map(make, range(8))), [200] + [409] * 7)

    def test_signing_in_and_out(self):
        self.owner()
        other = Client(self.server)
        self.assertEqual(other("GET", "/api/titles", status=401)["error"]["code"], "signed_out")
        wrong = other("POST", "/api/session", {"name": "rowan", "password": "wrong"}, status=401)
        self.assertEqual(wrong["error"]["code"], "wrong_password")
        self.assertEqual(wrong["error"]["field"], "password")
        # A phone writes a capital, and a space behind it.
        self.assertEqual(other("POST", "/api/session", {"name": "Rowan ", "password": "correct horse battery"}), {"name": "rowan"})
        self.assertTrue(other("GET", "/api/state")["signed_in"])
        was = dict(other.cookies)
        other("DELETE", "/api/session")
        self.assertFalse(other("GET", "/api/state")["signed_in"])
        # The cookie is worth nothing any more, whoever kept it. Other browsers stay signed in.
        other.cookies = was
        self.assertFalse(other("GET", "/api/state")["signed_in"])
        self.assertTrue(self.api("GET", "/api/state")["signed_in"])

    def test_being_killed_forgets_nothing(self):
        self.owner()
        key = self.api("POST", "/api/keys", {"name": "script"})["key"]
        self.server.restart()
        self.assertTrue(self.api("GET", "/api/state")["signed_in"])
        script = Client(self.server)
        script.key = key
        self.assertTrue(script("GET", "/api/state")["signed_in"])

    def test_rubbish_is_a_400_and_not_the_end(self):
        for body in (b"{", b"[]", b'{"name": 7}', b"\xff\xfe", b"", b'{"name": "x"}', b"null", b"[" * 60000):
            with self.subTest(body[:9]):
                a = call(self.server.port, "POST", "/api/setup/owner", body, {"X-Arrtery": "1", "Content-Type": "application/json"})
                self.assertEqual(a.status, 400, a)
                self.assertEqual(set(a.json["error"]), {"code", "said", "field"})
        self.assertEqual(self.api("GET", "/api/state")["setup"], "owner")
        self.assertTrue(self.server.alive())

    def test_what_is_too_long_is_not_read(self):
        a = call(self.server.port, "POST", "/api/session", b'{"name": "' + b"x" * 200000 + b'"}', {"X-Arrtery": "1"})
        self.assertEqual(a.status, 413)

    def test_a_name_and_a_password_that_will_not_do(self):
        for name, password, field in (("", "correct horse", "name"), ("  ", "correct horse", "name"), ("a\nb", "correct horse", "name"), ("x" * 61, "correct horse", "name"),
                                      ("rowan", "short", "password"), ("rowan", "password", "password"), ("rowan oak", "Rowan Oak", "password")):
            with self.subTest(name=name, password=password):
                a = self.api.ask("POST", "/api/setup/owner", {"name": name, "password": password})
                self.assertIn(a.status, (400, 422))
                self.assertEqual(a.json["error"]["field"], field)
        self.assertEqual(self.api("GET", "/api/state")["setup"], "owner")
        # Nothing else is asked of one.
        self.owner(name="Zoë", password="zes koeien in de wei")
        self.assertEqual(Client(self.server)("POST", "/api/session", {"name": "zoe\u0308", "password": "zes koeien in de wei"}), {"name": "Zoë"})


class FirstHour(E2E):
    """arrtery cannot see who is asking, so a stranger who comes later finds the door shut."""
    def test_after_an_hour_it_wants_to_be_restarted(self):
        self.assertIn("within the hour", self.server.tail())
        self.world("clock", advance="59m")
        self.world("clock", advance="2m")
        a = self.api.ask("POST", "/api/setup/owner", OWNER)
        self.assertEqual((a.status, a.json["error"]["code"]), (403, "too_late"))
        self.assertIn("Restart arrtery", a.json["error"]["said"])
        self.assertEqual(self.api("GET", "/api/state")["setup"], "owner")
        self.server.restart(gently=True)
        self.owner()

    def test_just_in_time(self):
        self.world("clock", advance="58m")
        self.owner()


class Steps(E2E):
    def test_setup_carries_on_where_it_was(self):
        self.owner()
        for step in ("media_server", "source", "grabber"):
            self.assertEqual(self.api("POST", "/api/setup/step", {"at": step}), {})
        self.server.restart()
        self.assertEqual(self.api("GET", "/api/state")["setup"], "grabber")
        self.api("POST", "/api/setup/step", {"at": "folders"})
        self.assertEqual(self.api("GET", "/api/state")["setup"], "folders")
        self.api("POST", "/api/setup/step", {"at": "done"})
        # A page left open somewhere cannot begin it again for everybody.
        self.assertEqual(self.api("POST", "/api/setup/step", {"at": "source"}, status=409)["error"]["code"], "done")
        self.api("POST", "/api/setup/step", {"at": "done"})
        self.assertEqual(self.api("GET", "/api/state")["setup"], "done")

    def test_no_step_leads_around_the_owner(self):
        stranger = Client(self.server)
        for owned in (False, True):
            if owned:
                self.owner()
            for step in ("owner", "folders", "done", "nonsense", ""):
                with self.subTest(owned=owned, step=step):
                    self.assertEqual(stranger("POST", "/api/setup/step", {"at": step}, status=401)["error"]["code"], "signed_out")
        for step in ("owner", "nonsense", "", "Done", "folders "):
            self.assertEqual(self.api("POST", "/api/setup/step", {"at": step}, status=400)["error"]["field"], "at")
        self.assertEqual(self.api("GET", "/api/state")["setup"], "folders")
        self.assertEqual(stranger("POST", "/api/setup/owner", {"name": "intruder", "password": "let me in please"}, status=409)["error"]["code"], "taken")


class Strangers(E2E):
    def test_every_address_asks_who_you_are(self):
        self.owner()
        api = open(os.path.join(os.path.dirname(__file__), "..", "..", "docs", "api.md"), encoding="utf-8").read()
        rows = re.findall(r"(?m)^\| ((?:`[A-Z ]+`)) \| `(/api/[^`?]*)", api)
        self.assertGreater(len(rows), 30)
        tokens = [{}, {"Cookie": "arrtery=1." + "x" * 43}, {"Authorization": "Bearer arrtery-1-" + "x" * 43}, {"Authorization": "Basic cm93YW46eA=="}]
        asked = 0
        for methods, path in rows:
            for method in methods.strip("`").split():
                path = re.sub(r"\{[^}]*\}", "7", path)
                if (method, path) in (("GET", "/api/state"), ("POST", "/api/setup/owner"), ("POST", "/api/session")):
                    continue
                with self.subTest(method=method, path=path):
                    a = Client(self.server).ask(method, path, {} if method != "GET" else None, headers=tokens[asked % len(tokens)])
                    self.assertEqual((a.status, a.json["error"]["code"]), (401, "signed_out"))
                    asked += 1
        self.assertGreater(asked, 35)

    def test_only_the_app_can_change_something(self):
        """What a page of another site could make a browser send, with its cookies along."""
        self.owner()
        here = "127.0.0.1:{}".format(self.server.port)
        for headers, status in (
            ({"X-Arrtery": None}, 403),
            ({"X-Arrtery": "0"}, 403),
            ({"Origin": "https://evil.example"}, 403),
            ({"Origin": "null"}, 403),
            ({"Origin": "http://127.0.0.1:1"}, 403),
            ({"Sec-Fetch-Site": "cross-site", "Origin": "http://" + here}, 403),
            ({"Sec-Fetch-Site": "same-site", "Origin": "http://" + here}, 403),
            ({"Origin": "http://" + here}, 200),
            ({"Sec-Fetch-Site": "same-origin", "Origin": "https://arrtery.example"}, 200),       # a proxy that moved the name
            ({"X-Forwarded-Host": "arrtery.example", "Origin": "https://arrtery.example"}, 200),
            ({}, 200),
        ):
            with self.subTest(headers):
                a = self.api.ask("POST", "/api/setup/step", {"at": "source"}, headers=headers)
                self.assertEqual(a.status, status, a)

    def test_every_answer_carries_safe_headers(self):
        self.owner()
        for path in ("/api/state", "/api/nowhere", "/nowhere", "/api/owner"):
            a = self.api.ask("GET", path)
            self.assertEqual(a.headers["X-Content-Type-Options"], "nosniff")
            self.assertEqual(a.headers["X-Frame-Options"], "DENY")
            self.assertEqual(a.headers["Content-Security-Policy"], "default-src 'none'; frame-ancestors 'none'")
            self.assertEqual(a.headers["Cache-Control"] if "nowhere" not in path else "no-store", "no-store")
            self.assertIsNone(a.headers["Access-Control-Allow-Origin"])


class Sessions(E2E):
    def cookie_of(self, headers=None):
        a = Client(self.server).ask("POST", "/api/session", OWNER, headers=headers)
        self.assertEqual(a.status, 200, a)
        # Behind the name is which arrtery it is, so that two of them on one machine keep out of each other's way.
        return {c.split("=")[0].rsplit("-", 1)[0]: c for c in a.headers.get_all("Set-Cookie")}

    def test_what_the_cookie_says(self):
        self.owner()
        plain = self.cookie_of()["arrtery"]
        for bit in ("Path=/", "HttpOnly", "SameSite=Strict", "Max-Age=5184000"):
            self.assertIn(bit, plain)
        self.assertNotIn("Secure", plain)
        # By https it is protected, and has another name: an unprotected page could not replace it.
        for headers in ({"X-Forwarded-Proto": "https"}, {"Forwarded": "for=192.0.2.1;proto=https"}, {"Origin": "https://arrtery.example", "Sec-Fetch-Site": "same-origin"}):
            with self.subTest(headers):
                c = self.cookie_of(headers)["__Host-arrtery"]
                self.assertIn("; Secure", c)
                self.assertIn("HttpOnly", c)
                a = call(self.server.port, "GET", "/api/state", headers={"Cookie": c.split(";")[0]})
                self.assertTrue(a.json["signed_in"])

    def test_two_of_them_on_one_machine(self):
        """A browser sends the cookies of a machine to every port of it."""
        self.owner()
        folder = os.path.join(self.folder, "two")
        os.makedirs(folder)
        two = Server(folder)
        self.addCleanup(two.kill)
        two.start()
        browser = Client(self.server)
        browser("POST", "/api/session", OWNER)
        browser.server = two
        self.assertFalse(browser("GET", "/api/state")["signed_in"])
        browser("POST", "/api/setup/owner", {"name": "imke", "password": "another long sentence"})
        for server, name in ((self.server, "rowan"), (two, "imke"), (self.server, "rowan")):
            browser.server = server
            self.assertEqual(browser("GET", "/api/owner"), {"name": name})
        browser("DELETE", "/api/session")
        self.assertFalse(browser("GET", "/api/state")["signed_in"])
        browser.server = two
        self.assertEqual(browser("GET", "/api/owner"), {"name": "imke"})

    def test_it_remembers_where_it_was_reached(self):
        """For the links in messages. Nobody has to say it, and the owner may."""
        self.owner()
        def by(host, **more):
            self.api("GET", "/api/state", headers=dict({"Host": host}, **more))
            return self.api("GET", "/api/address")
        # Set up on the machine itself, where that is of no use to a phone.
        self.assertEqual(by("localhost:4747"), {"address": None, "seen": None, "links": True})
        Client(self.server)("GET", "/api/state", headers={"Host": "stranger.example"})
        self.assertEqual(by("192.0.2.10:4747")["seen"], "http://192.0.2.10:4747")
        self.assertEqual(by("192.0.2.11:4747")["seen"], "http://192.0.2.10:4747", "the first one stays")
        self.assertEqual(by("127.0.0.1", **{"X-Forwarded-Host": "arrtery.example", "X-Forwarded-Proto": "https"})["seen"], "https://arrtery.example")
        self.assertEqual(self.api("PUT", "/api/address", {"address": "https://films.example/#/library"})["address"], "https://films.example")
        self.assertEqual(self.api("PUT", "/api/address", {"address": "films.example"}, status=400)["error"]["field"], "address")
        self.assertEqual(self.api("PUT", "/api/address", {"address": None, "links": False})["links"], False)
        self.assertEqual(self.api("PUT", "/api/address", {"address": None, "links": True}), {"address": None, "seen": "https://arrtery.example", "links": True})

    def test_only_a_fingerprint_is_kept(self):
        self.owner()
        key = self.api("POST", "/api/keys", {"name": "script"})["key"]
        secrets = [next(v for k, v in self.api.cookies.items() if k.startswith("arrtery-")).split(".")[1], key.split("-", 2)[2], OWNER["password"]]
        self.server.stop()
        kept = b""
        for d, _, files in os.walk(self.server.home):
            for f in files:
                with open(os.path.join(d, f), "rb") as x:
                    kept += x.read()
        kept += self.server.tail(1000).encode()
        self.assertIn(b"$argon2id$v=19$", kept)
        for s in secrets:
            self.assertGreater(len(s), 20)
            self.assertNotIn(s.encode(), kept)

    def test_it_lasts_while_it_is_used_and_no_longer(self):
        self.owner()
        idle = Client(self.server)
        idle("POST", "/api/session", OWNER)
        for _ in range(3):
            self.world("clock", advance="40d")
            a = self.api.ask("GET", "/api/owner")
            self.assertEqual(a.status, 200)
            self.assertIn("Max-Age=5184000", a.headers["Set-Cookie"])
            self.assertIsNone(self.api.ask("GET", "/api/owner").headers["Set-Cookie"], "once a day is enough")
        self.assertFalse(idle("GET", "/api/state")["signed_in"])
        # However often it is used, after a year it is over.
        for _ in range(7):
            self.world("clock", advance="40d")
            self.api.ask("GET", "/api/state")
        self.assertFalse(self.api("GET", "/api/state")["signed_in"])

    def test_a_clock_that_was_wrong_for_a_moment_signs_nobody_out(self):
        self.owner()
        self.world("clock", set="1970-01-02T00:00:00Z")
        self.assertTrue(self.api("GET", "/api/state")["signed_in"])

    def test_another_password_ends_all_other_sessions(self):
        self.owner()
        phone, laptop = Client(self.server), Client(self.server)
        phone("POST", "/api/session", OWNER)
        laptop("POST", "/api/session", OWNER)
        new = "staple battery horse"
        self.assertEqual(phone("PUT", "/api/owner", {"password": "wrong", "new": new}, status=422)["error"]["field"], "password")
        self.assertEqual(phone("PUT", "/api/owner", {"password": OWNER["password"], "new": "short"}, status=422)["error"]["field"], "new")
        self.assertTrue(laptop("GET", "/api/state")["signed_in"])
        self.assertEqual(phone("PUT", "/api/owner", {"password": OWNER["password"], "new": new}), {"name": "rowan", "keys": 0})
        self.assertTrue(phone("GET", "/api/state")["signed_in"])
        self.assertFalse(laptop("GET", "/api/state")["signed_in"])
        self.assertFalse(self.api("GET", "/api/state")["signed_in"])
        laptop("POST", "/api/session", OWNER, status=401)
        laptop("POST", "/api/session", dict(OWNER, password=new))

    def test_keys_outlive_a_password_unless_they_are_to_end_with_it(self):
        self.owner()
        script = Client(self.server)
        script.key = self.api("POST", "/api/keys", {"name": "doorbell"})["key"]
        self.api("POST", "/api/keys", {"name": "tablet"})
        self.assertEqual(self.api("PUT", "/api/owner", {"password": OWNER["password"], "new": "staple battery horse"})["keys"], 2)
        script("GET", "/api/connections")
        self.assertEqual(self.api("PUT", "/api/owner", {"password": "staple battery horse", "new": OWNER["password"], "end_keys": True})["keys"], 0)
        script("GET", "/api/connections", status=401)
        self.assertEqual(self.api("GET", "/api/keys")["keys"], [])

    def test_a_password_from_a_dearer_or_cheaper_day_still_fits(self):
        """The cost of a password goes up over the years. Whoever signs in brings theirs along."""
        self.owner()
        self.server.stop()
        db = os.path.join(self.server.home, "arrtery.db")
        with sqlite3.connect(db) as c:
            was = c.execute("SELECT password FROM owner").fetchone()[0]
            # "correct horse battery", made by Node with 2 MB and two passes.
            other = "$argon2id$v=19$m=2048,t=2,p=1$MDEyMzQ1Njc4OWFiY2RlZg$a/b4BviE4es+KzdpDPniI/Mo18n3eoBbyHgkusc077U"
            c.execute("UPDATE owner SET password = ?", (other,))
        c.close()
        self.server.start()
        Client(self.server)("POST", "/api/session", OWNER)
        self.server.stop()
        c = sqlite3.connect(db)
        now = c.execute("SELECT password FROM owner").fetchone()[0]
        c.close()
        self.assertEqual(now.split("$")[3], was.split("$")[3])
        self.assertNotEqual(now, was)


class Slowing(E2E):
    def wrong(self, who, name="rowan", password="guess"):
        return who.ask("POST", "/api/session", {"name": name, "password": password})

    def test_guessing_gets_slower_and_the_owner_still_gets_in(self):
        self.owner()
        self.world("clock", stop=1)
        stranger = Client(self.server)
        self.assertEqual([self.wrong(stranger).status for _ in range(6)], [401] * 6)
        a = self.wrong(stranger)
        self.assertEqual((a.status, a.json["error"]["code"]), (429, "slow_down"))
        self.assertEqual(a.headers["Retry-After"], "2")
        self.assertIn("2 seconds", a.json["error"]["said"])
        # Even the right one, for whoever has never been here: otherwise the answer would give it away.
        self.assertEqual(stranger.ask("POST", "/api/session", OWNER).status, 429)
        # A browser that was signed in before is counted by itself.
        self.api("DELETE", "/api/session")
        self.api("POST", "/api/session", OWNER)
        # And nobody waits longer than a minute.
        for _ in range(12):
            self.wrong(stranger)
            self.world("clock", advance=61)
        self.assertEqual(stranger.ask("POST", "/api/session", OWNER).status, 200)

    def test_a_cookie_somebody_made_up_does_not_help(self):
        self.owner()
        self.world("clock", stop=1)
        for n in range(8):
            stranger = Client(self.server)
            stranger.cookies = {next(k for k in self.api.cookies if k.startswith("arrtery_known-")): "browser{}.{}".format(n, "A" * 43)}
            last = self.wrong(stranger).status
        self.assertEqual(last, 429)

    def test_another_name_each_time_does_not_help(self):
        self.owner()
        self.world("clock", stop=1)
        stranger = Client(self.server)
        seen = [self.wrong(stranger, name="name {}".format(n)).status for n in range(34)]
        self.assertEqual(seen[:30], [401] * 30)
        self.assertEqual(seen[-1], 429)

    def test_many_who_sign_in_do_not_hold_up_the_rest(self):
        """Computing a password's fingerprint is slow on purpose. It has a line of its own."""
        self.owner()
        self.server.stop()
        with sqlite3.connect(os.path.join(self.server.home, "arrtery.db")) as c:
            # What a real build makes. A development build is not optimised and needs about a second for it.
            c.execute("UPDATE owner SET password = '$argon2id$v=19$m=65536,t=4,p=1$MDEyMzQ1Njc4OWFiY2RlZg$' || substr(password, -43)")
        c.close()
        self.server.start()
        began, slowest = time.monotonic(), 0
        with concurrent.futures.ThreadPoolExecutor(3) as pool:
            guesses = [pool.submit(self.wrong, Client(self.server), "name {}".format(n)) for n in range(3)]
            time.sleep(0.2)
            for _ in range(10):
                asked = time.monotonic()
                self.api("GET", "/api/owner")
                slowest = max(slowest, time.monotonic() - asked)
                time.sleep(0.05)
            self.assertFalse(all(g.done() for g in guesses), "they were too quick to be in anybody's way")
            self.assertEqual([g.result().status for g in guesses], [401] * 3)
        self.assertGreater(time.monotonic() - began, 1)
        self.assertLess(slowest, 0.5)


class Keys(E2E):
    def test_a_key_does_what_a_browser_does_until_it_is_dropped(self):
        self.owner()
        made = self.api("POST", "/api/keys", {"name": " Backup script "})
        self.assertEqual(set(made), {"id", "name", "key"})
        self.assertEqual(made["name"], "Backup script")
        listed = self.api("GET", "/api/keys")["keys"]
        self.assertEqual([(k["id"], k["name"], k["used"]) for k in listed], [(made["id"], "Backup script", None)])
        self.assertNotIn(made["key"], json.dumps(listed))
        script = Client(self.server)
        script.key = made["key"]
        script("POST", "/api/setup/step", {"at": "source"})
        self.assertEqual(self.api("GET", "/api/state")["setup"], "source")
        self.assertIsNotNone(self.api("GET", "/api/keys")["keys"][0]["used"])
        # A change needs the header all the same, and nobody changes the password with a key.
        self.assertEqual(script.ask("POST", "/api/setup/step", {"at": "source"}, headers={"X-Arrtery": None}).status, 403)
        self.assertEqual(script("PUT", "/api/owner", {"password": OWNER["password"], "new": "staple battery horse"}, status=403)["error"]["code"], "not_with_a_key")
        self.api("DELETE", "/api/keys/{}".format(made["id"]))
        script("GET", "/api/owner", status=401)
        self.api("DELETE", "/api/keys/{}".format(made["id"]), status=404)
        self.assertEqual(self.api("GET", "/api/keys"), {"keys": []})

    def test_what_is_almost_a_key(self):
        self.owner()
        made = self.api("POST", "/api/keys", {"name": "x"})
        front, number, secret = made["key"].split("-", 2)
        for key in ("", front, made["key"][:-1], made["key"] + "x", "{}-{}-{}".format(front, int(number) + 1, secret), "{}-0{}-{}".format(front, "9" * 40, secret), made["key"].upper(), "{}--{}".format(front, secret)):
            with self.subTest(key):
                # A key that is wrong is not mended by a cookie that is right.
                a = self.api.ask("GET", "/api/owner", headers={"Authorization": "Bearer " + key})
                self.assertEqual(a.status, 401)
        self.assertEqual(self.api.ask("GET", "/api/owner", headers={"Authorization": "bearer " + made["key"]}).status, 200)
        # A proxy with a sign-in of its own passes it on. That is nothing to us, for better or worse.
        self.assertEqual(self.api.ask("GET", "/api/owner", headers={"Authorization": "Basic cm93YW46eA=="}).status, 200)
        self.assertEqual(Client(self.server).ask("GET", "/api/owner", headers={"Authorization": "Basic cm93YW46eA=="}).status, 401)
        for name in ("", "  ", "a\nb", "x" * 61):
            self.api("POST", "/api/keys", {"name": name}, status=400)
        for number in ("0", "-1", "x", "99999999999999999999999"):
            self.api("DELETE", "/api/keys/" + number, status=404)


class Listening(E2E):
    def listen(self, who):
        """What this page hears from now on, as it comes."""
        heard, began = [], threading.Event()
        c = http.client.HTTPConnection("127.0.0.1", self.server.port, timeout=30)
        self.addCleanup(c.close)
        c.request("GET", "/api/events", headers={"Authorization": "Bearer " + who.key} if who.key else {"Cookie": who.cookie()})
        r = c.getresponse()
        self.assertEqual(r.status, 200)

        def read():
            try:
                for line in r:
                    if line.startswith(b"data:"):
                        heard.append(json.loads(line[5:]))
            except (OSError, ValueError, AttributeError):
                pass
        threading.Thread(target=read, daemon=True).start()
        began.set()
        return heard

    def test_nobody_listens_without_signing_in(self):
        a = self.api.ask("GET", "/api/events")
        self.assertEqual((a.status, a.json["error"]["code"]), (401, "signed_out"))

    def test_signing_out_ends_what_a_page_hears(self):
        self.owner()
        other = Client(self.server)
        other("POST", "/api/session", OWNER)
        mine, theirs = self.listen(self.api), self.listen(other)

        def ring():
            self.api("POST", "/api/keys", {"name": "bell"})
        self.eventually(lambda: ring() or (mine and theirs), what="both to hear something")
        other("DELETE", "/api/session")
        time.sleep(0.3)
        before, had = len(mine), len(theirs)
        ring()
        self.eventually(lambda: len(mine) > before)
        self.never(lambda: len(theirs) > had, wait=0.5)

    def test_a_key_that_is_dropped_hears_nothing_more(self):
        self.owner()
        script = Client(self.server)
        made = self.api("POST", "/api/keys", {"name": "doorbell"})
        script.key = made["key"]
        mine, theirs = self.listen(self.api), self.listen(script)

        def ring():
            self.api("POST", "/api/keys", {"name": "bell"})
        self.eventually(lambda: ring() or (mine and theirs), what="both to hear something")
        self.api("DELETE", "/api/keys/{}".format(made["id"]))
        time.sleep(0.3)
        before, had = len(mine), len(theirs)
        ring()
        self.eventually(lambda: len(mine) > before)
        self.never(lambda: len(theirs) > had, wait=0.5)


if __name__ == "__main__":
    unittest.main()
