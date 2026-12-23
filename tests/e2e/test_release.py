"""The build that people run. `./dev verify` makes it; ARRTERY_RELEASE=<program> tries another one."""
import os
import sqlite3
import time
import unittest

import harness
from harness import E2E, call

RELEASE = os.environ.get("ARRTERY_RELEASE", "")


@unittest.skipUnless(RELEASE, "only ./dev verify builds what people run")
class Release(E2E):
    starts = False

    def setUp(self):
        self._dev, harness.BIN = harness.BIN, RELEASE
        self.addCleanup(setattr, harness, "BIN", self._dev)
        super().setUp()
        # Told nothing, it listens to the whole network. A test has no business there.
        self.server.env["ARRTERY_ADDRESS"] = "127.0.0.1"
        self.server.start()

    def test_it_runs_and_stops(self):
        self.assertEqual(self.api("GET", "/api/state")["setup"], "owner")
        self.server.stop()

    def test_nothing_in_the_environment_makes_it_a_development_build(self):
        # The harness gave it a pretend world and its clock. It takes no notice.
        self.assertNotIn("for development", self.server.tail())
        self.assertEqual(call(self.server.port, "POST", "/dev/ask", {"url": "https://api.tvmaze.com/"}, {"X-Arrtery": "1"}).status, 404)
        self.assertEqual(call(self.server.port, "GET", "/dev/asked").status, 404)

    def test_a_password_costs_what_it_should_and_not_more(self):
        self.owner()
        took = []
        for _ in range(4):
            began = time.monotonic()
            self.api("POST", "/api/session", {"name": "rowan", "password": "correct horse battery"})
            took.append(time.monotonic() - began)
        self.server.stop()
        c = sqlite3.connect(os.path.join(self.server.home, "arrtery.db"))
        self.assertIn("$argon2id$v=19$m=65536,t=4,p=1$", c.execute("SELECT password FROM owner").fetchone()[0])
        c.close()
        # A tenth of a second on a new Mac. A shared machine that builds Linux programs at the same time needs longer.
        print("signing in takes {:.0f} ms".format(min(took) * 1000))
        self.assertGreater(min(took), 0.03)
        self.assertLess(min(took), 3)

    def test_nobody_is_let_in_before_signing_in(self):
        a = self.api.ask("GET", "/api/events")
        self.assertEqual((a.status, a.json["error"]["code"]), (401, "signed_out"))


if __name__ == "__main__":
    unittest.main()
