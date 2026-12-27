"""What somebody at the machine can ask for: arrtery version, check, backup, restore, owner reset, service."""
import os
import plistlib
import re
import shlex
import shutil
import sqlite3
import stat
import subprocess
import sys
import time
import unittest

from harness import BIN, E2E, Client
from test_serving import make_site


class Commands(E2E):
    starts = False
    runs = True

    def setUp(self):
        super().setUp()
        # An app of its own, so that nobody has to build the real one first.
        web = os.path.join(self.folder, "web")
        make_site(web)
        self.server.env["ARRTERY_WEB"] = web
        if self.runs:
            self.server.start()

    def told(self, *words, ends=0, typed=None, **env):
        """Runs `arrtery …` beside the server, on the same folder. Answers what it said on both outputs."""
        r = subprocess.run([BIN] + list(words), env=dict(self.server.env, **env), capture_output=True, text=True, input=typed, timeout=60)
        self.assertEqual(r.returncode, ends, r.stdout + r.stderr)
        return r.stdout + r.stderr

    def connect(self, part, **settings):
        return self.api("POST", "/api/connections", {"part": part, "settings": settings})

    def sign_in(self):
        """After a backup was put back nobody is signed in any more."""
        self.assertFalse(self.api("GET", "/api/state")["signed_in"])
        self.api("POST", "/api/session", {"name": "rowan", "password": "correct horse battery"})

    def downloader(self):
        k = self.mock.key("sabnzbd")
        return self.connect("sabnzbd", address=k["address"], key=k["key"])


class Version(Commands):
    def test_it_says_which_one_it_is(self):
        said = self.told("version")
        self.assertRegex(said, r"^arrtery \d+\.\d+\.\d+\n")
        self.assertIn("SQLite 3.", said)
        self.assertIn("libcurl/", said)
        self.assertEqual(self.told("--version").split()[1], said.split()[1])

    def test_help_names_every_command(self):
        said = self.told("--help")
        for word in ("version", "check", "backup", "restore", "owner", "service", "--home", "--port"):
            self.assertIn(word, said)
        self.assertIn("unexpected argument", self.told("bakcup", ends=2))

    def test_what_it_was_made_from_is_for_the_owner(self):
        self.assertIsNone(self.api("GET", "/api/state")["build"])
        self.owner()
        build = self.api("GET", "/api/state")["build"]
        self.assertEqual((build["commit"], build["made"]), (None, None))        # nobody packed this one
        self.assertRegex(build["system"], r"^(macOS|Linux [\d.]+) on \w+$")
        self.assertRegex(build["parts"], r"^SQLite 3\.[\d.]+, curl \d+\.[\d.]+")
        looks = Client(self.server)
        looks.key = self.api("POST", "/api/keys", {"name": "wall", "read_only": True})["key"]
        self.assertIsNone(looks("GET", "/api/state")["build"])


