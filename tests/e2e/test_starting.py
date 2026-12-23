"""The first thing a server has to do: start, answer, stop when asked, and survive being killed."""
import os
import socket
import subprocess
import unittest

from harness import BIN, E2E, Client, call


class Starting(E2E):
    def test_a_new_server_waits_for_its_owner(self):
        s = self.api("GET", "/api/state")
        self.assertEqual((s["setup"], s["signed_in"]), ("owner", False))
        self.assertTrue(s["version"])

    def test_a_change_needs_the_header(self):
        a = self.api.ask("POST", "/api/setup/owner", {"name": "rowan", "password": "correct horse battery"}, headers={"X-Arrtery": None})
        self.assertEqual(a.status, 403)
        self.assertEqual(a.json["error"]["code"], "no_header")
        self.assertEqual(self.api("GET", "/api/state")["setup"], "owner")

    def test_an_address_that_is_not_there(self):
        self.assertEqual(self.api("GET", "/api/nowhere", status=404)["error"], {"code": "nothing", "said": "This part of arrtery is not built yet.", "field": None})
        self.assertEqual(self.api("GET", "/nowhere", status=404)["error"]["said"], "There is nothing here.")
        self.assertEqual(self.api("DELETE", "/api/state", status=405)["error"]["code"], "wrong_method")

    def test_it_stops_when_asked(self):
        self.server.stop()
        self.assertFalse(self.server.alive())
        self.assertEqual(self.server.running.process.returncode, 0)
        self.assertIn("arrtery has stopped", self.server.tail())

    def test_the_folder_is_private(self):
        self.assertEqual(os.stat(self.server.home).st_mode & 0o777, 0o700)
        found = [os.path.join(d, f) for d, _, files in os.walk(self.server.home) for f in files if ".db" in f]
        self.assertTrue(found)
        self.assertEqual([f for f in found if os.stat(f).st_mode & 0o077], [])

    def test_it_asks_nobody_by_itself(self):
        self.never(lambda: self.world("requests"), wait=1)


class Refusing(E2E):
    """What keeps it from starting is said in one line, and it ends."""
    starts = False

    def refused(self, *flags, **env):
        r = subprocess.run([BIN] + list(flags), env=dict(self.server.env, **env), capture_output=True, text=True, timeout=20)
        self.assertEqual(r.returncode, 1, r.stderr)
        said = [line for line in r.stderr.splitlines() if " problem: " in line and "app is not in" not in line]
        self.assertEqual(len(said), 1, r.stderr)
        return said[0]

    def test_a_port_that_is_taken(self):
        with socket.socket() as s:
            s.bind(("127.0.0.1", 0))
            s.listen(1)
            port = str(s.getsockname()[1])
            self.assertIn("cannot listen on port " + port, self.refused("--port", port))

    def test_two_with_one_folder(self):
        self.server.start()
        self.assertIn("Another arrtery is using", self.refused("--port", "0"))
        self.assertTrue(self.server.alive())

    def test_a_folder_it_may_not_use(self):
        there = os.path.join(self.folder, "file")
        open(there, "w").close()
        self.assertIn("cannot use its folder", self.refused("--home", there))

    def test_a_database_that_is_none(self):
        os.makedirs(self.server.home)
        with open(os.path.join(self.server.home, "arrtery.db"), "wb") as f:
            f.write(b"this is not a database, whatever its name says" * 100)
        self.refused()


@unittest.skip("signing in is not written yet: milestone 1")
class Owner(E2E):
    """These follow docs/api.md."""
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

    def test_being_killed_forgets_nothing(self):
        self.owner()
        self.server.restart()
        self.assertTrue(self.api("GET", "/api/state")["signed_in"])

    def test_rubbish_is_a_400_and_not_the_end(self):
        for body in (b"{", b"[]", b'{"name": 7}', b"\xff\xfe", b""):
            with self.subTest(body):
                a = call(self.server.port, "POST", "/api/setup/owner", body, {"X-Arrtery": "1", "Content-Type": "application/json"})
                self.assertEqual(a.status, 400, a)
        self.assertTrue(self.server.alive())


if __name__ == "__main__":
    unittest.main()
