"""The build that people run. `./dev verify` makes it; ARRTERY_RELEASE=<program> tries another one.

It does not know the pretend world, on purpose, and would ask real sites as soon as it has an owner. So nothing here may
start it before `stays_home`."""
import os
import re
import sqlite3
import subprocess
import tarfile
import time
import unittest

import harness
from harness import E2E, Client, call
from test_updating import FromLongAgo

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
        self.server.stays_home()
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


PACKED = os.environ.get("ARRTERY_PACKED", "")


@unittest.skipUnless(PACKED, "only ./dev verify packs what people download")
class Shipped(E2E):
    """The archive as somebody gets it: installed by install.sh into a home of the test's own, and started from there."""
    starts = False

    def setUp(self):
        self._dev = harness.BIN
        self.addCleanup(setattr, harness, "BIN", self._dev)
        # Whoever makes a release has no development build, and does not need one.
        harness.BIN = str(harness.ROOT / "install.sh")
        super().setUp()
        self.home = self.folder
        env = {"HOME": self.home, "PATH": os.environ["PATH"]}
        r = subprocess.run(["/bin/sh", str(harness.ROOT / "install.sh"), "--from", PACKED], env=env, capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        harness.BIN = os.path.join(self.home, ".local", "bin", "arrtery")
        self.server.env.update(env, ARRTERY_ADDRESS="127.0.0.1")
        for name in ("ARRTERY_WEB", "ARRTERY_HOME"):
            self.server.env.pop(name, None)
        self.server.home = os.path.join(self.home, ".arrtery")
        self.server.stays_home()

    def told(self, *words, ends=0):
        r = subprocess.run([harness.BIN] + list(words), env=self.server.env, capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, ends, r.stdout + r.stderr)
        return r.stdout

    def test_started_by_its_name_it_finds_everything_it_came_with(self):
        self.server.start()
        self.assertNotIn("problem:", self.server.tail())
        page = call(self.server.port, "GET", "/")
        self.assertEqual((page.status, page.headers["Content-Type"]), (200, "text/html; charset=utf-8"))
        self.assertIn(b"SIL OPEN FONT LICENSE", call(self.server.port, "GET", "/licences.txt").body)
        self.owner()
        build = self.api("GET", "/api/state")["build"]
        head = subprocess.run(["git", "rev-parse", "HEAD"], cwd=harness.ROOT, capture_output=True, text=True).stdout.strip()
        self.assertEqual(build["commit"].rstrip("+"), head)
        self.assertIn(head[:12], self.told("version"))
        # Nobody has connected anything, so these two are all it ever wants to talk to by itself.
        said = self.told("check", ends=1)
        self.assertIn("is running, and answers", said)
        self.assertIn("WRONG  TVmaze: There is no api.tvmaze.com, or this machine cannot look up names", said)
        # 192.0.2.1 is nobody: it only finds out which way a packet to somewhere would leave, and sends none.
        self.assertEqual(set(self.server.wanted()) - {"api.themoviedb.org", "192.0.2.1"}, {"api.tvmaze.com"})
        self.told("backup")
        self.server.stop()

    def test_a_service_starts_it_by_the_name_that_stays(self):
        said = self.told("service", "install", "--show", "--root", os.path.join(self.folder, "root"))
        self.assertIn(harness.BIN, said)
        self.assertNotIn("/arrtery-0", said)


@unittest.skipUnless(PACKED, "only ./dev verify packs what people download")
class Unpacked(FromLongAgo):
    """Nothing but the archive, unpacked into a folder of its own, for somebody who has no compiler and never saw this
    repository: from the first run to the day when it has to come back from a backup. And one who had it from the beginning."""
    test_everything_is_still_there = test_the_way_back = test_killed_in_the_middle_it_begins_again = None

    def setUp(self):
        self.addCleanup(setattr, harness, "BIN", harness.BIN)
        super().setUp()
        archive = next(os.path.join(PACKED, f) for f in sorted(os.listdir(PACKED)) if re.fullmatch(r"arrtery-(macos|linux)-\w+\.tar\.gz", f))
        there = os.path.join(self.folder, "unpacked")
        with tarfile.open(archive) as t:
            t.extractall(there, filter="data") if hasattr(tarfile, "data_filter") else t.extractall(there)
        harness.BIN = os.path.join(there, os.listdir(there)[0], "arrtery")
        env = self.server.env
        for name in [n for n in env if n.startswith(("ARRTERY", "BLOOD", "CARGO", "RUST"))]:
            del env[name]
        env.update(HOME=os.path.join(self.folder, "nobody"), PATH="/usr/bin:/bin:/usr/sbin:/sbin", ARRTERY_ADDRESS="127.0.0.1", ARRTERY_PORT=str(self.server.port))
        self.at(self.server.home)
        self.server.stays_home()

    def at(self, home):
        """From the next start on this is its folder."""
        self.server.home = self.server.env["ARRTERY_HOME"] = home

    def told(self, *words, ends=0):
        r = subprocess.run([harness.BIN] + list(words), env=self.server.env, capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, ends, r.stdout + r.stderr)
        return r.stdout + r.stderr

    def everything(self):
        """What somebody has set up. How the connections are just now is something else."""
        all = {path: self.api("GET", path) for path in ("/api/owner", "/api/keys", "/api/quality", "/api/languages", "/api/connections")}
        for c in all["/api/connections"]["connections"]:
            del c["snag"]
        return all

    def test_a_first_run_a_backup_and_another_machine(self):
        self.at(os.path.join(self.folder, "one"))
        self.server.start()
        self.assertEqual(self.api("GET", "/api/state")["setup"], "owner")
        self.assertIn(b"<html", call(self.server.port, "GET", "/").body)
        self.owner()
        self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})
        self.api("PUT", "/api/languages", {"subtitles": ["nl"], "sound": None})
        self.api("PUT", "/api/quality", {"tv": {"look": "720p", "size": "small"}, "films": {"look": "4k", "size": "best"}})
        c = self.world.key("qbittorrent")
        self.api("POST", "/api/connections", {"part": "qbittorrent", "settings": {"address": c["address"], "name": c["name"], "password": c["password"]}})
        self.api("POST", "/api/keys", {"name": "Doorbell"})
        self.api("POST", "/api/setup/step", {"at": "done"})
        self.eventually(lambda: self.api("GET", "/api/folders")["films"]["videos"] == 2, what="its films to be counted")
        was = self.everything()
        # It is started again, and goes on. Whoever was signed in still is.
        self.server.restart(gently=True)
        self.assertEqual(self.everything(), was)
        saved = os.path.join(self.folder, "saved.db")
        self.told("backup", saved)
        self.server.stop()
        # Another machine, with nothing on it.
        self.at(os.path.join(self.folder, "two"))
        self.told("restore", saved)
        self.server.start()
        self.api("POST", "/api/session", {"name": "rowan", "password": "correct horse battery"})
        self.assertEqual(self.everything(), was)
        # And there somebody has forgotten the password.
        password = re.search(r"password is:\s+(\S+)", self.told("owner", "reset")).group(1)
        self.assertFalse(self.api("GET", "/api/state")["signed_in"])
        self.api("POST", "/api/session", {"name": "rowan", "password": password})
        self.assertEqual(self.everything(), was)
        self.assertEqual({h for h in self.server.wanted() if not h.startswith("192.0.2.")} - {"api.themoviedb.org", "api.tvmaze.com"}, set())

    def test_somebody_who_had_it_from_the_beginning(self):
        self.server.start()
        self.assertIn("The database was moved on from an earlier arrtery.", self.server.tail())
        self.assertEqual(self.api("POST", "/api/session", {"name": "rowan", "password": "correct horse battery"}), {"name": "rowan"})
        self.assertEqual({t["title"]: t["status"] for t in self.api("GET", "/api/titles")["titles"]}, {"Copperwing": "here", "Marrow & Tin": "here", "Sable Junction": "here"})
        self.assertEqual({c["part"] for c in self.api("GET", "/api/connections")["connections"]}, {"tmdb", "tvmaze", "newznab", "sabnzbd", "plex"})
        script = Client(self.server)
        script.key = next(line.split()[-1] for line in self.text.splitlines() if line.startswith("-- Its key"))
        self.assertEqual(script("GET", "/api/owner"), {"name": "rowan"})
        # What it was connected to at home still answers. The two outside cannot be reached from in here.
        home = lambda: {c["part"]: c["snag"] for c in self.api("GET", "/api/health")["connections"] if c["part"] in ("newznab", "sabnzbd", "plex")}
        self.eventually(lambda: list(home().values()) == [None] * 3, what="every connection at home to be well: {}".format(home()))


del FromLongAgo
if __name__ == "__main__":
    unittest.main()