class Checking(Commands):
    def test_everything_is_fine(self):
        self.owner()
        self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})
        self.downloader()
        self.eventually(lambda: self.api("GET", "/api/backups")["last"], what="the first backup")
        said = self.told("check")
        self.assertIn("answers at " + self.server.address.replace("127.0.0.1", "localhost"), said)
        self.assertIn("SABnzbd answers", said)
        self.assertIn("Your films are in " + self.films, said)
        self.assertIn("There is a backup from", said)
        self.assertNotIn("WRONG", said)
        self.assertIn("Everything is as it should be.", said)

    def test_what_is_wrong_is_said_and_it_ends_with_1(self):
        self.owner()
        self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})
        self.downloader()
        shutil.rmtree(self.films)
        self.mock("trouble", service="sabnzbd", how="refuse")
        os.chmod(self.server.home, 0o755)
        said = self.told("check", ends=1)
        self.assertRegex(said, r"WRONG  .*films: Disk for films not found")
        self.assertRegex(said, r"WRONG  SABnzbd: ")
        self.assertRegex(said, r"WRONG  Others on this machine can look")
        self.assertRegex(said, r"(?m)^\w+ things are wrong\.$")
        self.assertNotIn(self.mock.key("sabnzbd")["key"], said)

    def test_it_works_while_arrtery_does_not_run_and_changes_nothing(self):
        self.owner()
        self.server.stop()
        db = os.path.join(self.server.home, "arrtery.db")
        with open(db, "rb") as f:
            before = f.read()
        self.assertIn("It is not running.", self.told("check"))
        with open(db, "rb") as f:
            self.assertEqual(f.read(), before)

    def test_a_damaged_database(self):
        self.owner()
        self.server.stop()
        db = os.path.join(self.server.home, "arrtery.db")
        with open(db, "r+b") as f:
            f.seek(4096 * 3)
            f.write(b"\xaa" * 4096 * 6)
        self.assertRegex(self.told("check", ends=1), r"WRONG  .*(damaged|cannot)")

    def test_a_database_that_is_laid_out_otherwise_is_left_alone(self):
        self.owner()
        self.server.stop()
        db = os.path.join(self.server.home, "arrtery.db")

        def held():
            c = sqlite3.connect(db)
            try:
                return c.execute("SELECT name, sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY name").fetchall(), c.execute("SELECT name, password FROM owner").fetchall()
            finally:
                c.close()
        c = sqlite3.connect(db)
        c.execute("ALTER TABLE doubt ADD COLUMN said TEXT")
        c.commit()
        c.close()
        before = held()
        with self.assertRaises(AssertionError) as no:
            self.server.start()
        self.assertIn("is not a database that this arrtery can use, and nothing in it was changed.", str(no.exception))
        self.assertIn("WRONG  Its database is not one that this arrtery can use.", self.told("check", ends=1))
        self.assertIn("is not a database that this arrtery can use.", self.told("owner", "reset", ends=1))
        self.assertEqual(held(), before)

    def test_a_database_that_is_rubbish_names_the_backup_that_is_there(self):
        self.owner()
        self.eventually(lambda: self.api("GET", "/api/backups")["backups"], what="the backup of the day")
        self.told("backup")
        newest = sorted(f for f in os.listdir(os.path.join(self.server.home, "backups")) if f.endswith(".db"))[-1]
        self.server.kill()
        for f in ("arrtery.db", "arrtery.db-wal"):
            with open(os.path.join(self.server.home, f), "wb") as d:
                d.write(b"nothing of this makes any sense" * 400)
        with self.assertRaises(AssertionError) as no:
            self.server.start()
        for said in (self.told("check", ends=1), str(no.exception)):
            self.assertIn("damaged", said)
            command = re.search(r"arrtery (restore .*? --home \S+)", said).group(1)
            self.assertEqual(os.path.basename(shlex.split(command)[1]), newest)
        self.told(*shlex.split(command))
        self.server.start()
        self.sign_in()
        self.server.stop()
        # Without one it says so.
        shutil.rmtree(os.path.join(self.server.home, "backups"))
        with open(os.path.join(self.server.home, "arrtery.db"), "wb") as d:
            d.write(b"nothing of this makes any sense" * 400)
        self.assertIn("There is no backup in", self.told("check", ends=1))

    def test_only_whether_it_answers(self):
        self.assertIn("answers at", self.told("check", "--alive"))
        self.server.stop()
        self.assertIn("does not answer", self.told("check", "--alive", ends=1))

    def test_nothing_there(self):
        said = self.told("check", "--home", os.path.join(self.folder, "nowhere"), ends=1)
        self.assertIn("There is no database in", said)


