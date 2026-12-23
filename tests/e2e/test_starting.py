"""The first thing a server has to do: start, know its owner, and survive being killed.

These follow docs/api.md. They are skipped, out loud, until server/app exists.
"""
import os
import unittest

from harness import E2E, Client, call


class Starting(E2E):
    def test_a_new_server_waits_for_its_owner(self):
        s = self.api("GET", "/api/state")
        self.assertEqual((s["setup"], s["signed_in"]), ("owner", False))
        self.assertTrue(s["version"])

    def test_the_owner_can_be_set_once(self):
        self.owner()
        s = self.api("GET", "/api/state")
        self.assertTrue(s["signed_in"])
        self.assertNotEqual(s["setup"], "owner")
        a = Client(self.server).ask("POST", "/api/setup/owner", {"name": "intruder", "password": "let me in please"})
        self.assertIn(a.status, (403, 409))
        self.assertTrue(a.json["error"]["said"])

    def test_signing_in_and_out(self):
        self.owner()
        other = Client(self.server)
        other("GET", "/api/titles", status=401)
        other("POST", "/api/session", {"name": "rowan", "password": "wrong"}, status=401)
        other("POST", "/api/session", {"name": "rowan", "password": "correct horse battery"})
        other("DELETE", "/api/session")
        self.assertFalse(other("GET", "/api/state")["signed_in"])

    def test_a_change_needs_the_header(self):
        a = self.api.ask("POST", "/api/setup/owner", {"name": "rowan", "password": "correct horse battery"}, headers={"X-Arrtery": None})
        self.assertEqual(a.status, 403)
        self.assertEqual(self.api("GET", "/api/state")["setup"], "owner")

    def test_being_killed_forgets_nothing(self):
        self.owner()
        self.server.restart()
        self.assertTrue(self.api("GET", "/api/state")["signed_in"])

    def test_it_stops_when_asked(self):
        self.server.stop()
        self.assertFalse(self.server.alive())

    def test_the_folder_is_private(self):
        self.owner()
        loose = [os.path.join(d, f) for d, _, files in os.walk(self.server.home) for f in files if ".db" in f and os.stat(os.path.join(d, f)).st_mode & 0o077]
        self.assertEqual(loose, [])

    def test_nobody_outside_is_asked_anything(self):
        self.owner()
        self.never(lambda: self.world("requests?unknown=1"), wait=1)

    def test_rubbish_is_a_400_and_not_the_end(self):
        for body in (b"{", b"[]", b'{"name": 7}', b"\xff\xfe", b""):
            with self.subTest(body):
                a = call(self.server.port, "POST", "/api/setup/owner", body, {"X-Arrtery": "1", "Content-Type": "application/json"})
                self.assertEqual(a.status, 400, a)
        self.assertTrue(self.server.alive())


if __name__ == "__main__":
    unittest.main()
