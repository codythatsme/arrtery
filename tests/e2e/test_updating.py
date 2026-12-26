"""Another version of arrtery: whether there is a newer one, and what becomes of the database."""
import hashlib
import os
import pathlib
import shlex
import shutil
import sqlite3
import subprocess
import sys
import tarfile
import time
import unittest

import harness
from harness import BIN, E2E, ROOT, Client

sys.path.insert(0, str(ROOT / "tools"))
import fetch    # noqa: E402
import pack     # noqa: E402

GITHUB = "/repos/codythatsme/arrtery/releases/latest"


class Newer(E2E):
    def updates(self):
        return self.api("GET", "/api/updates")

    def test_nobody_is_asked_before_the_owner_wants_it(self):
        self.world("releases", version="99.0.0")
        self.owner()
        self.assertEqual((self.updates()["tell"], self.updates()["newest"], self.updates()["looked"]), (False, None, None))
        self.world("clock", advance="3d")
        self.eventually(lambda: self.api("GET", "/api/backups")["last"])        # the same loop came by
        self.assertEqual(self.world.asked("github"), [])

    def test_once_a_day_and_only_what_is_newer(self):
        self.owner()
        self.world("releases", version="99.1.0", kind="prerelease")
        self.assertTrue(self.api("PUT", "/api/updates", {"tell": True})["tell"])
        self.eventually(lambda: self.updates()["looked"])
        self.assertIsNone(self.updates()["newest"])
        self.world("releases", version="99.0.0")
        self.world("clock", advance="25h")
        new = self.eventually(lambda: self.updates()["newest"])
        self.assertEqual((new["version"], new["link"]), ("99.0.0", "https://github.com/codythatsme/arrtery/releases/tag/v99.0.0"))
        self.assertTrue(new["at"])
        asked = self.world.asked("github")
        self.assertEqual([a["path"] for a in asked], [GITHUB] * 2)
        self.no_strangers()
        self.assertEqual(self.api("PUT", "/api/updates", {"tell": False})["newest"], None)
        self.world("clock", advance="3d")
        last = self.api("GET", "/api/backups")["last"]
        self.eventually(lambda: self.api("GET", "/api/backups")["last"] > last - 1)
        self.assertEqual(len(self.world.asked("github")), 2)

    def test_when_github_does_not_answer_nothing_is_lost_and_it_tries_again(self):
        self.owner()
        self.world("trouble", service="github", how="error")
        self.api("PUT", "/api/updates", {"tell": True})
        self.assertIn("GitHub", self.eventually(lambda: self.updates()["snag"])["said"])
        # It is nobody's trouble but GitHub's, so nothing calls for the owner.
        self.assertIsNone(self.api("GET", "/api/health")["backups"]["snag"])
        self.world("trouble", service="github", how="fine")
        self.world("releases", version="99.0.0")
        self.world("clock", advance="5h")
        self.eventually(lambda: self.updates()["newest"])
        self.assertIsNone(self.updates()["snag"])