class Reset(Commands):
    def test_a_new_password_for_somebody_at_the_machine(self):
        self.owner()
        key = self.api("POST", "/api/keys", {"name": "Doorbell"})["key"]
        events = self.api.events()
        self.api("POST", "/api/keys", {"name": "Another"})
        next(events)
        said = self.told("owner", "reset")
        self.assertIn("You sign in as rowan.", said)
        self.assertIn("Doorbell", said)
        password = re.search(r"password is:\s+(\S+)", said).group(1)
        self.assertGreaterEqual(len(password), 20)
        # Everybody is out at once, though it was running all the time.
        self.assertFalse(self.api("GET", "/api/state")["signed_in"])
        self.assertEqual(self.api.ask("POST", "/api/session", {"name": "rowan", "password": "correct horse battery"}).status, 401)
        self.assertEqual(self.api("POST", "/api/session", {"name": "rowan", "password": password}), {"name": "rowan"})
        script = Client(self.server)
        script.key = key
        self.assertEqual(script("GET", "/api/owner"), {"name": "rowan"})
        self.assertNotIn(password, self.server.tail(500))
        self.assertIn("Your password was reset on the server", self.api("GET", "/api/news")["news"][0]["said"])

    def test_a_page_that_was_open_hears_nothing_more(self):
        self.owner()
        old = Client(self.server)
        old("POST", "/api/session", {"name": "rowan", "password": "correct horse battery"})
        heard = old.events(wait=4)
        self.api("POST", "/api/keys", {"name": "One"})
        next(heard)
        said = self.told("owner", "reset", "--stdin", typed="a whole new sentence\n")
        self.assertNotIn("a whole new sentence", said)
        time.sleep(3)
        self.api("POST", "/api/session", {"name": "rowan", "password": "a whole new sentence"})
        self.api("POST", "/api/keys", {"name": "Two"})
        with self.assertRaises((TimeoutError, OSError, StopIteration)):
            while True:
                name, data = next(heard)
                self.assertNotIn("keys", data.get("what", []))

    def test_the_keys_can_end_too(self):
        self.owner()
        script = Client(self.server)
        script.key = self.api("POST", "/api/keys", {"name": "Doorbell"})["key"]
        self.told("owner", "reset", "--end-keys")
        self.assertEqual(script.ask("GET", "/api/owner").status, 401)

    def test_what_will_not_do(self):
        self.assertIn("no owner yet", self.told("owner", "reset", ends=1))
        self.owner()
        self.assertIn("At least 8", self.told("owner", "reset", "--stdin", typed="short\n", ends=1))
        self.assertTrue(self.api("GET", "/api/state")["signed_in"])
        self.assertIn("There is no arrtery in", self.told("owner", "reset", "--home", self.folder, ends=1))


