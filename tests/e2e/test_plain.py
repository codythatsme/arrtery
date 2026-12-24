"""/plain: signing in and seeing how everything is, for when the app cannot load. No script, no picture, no other file."""
import os
import re
import urllib.parse

from harness import E2E, call

GOOD = {"name": "rowan", "password": "correct horse battery"}


class Plain(E2E):
    def ask(self, method="GET", data=None, **headers):
        """As a browser does: a form, with where it came from."""
        h = {k.replace("_", "-"): v for k, v in headers.items() if v}
        if method == "POST":
            h.setdefault("Origin", self.server.address)
            h.setdefault("Content-Type", "application/x-www-form-urlencoded")
        if self.api.cookies:
            h.setdefault("Cookie", self.api.cookie())
        a = call(self.server.port, method, "/plain", urllib.parse.urlencode(data).encode() if data else None, {k: v for k, v in h.items() if v != "none"})
        for c in a.headers.get_all("Set-Cookie") or []:
            k, _, v = c.split(";")[0].partition("=")
            self.api.cookies[k] = v
        a.text = a.body.decode()
        return a

    def test_signing_in_by_a_form_and_out_again(self):
        self.assertIn("Nobody lives here yet", self.ask().text)
        self.owner(**GOOD)
        self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})
        self.api.cookies.clear()
        a = self.ask()
        self.assertEqual((a.status, a.headers["Content-Type"]), (200, "text/html; charset=utf-8"))
        self.assertIn('type="password"', a.text)
        self.assertNotIn(self.films, a.text)
        wrong = self.ask("POST", dict(GOOD, name='<b>"rowan', password="wrong"))
        self.assertEqual(wrong.status, 401)
        self.assertIn("That name and password do not go together.", wrong.text)
        self.assertIn("&lt;b&gt;&quot;rowan", wrong.text)
        self.assertNotIn("<b>\"rowan", wrong.text)
        a = self.ask("POST", GOOD)
        self.assertEqual((a.status, a.headers["Location"], a.body), (303, "plain", b""))
        a = self.ask()
        self.assertIn("Everything works.", a.text)
        self.assertIn(self.films, a.text)
        self.assertRegex(a.text, r"arrtery \d+\.\d+\.\d+\. (macOS|Linux)")
        self.assertTrue(self.api("GET", "/api/state")["signed_in"])
        a = self.ask("POST", {"leave": "yes"})
        self.assertEqual(a.status, 303)
        self.assertIn('type="password"', self.ask().text)

    def test_it_needs_nothing_else(self):
        text = self.ask().text
        self.assertNotRegex(text, r"<script|<img|<link|url\(|@import| on\w+=")
        policy = self.ask().headers["Content-Security-Policy"]
        self.assertIn("default-src 'none'", policy)
        self.assertIn("form-action 'self'", policy)

    def test_only_our_own_page_may_send_it(self):
        self.owner(**GOOD)
        self.api.cookies.clear()
        for headers in ({"Origin": "https://evil.example"}, {"Origin": "null"}, {"Origin": "none"}, {"Sec_Fetch_Site": "cross-site"}, {"Sec_Fetch_Site": "same-site"}):
            with self.subTest(headers):
                a = self.ask("POST", GOOD, **headers)
                self.assertEqual((a.status, a.json["error"]["code"]), (403, "from_elsewhere"))
                self.assertFalse(self.api.cookies)
        self.assertEqual(self.ask("POST", GOOD, Sec_Fetch_Site="same-origin").status, 303)
        # A proxy with https that asks us by another name, and says nothing about it.
        self.assertEqual(self.ask("POST", GOOD, Sec_Fetch_Site="same-origin", Origin="https://arrtery.example.com").status, 303)
        # The same without https, where the browser says less: then the proxy has to say what it was asked for.
        self.assertEqual(self.ask("POST", GOOD, Origin="http://arrtery.example.com").status, 403)
        self.assertEqual(self.ask("POST", GOOD, Origin="http://arrtery.example.com", X_Forwarded_Host="arrtery.example.com").status, 303)

    def test_what_is_wrong_is_said_in_words(self):
        self.owner(**GOOD)
        self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})
        k = self.world.key("sabnzbd")
        self.api("POST", "/api/connections", {"part": "sabnzbd", "settings": {"address": k["address"], "key": k["key"]}})
        self.world("trouble", service="sabnzbd", how="refuse")
        self.eventually(lambda: "One thing needs a look." in self.ask().text)
        self.assertRegex(self.ask().text, r"<b>SABnzbd</b><div class=\"wrong\">[^<]+</div>")
        self.assertNotIn(k["key"], self.ask().text)

    def test_guessing_is_as_slow_as_anywhere_else(self):
        self.owner(**GOOD)
        self.api.cookies.clear()
        seen = [self.ask("POST", dict(GOOD, password="wrong {}".format(n))).status for n in range(8)]
        self.assertIn(429, seen)
        self.assertEqual(self.ask("POST", GOOD).status, 429)

    def test_a_key_that_only_looks_does_not_open_it(self):
        self.owner(**GOOD)
        key = self.api("POST", "/api/keys", {"name": "wall", "read_only": True})["key"]
        self.api.cookies.clear()
        self.assertEqual(self.ask(Authorization="Bearer " + key).status, 403)


class NoApp(E2E):
    starts = False

    def test_without_the_app_the_front_page_leads_there(self):
        self.server.env["ARRTERY_WEB"] = os.path.join(self.folder, "nowhere")
        self.server.start()
        a = call(self.server.port, "GET", "/")
        self.assertEqual(a.status, 503)
        self.assertTrue(re.search(rb'<a href="plain">', a.body))