class FromLongAgo(E2E):
    """The database of an arrtery from milestone 1, brought through every step there has been since."""
    starts = False
    OLD = pathlib.Path(__file__).with_name("old") / "milestone-1.sql"

    def setUp(self):
        super().setUp()
        self.db = os.path.join(self.server.home, "arrtery.db")
        os.makedirs(self.server.home, 0o700)
        self.world("shelve", folder=self.films, titles=["copperwing", "marrow-and-tin"])
        self.world("shelve", folder=self.tv, titles=["sable-junction"])
        self.text = self.OLD.read_text().replace("@MEDIA@", os.path.dirname(self.films)).replace("@WORLD@", self.world.address)
        c = sqlite3.connect(self.db)
        c.executescript(self.text)
        self.was = c.execute("PRAGMA user_version").fetchone()[0]
        self.held = {t: c.execute("SELECT count(*) FROM " + t).fetchone()[0] for t in ("title", "unit", "file", "file_unit", "connection", "root", "api_key", "ident")}
        c.close()

    def versions(self, path=None):
        c = sqlite3.connect(path or self.db)
        try:
            return c.execute("PRAGMA user_version").fetchone()[0], {t: c.execute("SELECT count(*) FROM " + t).fetchone()[0] for t in self.held}
        finally:
            c.close()

    def told(self, *words, ends=0):
        r = subprocess.run([BIN] + list(words), env=self.server.env, capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, ends, r.stdout + r.stderr)
        return r.stdout + r.stderr

    def test_everything_is_still_there(self):
        self.assertEqual((self.was, self.held["title"]), (4, 3))
        self.server.start()
        self.assertIn("The database was moved on from an earlier arrtery.", self.server.tail())
        self.assertEqual(self.api("POST", "/api/session", {"name": "rowan", "password": "correct horse battery"}), {"name": "rowan"})
        self.assertEqual({t["title"]: t["status"] for t in self.api("GET", "/api/titles")["titles"]}, {"Copperwing": "here", "Marrow & Tin": "here", "Sable Junction": "here"})
        self.assertEqual({c["part"] for c in self.api("GET", "/api/connections")["connections"]}, {"tmdb", "tvmaze", "newznab", "sabnzbd", "plex"})
        q = self.api("GET", "/api/quality")
        self.assertEqual((q["tv"], q["films"]), ({"look": "720p", "size": "small"}, {"look": "4k", "size": "best"}))
        self.assertEqual(self.api("GET", "/api/languages")["subtitles"], ["en", "nl"])
        self.assertEqual([u["name"] for u in self.api("GET", "/api/recognition")["unclear"]], ["untitled folder"])
        self.assertEqual([(k["name"], k["read_only"]) for k in self.api("GET", "/api/keys")["keys"]], [("Doorbell", False)])
        script = Client(self.server)
        script.key = next(line.split()[-1] for line in self.text.splitlines() if line.startswith("-- Its key"))
        self.assertEqual(script("GET", "/api/owner"), {"name": "rowan"})
        # And it is of use: what it was connected to long ago still answers.
        self.eventually(lambda: not [c for c in self.api("GET", "/api/health")["connections"] if c["snag"]], what="every connection to be well")
        self.assertNotIn("problem:", self.server.tail(200).replace("problem: The app is not in", ""))

    def test_the_way_back(self):
        self.server.start()
        aside = os.path.join(self.server.home, "arrtery.db.before.{}".format(self.was))
        self.assertEqual(self.versions(aside), (self.was, self.held))
        self.server.restart(gently=True)
        self.assertNotIn("moved on", self.server.tail(3))
        self.server.stop()
        now, _ = self.versions()
        self.assertGreater(now, self.was)
        # An arrtery that is older than the database says what to do, word for word, and changes nothing.
        c = sqlite3.connect(self.db)
        c.execute("PRAGMA user_version = {}".format(now + 1))
        c.execute("UPDATE setting SET value = '7.1.0' WHERE name = 'version'")
        c.commit()
        c.close()
        with self.assertRaises(AssertionError) as no:
            self.server.start()
        said = str(no.exception)
        self.assertIn("last used by arrtery 7.1.0", said)
        self.assertEqual(self.versions()[0], now + 1)
        self.assertIn("last used by arrtery 7.1.0", self.told("check", ends=1))
        command = said.split("before that: arrtery ")[1].splitlines()[0]
        self.assertEqual(shlex.split(command)[1], aside)
        self.told(*shlex.split(command))
        self.assertEqual(self.versions()[0], self.was)
        self.server.start()
        self.assertEqual(self.versions()[0], now)

    @unittest.skipIf(os.geteuid() == 0, "as root it installs into /opt, and this is somebody's machine")
    def test_back_to_the_version_from_before_and_not_straight_on_again(self):
        """A bad release: install.sh put a newer one in the place of this one, and somebody wants the old one back. They do
        what is said and nothing else, and what answers in the end is the old one."""
        here, out = os.path.join(self.folder, "own home"), os.path.join(self.folder, "out")
        link = os.path.join(here, ".local", "bin", "arrtery")
        kind = fetch.MACHINE
        env = dict(self.server.env, HOME=here, PATH=os.path.dirname(link) + os.pathsep + "/usr/bin:/bin")

        def install(version, program, *args):
            shutil.rmtree(out, ignore_errors=True)
            top = os.path.join(out, "arrtery-{}-{}".format(version, kind))
            os.makedirs(top)
            program(os.path.join(top, "arrtery"))
            archive = os.path.join(out, "arrtery-{}.tar.gz".format(kind))
            with tarfile.open(archive, "w:gz") as tar:
                tar.add(top, os.path.basename(top))
            with open(archive, "rb") as f, open(archive + ".sha256", "w") as s:
                s.write(hashlib.sha256(f.read()).hexdigest())
            run("sh", str(ROOT / "install.sh"), "--from", out)

        def run(*argv, ends=0):
            # What keeps the program at home (Server.stays_home) is not for the system's own shell: a Mac without its
            # protection ends it for that.
            mine = {k: v for k, v in env.items() if argv[0] != "sh" or k not in ("DYLD_INSERT_LIBRARIES", "LD_PRELOAD")}
            r = subprocess.run(argv, env=mine, capture_output=True, text=True, timeout=60)
            self.assertEqual(r.returncode, ends, r.stdout + r.stderr)
            return r.stdout + r.stderr

        def newer(path):
            with open(path, "w") as f:
                f.write("#!/bin/sh\necho arrtery 99.0.0\n")
            os.chmod(path, 0o755)
        os.makedirs(here)
        install(pack.version(), lambda path: shutil.copy2(harness.BIN, path))
        old = os.path.realpath(link)
        self.server.start()
        self.server.stop()
        now, _ = self.versions()
        install("99.0.0", newer)
        # What the newer one does at its first start.
        aside = os.path.join(self.server.home, "arrtery.db.before.{}".format(now))
        shutil.copy2(self.db, aside)
        c = sqlite3.connect(self.db)
        c.execute("PRAGMA user_version = {}".format(now + 1))
        c.execute("UPDATE setting SET value = '99.0.0' WHERE name = 'version'")
        c.commit()
        c.close()
        said = run(old, ends=1)
        self.assertIn("last used by arrtery 99.0.0", said)
        # Whoever puts the database back and leaves the name as it is hears that it would all happen again.
        early = run(old, "restore", aside)
        self.assertIn("still starts another version", early)
        shutil.copy2(aside, self.db)
        c = sqlite3.connect(self.db)
        c.execute("PRAGMA user_version = {}".format(now + 1))
        c.commit()
        c.close()
        self.assertRegex(said, r"First make this version the one that .* starts: curl .*install\.sh \| sh -s -- --back Then: ")
        self.assertIn("leads to arrtery-{}-{} again".format(pack.version(), kind), run("sh", str(ROOT / "install.sh"), "--back"))
        self.assertEqual(os.path.realpath(link), old)
        restore = shlex.split(said.split(" Then: ")[1].splitlines()[0])
        self.assertEqual((os.path.basename(restore[0]), restore[2]), ("arrtery", aside))
        self.assertNotIn("--back", run(*restore))
        p = subprocess.Popen([link], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            self.eventually(lambda: self.api("GET", "/api/state")["version"] == pack.version(), what="the old one to answer")
        finally:
            p.terminate()
            p.wait(20)

    def test_killed_in_the_middle_it_begins_again(self):
        """A step is all or nothing, and the copy is whole before the first of them."""
        for wait in (0.0, 0.02, 0.05, 0.1, 0.2):
            p = subprocess.Popen([BIN], env=self.server.env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            time.sleep(wait)
            p.kill()
            p.wait()
            version, held = self.versions()
            self.assertEqual(held["file"], self.held["file"])
            self.assertGreaterEqual(version, self.was)
        self.server.start()
        self.assertEqual(self.versions()[1]["file"], self.held["file"])


if __name__ == "__main__":
    unittest.main()