class Backups(Commands):
    def backups(self):
        return self.api("GET", "/api/backups")

    def fill(self):
        """Something of everything, so that a comparison is worth it."""
        self.mock("shelve", folder=self.films, titles=["copperwing"])
        self.owner()
        self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})
        self.downloader()
        self.api("PUT", "/api/languages", {"subtitles": ["en", "nl"], "sound": None})
        self.api("PUT", "/api/advanced", {"avoid": ["cam"], "prefer": [], "most_gb_per_hour": None, "replace_by_itself": True})
        self.api("POST", "/api/keys", {"name": "Doorbell"})
        self.api("POST", "/api/setup/step", {"at": "done"})
        self.eventually(lambda: [t for t in self.api("GET", "/api/titles")["titles"] if t["poster"]], what="a film with its poster")
        self.eventually(lambda: self.api("GET", "/api/news")["news"], what="the news that the library was read")

    def known(self):
        """All that arrtery says of itself, but for what moves on by itself."""
        out = {}
        for path in ("titles", "connections", "folders", "quality", "languages", "advanced", "keys", "news", "requesters", "owner"):
            out[path] = self.api("GET", "/api/" + path)
        for f in ("tv", "films"):
            out["folders"][f].pop("free_bytes")
            out["folders"][f].pop("counting")
        return out

    def test_one_file_brings_everything_back_into_an_empty_folder(self):
        self.fill()
        before = self.known()
        there = os.path.join(self.folder, "mine.db")
        said = self.told("backup", there)
        self.assertIn(there, said)
        self.assertIn("keys and passwords", said)
        self.assertEqual(os.stat(there).st_mode & 0o777, 0o600)
        self.assertEqual([f for f in os.listdir(self.folder) if f.startswith("mine.db") and f != "mine.db"], [])
        self.server.stop()
        shutil.rmtree(self.server.home)
        said = self.told("restore", there)
        self.assertIn("You sign in as rowan", said)
        self.assertEqual(stat.S_IMODE(os.stat(self.server.home).st_mode), 0o700)
        self.assertEqual(stat.S_IMODE(os.stat(os.path.join(self.server.home, "arrtery.db")).st_mode), 0o600)
        self.assertIn("Every browser is signed out", said)
        self.assertRegex(said, "keys of other programs work again.*Doorbell")
        self.server.start()
        # The browser that was signed in when the backup was made is not any more, and the poster is fetched again.
        self.sign_in()
        poster = before["titles"]["titles"][0]["poster"]
        self.eventually(lambda: self.api("GET", "/api/titles")["titles"][0]["poster"] == poster, what="the poster to be fetched again")
        self.eventually(lambda: self.api.ask("GET", poster).status == 200)
        self.assertEqual(self.known(), before)

    def test_what_was_there_stays_beside_it(self):
        self.owner()
        self.told("backup", os.path.join(self.folder, "early.db"))
        self.api("POST", "/api/keys", {"name": "Later"})
        self.assertIn("Another arrtery is using", self.told("restore", os.path.join(self.folder, "early.db"), ends=1))
        self.server.kill()              # so that some of it is still in the log beside the database
        self.told("restore", os.path.join(self.folder, "early.db"))
        self.server.start()
        self.sign_in()
        self.assertEqual(self.api("GET", "/api/keys")["keys"], [])
        self.server.stop()
        old = [f for f in os.listdir(self.server.home) if f.startswith("arrtery-replaced-") and f.endswith(".db")]
        self.assertEqual(len(old), 1)
        self.told("restore", os.path.join(self.server.home, old[0]))
        self.server.start()
        self.sign_in()
        self.assertEqual([k["name"] for k in self.api("GET", "/api/keys")["keys"]], ["Later"])

    def test_one_from_before_does_not_end_only_looking(self):
        """Whoever turned that on since wants nothing touched, whatever arrtery did when the backup was made."""
        self.owner()
        early, late = os.path.join(self.folder, "early.db"), os.path.join(self.folder, "late.db")
        self.told("backup", early)
        only = lambda: (self.sign_in(), self.api("GET", "/api/dry-run")["only"])[1]
        for end in (self.server.stop, self.server.kill):        # all of it in one file, and some of it still in the log beside it
            self.api("PUT", "/api/dry-run", {"only": True})
            self.told("backup", late) if not os.path.exists(late) else None
            end()
            self.assertIn("Dry run stays on.", self.told("restore", early))
            self.assertEqual([f for f in os.listdir(self.server.home) if f.endswith(("-wal", "-shm")) and "replaced" not in f], [])
            self.server.start()
            self.assertIs(only(), True)
            # Turned off again it stays off, and a restore says nothing of it.
            self.api("PUT", "/api/dry-run", {"only": False})
            self.server.stop()
            self.assertNotIn("ry run", self.told("restore", early))
            self.server.start()
            self.assertIs(only(), False)
        # The other way round it only looks again, and that is said as well.
        self.server.stop()
        self.assertIn("Dry run is on, as in the backup.", self.told("restore", late))
        self.server.start()
        self.assertIs(only(), True)

    def test_one_can_be_put_in_place_of_a_damaged_one(self):
        self.owner()
        good = os.path.join(self.folder, "good.db")
        self.told("backup", good)
        self.server.kill()
        db = os.path.join(self.server.home, "arrtery.db")
        for f in (db, db + "-wal"):
            with open(f, "wb") as d:
                d.write(b"nothing of this makes any sense" * 400)
        self.assertIn("start arrtery with --only-look", self.told("restore", good))
        self.server.start()
        self.sign_in()
        aside = next(f for f in os.listdir(self.server.home) if f.startswith("arrtery-replaced-") and f.endswith(".db"))
        self.assertTrue(os.path.exists(os.path.join(self.server.home, aside + "-wal")))
        with open(os.path.join(self.server.home, aside), "rb") as f:
            self.assertTrue(f.read().startswith(b"nothing of this"))

    def test_killed_at_any_moment_there_is_one_or_the_other(self):
        self.owner()
        early = os.path.join(self.folder, "early.db")
        self.told("backup", early)
        self.api("POST", "/api/keys", {"name": "Later"})
        self.server.stop()
        seen, i = set(), -1
        # Thirty moments close together, and then later ones, until one comes after the end: that depends on the machine.
        while i < 30 or 0 not in seen and i < 50:
            i += 1
            p = subprocess.Popen([BIN, "restore", early], env=self.server.env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            time.sleep(0.004 * i if i < 30 else 0.12 * 1.2 ** (i - 30))
            p.kill()
            p.wait()
            # Looked at in a copy, because looking at one changes the files around it.
            there = os.path.join(self.folder, "look-{}.db".format(i))
            for end in ("", "-wal"):
                if os.path.exists(os.path.join(self.server.home, "arrtery.db" + end)):
                    shutil.copy(os.path.join(self.server.home, "arrtery.db" + end), there + end)
            c = sqlite3.connect(there)
            self.assertEqual(c.execute("PRAGMA quick_check").fetchone(), ("ok",))
            seen.add(c.execute("SELECT count(*) FROM api_key").fetchone()[0])
            c.close()
        self.assertEqual(seen, {0, 1})

    def test_what_is_no_backup_changes_nothing(self):
        self.owner()
        self.server.stop()
        db = os.path.join(self.server.home, "arrtery.db")
        with open(db, "rb") as f:
            before = f.read()
        rubbish, other, torn, unlike = (os.path.join(self.folder, n) for n in ("rubbish", "other.db", "torn.db", "unlike.db"))
        with open(rubbish, "wb") as f:
            f.write(b"hello" * 5000)
        c = sqlite3.connect(other)
        c.execute("CREATE TABLE a(x)")
        c.commit()
        c.close()
        self.told("backup", torn)
        shutil.copy(torn, unlike)
        with open(torn, "r+b") as f:
            f.seek(4096 * 3)
            f.write(b"\xaa" * 4096 * 6)
        # An arrtery database, and laid out otherwise than this arrtery lays one out.
        c = sqlite3.connect(unlike)
        c.execute("ALTER TABLE doubt ADD COLUMN said TEXT")
        c.commit()
        c.close()
        for file, why in ((rubbish, "database"), (other, "not a backup that this arrtery can use"), (torn, "damaged"), (unlike, "not a backup that this arrtery can use"), (os.path.join(self.folder, "nowhere"), "There is no"), (db, "uses already")):
            with self.subTest(os.path.basename(file)):
                self.assertIn(why, self.told("restore", file, ends=1))
                with open(db, "rb") as f:
                    self.assertEqual(f.read(), before)
                self.assertEqual([f for f in os.listdir(self.server.home) if "replaced" in f], [])
        self.assertIn("already", self.told("backup", rubbish, ends=1))

    def test_one_a_day_and_the_last_few_stay(self):
        self.assertIsNone(self.api("GET", "/api/state")["build"])
        self.owner()
        first = self.eventually(lambda: (b := self.backups())["last"] and b)
        self.assertEqual((first["keep"], first["named"], first["snag"], len(first["backups"])), (7, False, None, 1))
        self.assertEqual(first["folder"], os.path.join(self.server.home, "backups"))
        self.assertRegex(first["backups"][0]["name"], r"^arrtery-\d{4}-\d\d-\d\d\.db$")
        self.assertEqual(os.listdir(first["folder"]), [first["backups"][0]["name"]])
        self.api("PUT", "/api/backups", {"folder": None, "keep": 2})
        by_hand = self.api("POST", "/api/backups", {})["backups"]
        self.assertEqual(len(by_hand), 2)
        for _ in range(3):
            last = self.backups()["last"]
            self.mock("clock", advance="25h")
            self.eventually(lambda: self.backups()["last"] > last, what="the backup of the next day")
        names = [b["name"] for b in self.backups()["backups"]]
        self.assertEqual(len([n for n in names if len(n) == len("arrtery-2026-12-25.db")]), 2, names)
        # What somebody asked for is theirs to delete.
        self.assertIn(next(b["name"] for b in by_hand if len(b["name"]) > 21), names)
        c = sqlite3.connect(os.path.join(first["folder"], names[0]))
        self.assertEqual(c.execute("SELECT name FROM owner").fetchone(), ("rowan",))
        c.close()

    def test_a_folder_the_owner_names(self):
        self.owner()
        self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})
        self.eventually(lambda: self.backups()["last"])
        for folder, status in (("relative", 400), (os.path.join(self.folder, "nowhere"), 422), (self.films, 422)):
            self.assertEqual(self.api("PUT", "/api/backups", {"folder": folder}, status=status)["error"]["field"], "folder")
        self.api("PUT", "/api/backups", {"keep": 0}, status=400)
        nas = os.path.join(self.folder, "nas")
        os.makedirs(nas)
        said = self.api("PUT", "/api/backups", {"folder": nas + "/", "keep": 3})
        self.assertEqual((said["folder"], said["named"], said["keep"], said["last"]), (nas, True, 3, None))
        self.eventually(lambda: self.backups()["last"], what="the first one there")
        self.assertEqual(len(os.listdir(nas)), 1)
        # It goes away, and everybody who looks after things hears of it.
        shutil.rmtree(nas)
        self.mock("clock", advance="25h")
        snag = self.eventually(lambda: self.api("GET", "/api/health")["backups"]["snag"])
        self.assertIn(nas, snag["said"])
        self.assertIn("problem: Making a backup", self.server.tail())
        os.makedirs(nas)
        self.mock("clock", advance="2h")
        self.eventually(lambda: self.api("GET", "/api/health")["backups"]["snag"] is None)
        self.assertEqual(len(os.listdir(nas)), 1)


