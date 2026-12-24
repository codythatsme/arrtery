"""The first thing a server has to do: start, answer, stop when asked, and survive being killed."""
import os
import socket
import subprocess
import unittest

from harness import BIN, E2E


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
        self.owner()
        self.assertEqual(self.api("GET", "/api/nowhere", status=404)["error"], {"code": "not_built", "said": "This part of arrtery is not built yet.", "field": None})
        self.assertEqual(self.api("GET", "/nowhere", status=404)["error"]["said"], "There is nothing here.")
        self.assertEqual(self.api("DELETE", "/api/state", status=405)["error"]["code"], "wrong_method")

    def test_it_stops_when_asked(self):
        self.server.stop()
        self.assertFalse(self.server.alive())
        self.assertEqual(self.server.running.process.returncode, 0)
        self.assertIn("arrtery has stopped", self.server.tail())

    def test_a_forgotten_password_is_mended_where_arrtery_runs(self):
        def ask(home):
            return subprocess.run([BIN, "--new-password", "--home", home], env=self.server.env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=30)
        nobody = ask(self.server.home)
        self.assertEqual((nobody.returncode, nobody.stdout), (1, ""))
        self.assertIn("no owner yet", nobody.stderr)
        self.owner()
        elsewhere = ask(self.server.home + "-other")
        self.assertEqual(elsewhere.returncode, 1)
        self.assertIn("--home FOLDER", elsewhere.stderr)
        self.assertFalse(os.path.exists(self.server.home + "-other"))
        # While it runs, as in a container.
        done = ask(self.server.home)
        self.assertEqual((done.returncode, done.stderr), (0, ""))
        new = done.stdout.splitlines()[0].rsplit(" ", 1)[1]
        self.assertEqual(self.api.ask("GET", "/api/connections").status, 401)
        self.assertEqual(self.api.ask("POST", "/api/session", {"name": "rowan", "password": "correct horse battery"}).status, 401)
        self.api("POST", "/api/session", {"name": "rowan", "password": new})
        self.assertIn("Somebody made a new password", self.api("GET", "/api/news")["news"][0]["said"])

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


if __name__ == "__main__":
    unittest.main()