class Service(Commands):
    """Everything goes into a folder of the test's own. Nothing is started, and nobody asks launchd or systemd."""
    runs = False

    def setUp(self):
        super().setUp()
        self.root = os.path.join(self.folder, "root")

    def test_service_keeps_dry_run_on_every_start(self):
        for flags, env in ((["--only-look"], {}), ([], {"ARRTERY_ONLY_LOOK": "true"})):
            with self.subTest(flags=flags):
                self.told("service", "install", "--root", self.root, "--yes", *flags, **env)
                with open(self.written(), "rb") as f:
                    unit = f.read()
                if sys.platform == "darwin":
                    self.assertIn("--only-look", plistlib.loads(unit)["ProgramArguments"])
                else:
                    self.assertRegex(unit.decode(), r"(?m)^ExecStart=.* --only-look$")
                self.told("service", "remove", "--root", self.root, "--yes")

    def test_it_shows_first_and_then_writes(self):
        said = self.told("service", "install", "--show", "--root", self.root)
        self.assertIn("It would write " + self.root, said)
        self.assertFalse(os.path.exists(self.root))
        self.assertIn("Nothing was changed.", self.told("service", "install", "--root", self.root, typed="n\n", ends=1))
        self.assertFalse(os.path.exists(self.root))
        self.assertIn("not installed", self.told("service", "status", "--root", self.root, ends=1))
        self.assertIn("Written. Nothing was started.", self.told("service", "install", "--root", self.root, "--port", "5000", typed="y\n"))
        file = self.written()
        with open(file, "rb") as f:
            whole = f.read()
        if sys.platform == "darwin":
            p = plistlib.loads(whole)
            self.assertEqual(p["ProgramArguments"], [os.path.realpath(BIN), "--home", self.server.home, "--port", "5000"])
            self.assertTrue(p["KeepAlive"] and p["RunAtLoad"])
        else:
            self.assertIn('ExecStart="{}" --home "{}" --port 5000\n'.format(os.path.realpath(BIN), self.server.home), whole.decode())
            self.assertNotIn("User=root", whole.decode())
        self.assertIn("It is installed", self.told("service", "status", "--root", self.root))
        self.told("service", "remove", "--root", self.root, "--yes")
        self.assertFalse(os.path.exists(file))
        # Where it listens is said first, and goes along, whether it was typed or is in the environment.
        self.assertIn("for everybody on your network", self.told("service", "install", "--show", "--root", self.root))
        for typed, env in ((["--address", "127.0.0.1"], {}), ([], {"ARRTERY_ADDRESS": "127.0.0.1"})):
            said = self.told("service", "install", "--root", self.root, "--yes", *typed, **env)
            self.assertIn("only this machine can reach it", said.splitlines()[0])
            with open(self.written(), "rb") as f:
                self.assertRegex(f.read().decode(), r"--address(</string>\s*<string>| \")127\.0\.0\.1")
        self.assertIn("is not an address", self.told("service", "install", "--root", self.root, "--yes", "--address", "home", ends=1))
        # What it names it takes.
        page = self.told("service", "install", "--help")
        self.assertIn("--address", page)
        self.assertNotIn("--web", page)
        self.told("service", "remove", "--root", self.root, "--yes")
        self.assertIn("It is not installed", self.told("service", "remove", "--root", self.root))

    def written(self):
        found = [os.path.join(d, f) for d, _, files in os.walk(self.root) for f in files]
        self.assertEqual(len(found), 1, found)
        self.assertIn(os.path.basename(found[0]), ("arrtery.plist", "arrtery.service"))
        return found[0]


if __name__ == "__main__":
    unittest.main()
