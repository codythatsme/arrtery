"""arrtery updates itself: installed as install.sh does it, from a mock GitHub, to an invented next release that has another
database schema. Whatever goes wrong on the way, there is one arrtery afterwards that works, with everything it knew.

    ARRTERY_SEED=42 ./dev e2e -k killed_at_any_moment      the same moments again
"""
import gzip
import hashlib
import io
import json
import os
import pathlib
import random
import re
import shutil
import signal
import sqlite3
import subprocess
import sys
import tarfile
import tempfile
import time
import unittest

import harness
from harness import BIN, E2E, ROOT, WEB, Process, call
from test_fetching import Fetching

sys.path.insert(0, str(ROOT / "tools"))
import fetch            # noqa: E402
import next_release     # noqa: E402

GITHUB = "/repos/codythatsme/arrtery/releases/latest"
NEW = next_release.version()
OLD = next_release.current()
KIND = fetch.MACHINE
ARCHIVE = "arrtery-{}.tar.gz".format(KIND)
# The first example of RFC 8032, section 7.1, which everybody knows: an Ed25519 key, as openssl reads one, and its public half.
SIGNING_KEY = bytes.fromhex("302e020100300506032b657004220420" "9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60")      # check: invented
PUBLIC_KEY = "d75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a"      # check: invented


def an_app(folder, version):
    """The app that people get, which says in its title which version it came with."""
    shutil.copytree(WEB, folder)
    index = folder / "index.html"
    index.write_text(re.sub("<title>.*?</title>", "<title>arrtery {}</title>".format(version), index.read_text()))
    # The copies that are packed already say nothing of it.
    listed = json.loads((folder / "files.json").read_text())
    for f in listed["files"]:
        if f["name"] == "index.html":
            f.update(br=None, gz=None)
    (folder / "files.json").write_text(json.dumps(listed))


def a_page(folder, version):
    """The least that arrtery serves as its app."""
    folder.mkdir(parents=True)
    (folder / "index.html").write_text("<!doctype html><title>arrtery {}</title>".format(version))
    (folder / "files.json").write_text(json.dumps({"scripts": [], "files": [{"name": "index.html", "forever": False, "br": None, "gz": None}]}))


class Releases:
    """What the maintainer would have published, made once for all tests here."""
    folder = None

    @classmethod
    def made(cls):
        if not cls.folder:
            next_release.build()
            cls.folder = pathlib.Path(tempfile.mkdtemp(prefix="arrtery-release-"))
            Process.folders.add(str(cls.folder))
            cls.archive = cls.pack(NEW, next_release.PROGRAM)
        return cls

    @staticmethod
    def pack(version, program, folder=None, page=a_page):
        raw = io.BytesIO()
        with tarfile.open(fileobj=raw, mode="w") as tar:
            def put(name, body, mode=0o644):
                info = tarfile.TarInfo("{}/{}".format(folder or "arrtery-{}-{}".format(version, KIND), name))
                info.size, info.mode = len(body), mode
                tar.addfile(info, io.BytesIO(body))
            put("arrtery", program if isinstance(program, bytes) else program.read_bytes(), 0o755)
            with tempfile.TemporaryDirectory(prefix="arrtery-page-") as there:
                page(pathlib.Path(there) / "web", version)
                for f in sorted(pathlib.Path(there).rglob("*")):
                    if f.is_file():
                        put(str(f.relative_to(there)), f.read_bytes())
        return gzip.compress(raw.getvalue(), 1)


class AsInstalled:
    """For a test of an arrtery that install.sh put there, and of the release after it."""
    page = staticmethod(a_page)

    def setUp(self):
        if hasattr(os, "geteuid") and os.geteuid() == 0:
            self.skipTest("as root it would look at /usr/local/bin, and this is somebody's machine")
        Releases.made()
        super().setUp()

    def before_start(self):
        server = self.server
        user = pathlib.Path(self.folder) / "somebody"
        self.base, self.link = user / ".local/share/arrtery", user / ".local/bin/arrtery"
        self.old, self.new = (self.base / "arrtery-{}-{}".format(v, KIND) for v in (OLD, NEW))
        self.page(self.old / "web", OLD)
        shutil.copy(BIN, self.old / "arrtery")
        self.link.parent.mkdir(parents=True)
        self.link.symlink_to(self.old / "arrtery")
        server.program = str(self.link)
        server.env.update(HOME=str(user), ARRTERY_RELEASE_KEY="")
        server.env.pop("ARRTERY_WEB", None)
        server.env.pop("ARRTERY_IMAGE", None)

    # What GitHub has ---------------------------------------------------------------------------------------------

    def release(self, archive=None, sums=None, sign=None, version=NEW):
        there = pathlib.Path(self.folder) / "releases" / version
        shutil.rmtree(there, ignore_errors=True)
        there.mkdir(parents=True)
        archive = Releases.archive if archive is None else archive
        (there / ARCHIVE).write_bytes(archive)
        (there / "SHA256SUMS").write_text(sums if sums is not None else "{}  arrtery-other.tar.gz\n{}  {}\n".format("0" * 64, hashlib.sha256(archive).hexdigest(), ARCHIVE))
        if sign:
            (there / "SHA256SUMS.sig").write_bytes(sign(there / "SHA256SUMS"))
        self.mock("releases", "DELETE")
        self.mock("releases", version=version, files=str(there))
        return there

    @staticmethod
    def signed(path):
        with tempfile.NamedTemporaryFile() as key:
            key.write(SIGNING_KEY)
            key.flush()
            return subprocess.run(["openssl", "pkeyutl", "-sign", "-keyform", "DER", "-inkey", key.name, "-rawin", "-in", str(path)], check=True, capture_output=True).stdout

    # What arrtery says -------------------------------------------------------------------------------------------

    def updates(self):
        return self.api("GET", "/api/updates")

    def version(self):
        return self.api("GET", "/api/state")["version"]

    def is_offered(self):
        if not self.updates()["tell"]:
            self.api("PUT", "/api/updates", {"tell": True})
        said = self.eventually(lambda: self.updates()["newest"] and self.updates())
        self.assertEqual((said["newest"]["version"], said["can_update"], said["progress"]), (NEW, True, None))

    def update(self):
        return self.api("POST", "/api/updates", {"version": NEW})

    def becomes(self, version, wait=60):
        """It answers as that version."""
        self.eventually(lambda: self.version() == version, wait=wait, what="arrtery {}".format(version))

    def lasts(self):
        """The new version has proven itself."""
        self.eventually(lambda: not self.record().exists() and not self.old.exists(), what="the version before to be removed")

    def record(self):
        return pathlib.Path(self.server.home) / ".arrtery-update"

    def fails(self, *words):
        """It says why, goes on as it was, and leaves nothing half done behind."""
        said = self.eventually(lambda: self.updates()["failed"], wait=60)["said"]
        for w in words:
            self.assertIn(w, said)
        self.is_as_before()
        return said

    def is_as_before(self):
        self.assertEqual(self.version(), OLD)
        self.assertIsNone(self.updates()["progress"])
        self.assertEqual(os.readlink(self.link), str(self.old / "arrtery"))
        self.assertEqual(sorted(p.name for p in self.base.iterdir()), [self.old.name])
        self.assertFalse(self.record().exists())
        self.assertEqual(self.number(), 1)

    def query(self, sql):
        db = sqlite3.connect("file:{}/arrtery.db?mode=ro".format(self.server.home), uri=True)
        try:
            return db.execute(sql).fetchall()
        finally:
            db.close()

    def number(self):
        return self.query("PRAGMA user_version")[0][0]


class Updating(AsInstalled, Fetching):
    def test_from_one_release_to_the_next(self):
        self.api("PUT", "/api/languages", {"subtitles": ["nl"], "sound": None})
        self.release()
        self.is_offered()
        pid = self.server.running.pid
        before = self.open_files()
        self.assertEqual(self.update()["progress"]["step"], "downloading")
        # A second time while it is under way changes nothing.
        self.ask_again()
        self.becomes(NEW)
        self.assertEqual((self.server.running.pid, self.server.alive()), (pid, True), "whoever started it still has it")
        # Everything is as it was: who is signed in, and what they chose.
        self.assertEqual(self.api("GET", "/api/languages")["subtitles"], ["nl"])
        self.assertEqual(self.query("SELECT said FROM next_release ORDER BY id"), [("counted to 1500000",), ("the owner is rowan",)])
        self.assertEqual(self.number(), 2)
        self.lasts()
        self.assertEqual(os.readlink(self.link), str(self.new / "arrtery"))
        self.assertEqual(sorted(p.name for p in self.base.iterdir()), [self.new.name])
        self.assertIn("arrtery {}".format(NEW), call(self.server.port, "GET", "/").body.decode())
        self.eventually(lambda: any(n["said"] == "arrtery updated to {}".format(NEW) for n in self.api("GET", "/api/news")["news"]))
        said = self.updates()
        self.assertEqual((said["version"], said["newest"], said["failed"], said["progress"]), (NEW, None, None, None))
        # Nothing of the version before is still open, and signals reach the new one.
        if before is not None:
            self.eventually(lambda: self.open_files() <= before + 4, what="{} open files, {} before".format(self.open_files(), before))
            with open("/proc/{}/status".format(pid)) as f:
                masks = {line.split(":")[0]: line.split()[1] for line in f if line.startswith("Sig")}
            self.assertEqual(int(masks["SigIgn"], 16) & 1 << (signal.SIGTERM - 1), 0)
        # One copy of the database, as it was, stays with the backups.
        (kept,) = (pathlib.Path(self.server.home) / "backups").glob("*before-{}*".format(NEW))
        db = sqlite3.connect("file:{}?mode=ro".format(kept), uri=True)
        self.addCleanup(db.close)
        self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], 1)
        self.server.restart(gently=True)
        self.assertEqual(self.version(), NEW)
        self.no_strangers()

    def ask_again(self):
        """The answer may not come: arrtery is about to restart."""
        try:
            self.api.ask("POST", "/api/updates", {"version": NEW})
        except OSError:
            pass

    def open_files(self):
        """How many, where the system says so."""
        there = "/proc/{}/fd".format(self.server.running.pid)
        return len(os.listdir(there)) if os.path.isdir(there) else None

    def test_who_may_ask_and_for_what(self):
        self.release()
        self.assertEqual(self.api("POST", "/api/updates", {"version": NEW}, status=409)["error"]["code"], "not_the_newest")
        self.assertEqual([a for a in self.mock.asked("github")], [], "nobody asked GitHub before it was switched on")
        self.is_offered()
        for wrong in ("99.0.0", OLD, "../../x", ""):
            self.assertEqual(self.api("POST", "/api/updates", {"version": wrong}, status=409)["error"]["code"], "not_the_newest", wrong)
        key = self.api("POST", "/api/keys", {"name": "Script"})["key"]
        script = harness.Client(self.server)
        script.key = key
        self.assertEqual(script("POST", "/api/updates", {"version": NEW}, status=403)["error"]["code"], "not_with_a_key")
        self.assertEqual(harness.Client(self.server)("POST", "/api/updates", {"version": NEW}, status=401)["error"]["code"], "signed_out")
        self.assertEqual({a["path"] for a in self.mock.asked("github")}, {GITHUB})
        self.is_as_before()

    def test_what_cannot_be_checked_is_not_installed(self):
        good = Releases.archive
        cases = [
            ("wrong checksum", dict(archive=good, sums="{}  {}\n".format("ab" * 32, ARCHIVE))),
            ("has no " + ARCHIVE, dict(archive=good, sums="{}  arrtery-other.tar.gz\n".format("ab" * 32))),
            ("Cannot unpack", dict(archive=good[:len(good) // 2])),
            ("is not arrtery {}".format(NEW), dict(archive=Releases.pack(NEW, b"#!/bin/sh\n", folder="arrtery-0.0.9-" + KIND))),
            ("does not run on this system", dict(archive=Releases.pack(NEW, b"#!/bin/sh\necho no such library >&2; exit 127\n"))),
            ("does not run on this system", dict(archive=Releases.pack(NEW, b"#!/bin/sh\necho arrtery 0.0.9\n"))),
            ("cannot use this database: the disk of my dreams", dict(archive=Releases.pack(NEW, "#!/bin/sh\nif [ \"$1\" = version ]; then echo arrtery {}; exit 0; fi\necho the disk of my dreams; exit 1\n".format(NEW).encode()))),
        ]
        self.release()
        self.is_offered()
        for why, how in cases:
            with self.subTest(why):
                self.release(**how)
                self.update()
                self.fails(why)
        # And the next time it works.
        self.release()
        self.update()
        self.becomes(NEW)

    def test_a_signature_is_checked_where_there_is_a_key(self):
        self.server.stop()
        self.server.env["ARRTERY_RELEASE_KEY"] = PUBLIC_KEY
        self.server.start()
        self.release()
        self.is_offered()
        self.update()
        self.fails("404")
        self.release(sign=lambda path: bytes(64))
        self.update()
        self.fails("valid signature")
        there = self.release(sign=self.signed)
        (there / "SHA256SUMS").write_text((there / "SHA256SUMS").read_text() + "\n")
        self.update()
        self.fails("valid signature")
        self.release(sign=self.signed)
        self.update()
        self.becomes(NEW)

    def test_a_line_that_breaks_once_in_a_while(self):
        self.release()
        self.is_offered()
        self.mock("trouble", service="github", how="error", times=2, after=3)
        self.update()
        self.becomes(NEW)

    def test_a_line_that_is_gone(self):
        self.release()
        self.is_offered()
        self.mock("trouble", service="github", how="error", after=2)
        self.update()
        self.fails()
        self.mock("trouble", service="github", how="fine")
        self.update()
        self.becomes(NEW)

    def test_a_database_that_cannot_be_upgraded_is_found_out_before_anything_is_replaced(self):
        self.server.stop()
        self.write("INSERT INTO setting(name, value) VALUES ('no upgrade', 'x')")
        self.server.start()
        self.release()
        self.is_offered()
        self.update()
        self.fails("cannot use this database", "cannot be upgraded")

    def write(self, sql):
        db = sqlite3.connect(os.path.join(self.server.home, "arrtery.db"))
        db.execute(sql)
        db.commit()
        db.close()

    def test_a_new_version_that_does_not_start_makes_way_for_the_one_before(self):
        # Where the copy of the database goes before the upgrade there is no folder any more.
        self.release()
        self.is_offered()
        shutil.rmtree(os.path.join(self.server.home, "backups"), ignore_errors=True)
        with open(os.path.join(self.server.home, "backups"), "w"):
            pass
        pid = self.server.running.pid
        self.update()
        said = self.eventually(lambda: self.updates()["failed"], wait=60)["said"]
        self.assertIn("backups", said)
        self.assertEqual((self.version(), self.server.running.pid, self.number()), (OLD, pid, 1))
        self.assertEqual(os.readlink(self.link), str(self.old / "arrtery"))
        self.assertTrue(any("Update to {} failed".format(NEW) in n["said"] for n in self.api("GET", "/api/news")["news"]))
        os.remove(os.path.join(self.server.home, "backups"))
        self.update()
        self.becomes(NEW)
        self.lasts()

    def test_a_new_version_that_keeps_ending_makes_way_for_the_one_before(self):
        self.release()
        self.is_offered()
        self.update()
        self.becomes(NEW)
        # systemd and launchd start it again each time.
        for _ in range(3):
            self.server.restart()
        self.assertEqual(self.version(), OLD)
        self.assertIn("stopped unexpectedly", self.updates()["failed"]["said"])
        self.assertEqual((self.number(), os.readlink(self.link)), (1, str(self.old / "arrtery")))
        self.assertEqual(self.api("GET", "/api/owner")["name"], "rowan")

    def test_stopping_the_new_version_is_no_fault_of_it(self):
        self.release()
        self.is_offered()
        self.update()
        self.becomes(NEW)
        for _ in range(4):
            self.server.restart(gently=True)
        self.assertEqual(self.version(), NEW)
        self.lasts()

    def test_a_file_that_is_being_moved_is_moved_to_its_end(self):
        """The library is on another disk. A small episode, because where the disk cannot clone every byte of it is written."""
        self.api("PUT", "/api/quality", {"tv": {"resolution": "720p", "size": "small"}, "films": {"resolution": "1080p", "size": "standard"}})
        self.mock("posts", title="kettle-and-co", sites=[])
        self.mock("posts/new", title="kettle-and-co", name="Kettle.and.Co.S01E01.720p.WEB-DL.H.264-SMALL", group="SMALL", units=["kettle-and-co/s01e01"], resolution=720, bytes=230_000_000)
        self.release()
        self.is_offered()
        id = self.ask_for("kettle-and-co", monitor="none")
        self.eventually(lambda: self.units(id))
        self.server.inject("apart", "slow 6000")
        self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": "unit", "unit": self.units(id)["1x01"]["id"]})
        self.eventually(lambda: "before disk.copy" in self.server.passed(), wait=60, what="the copy to begin")
        self.update()
        self.eventually(lambda: self.updates()["progress"] == {"step": "waiting", "percent": None, "files": 1}, wait=30, every=0.05)
        self.server.inject("apart")
        self.becomes(NEW)
        self.ready(id, "1x01")
        self.assertEqual(self.server.passed().count("before disk.copy"), 1, "it is not begun again")
        self.assertEqual(list(self.usenet.given().values()), [1])

    def test_a_download_goes_on_after_the_restart(self):
        self.usenet.set(seconds=600)
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.units(id)[""]["status"] == "fetching", wait=60)
        self.release()
        self.is_offered()
        self.update()
        self.becomes(NEW)
        self.usenet.set(seconds=1)
        self.eventually(lambda: self.units(id)[""]["status"] == "here", wait=60)
        self.assertEqual(max(self.usenet.given().values()), 1)

    def test_in_dry_run_too(self):
        self.api("PUT", "/api/dry-run", {"only": True})
        self.release()
        self.is_offered()
        self.update()
        self.becomes(NEW)
        self.lasts()
        self.assertTrue(self.api("GET", "/api/dry-run")["only"])


class Killed(AsInstalled, Fetching):
    """A power cut at any moment. Whoever starts it again gets one of the two versions, whole."""

    def works(self):
        """One version or the other, and its database."""
        version = self.version()
        self.assertEqual(self.number(), {OLD: 1, NEW: 2}[version])
        self.assertEqual(self.query("PRAGMA quick_check"), [("ok",)])
        self.assertEqual(self.api("GET", "/api/owner")["name"], "rowan")
        self.assertEqual(os.path.realpath(self.link), str((self.old if version == OLD else self.new) / "arrtery"))
        # The copy of the database that the new version was tried on has every key in it.
        self.eventually(lambda: not (self.base / ".update").exists(), what="the copy to be removed")
        return version

    def test_killed_at_every_place_of_the_switch(self):
        self.release()
        self.is_offered()
        for place, version in (("before update.record", OLD), ("before update.link", OLD), ("after update.link", NEW)):
            self.server.inject("die " + place)
            self.update()
            self.server.wait_dead(60)
            (self.base / ".update" / "try").mkdir(parents=True, exist_ok=True)
            self.server.start()
            self.assertEqual(self.works(), version, place)
        self.lasts()

    def test_killed_at_any_moment(self):
        seed = int(os.environ.get("ARRTERY_SEED") or random.randrange(10**6))
        chance = random.Random(seed)
        print("ARRTERY_SEED={}".format(seed), file=sys.__stdout__, flush=True)
        self.release()
        self.is_offered()
        # How long all of it takes here.
        began = time.monotonic()
        self.update()
        self.becomes(NEW)
        whole = time.monotonic() - began
        seen = set()
        for _ in range(12):
            self.back_to_the_old()
            self.is_offered()
            self.update()
            time.sleep(chance.uniform(0, whole * 1.1))
            self.server.restart()
            seen.add(self.works())
            # And killed once more, while it is upgraded or goes back.
            self.server.kill()
            self.server.running = Process("arrtery", [self.server.program], self.server.env, self.server.log)
            time.sleep(chance.uniform(0, 1))
            self.server.restart()
            seen.add(self.works())
        self.assertIn(NEW, seen | {self.version()})

    def back_to_the_old(self):
        """As if nobody had updated yet."""
        self.server.kill()
        home = pathlib.Path(self.server.home)
        shutil.rmtree(self.record(), ignore_errors=True)
        if not self.old.exists():
            self.page(self.old / "web", OLD)
            shutil.copy(BIN, self.old / "arrtery")
        self.link.unlink()
        self.link.symlink_to(self.old / "arrtery")
        shutil.rmtree(self.new, ignore_errors=True)
        kept = sorted((home / "backups").glob("*before-{}*".format(NEW)))
        if self.number() == 2:
            for f in home.glob("arrtery.db*"):
                f.unlink()
            shutil.copy(kept[-1], home / "arrtery.db")
        self.server.start()
        self.assertEqual(self.version(), OLD)


@unittest.skipUnless((WEB / "index.html").exists(), "the app is not built: ./dev build")
class OnScreen(AsInstalled, E2E):
    page = staticmethod(an_app)

    def test_the_page_of_the_new_version_comes_by_itself(self):
        self.owner()
        self.api("POST", "/api/setup/step", {"at": "done"})
        self.release(archive=Releases.pack(NEW, next_release.PROGRAM, page=an_app))
        self.play("updating")
        self.assertEqual(self.version(), NEW)
        self.no_strangers()


class ByHand(E2E):
    """Another version is started on the same folder, as `docker compose pull` and the install command have it."""
    starts = False

    def setUp(self):
        next_release.build()
        super().setUp()
        web = pathlib.Path(self.folder) / "web"
        a_page(web, "of any version")
        self.server.env["ARRTERY_WEB"] = str(web)
        self.db = os.path.join(self.server.home, "arrtery.db")

    def told(self, program, *words, ends=0):
        r = subprocess.run([str(program)] + list(words), env=self.server.env, capture_output=True, text=True, timeout=60)
        self.assertEqual(r.returncode, ends, r.stdout + r.stderr)
        return r.stdout + r.stderr

    def runs(self, program):
        self.server.program = str(program)
        self.server.start()
        return self.api("GET", "/api/state")["version"]

    def held(self, db=None):
        """Everything in it, and the number of its schema. What SQLite counts for itself changes with every start."""
        c = sqlite3.connect("file:{}?mode=ro".format(db or self.db), uri=True)
        try:
            return c.execute("PRAGMA user_version").fetchone()[0], [line for line in c.iterdump() if "sqlite_stat1" not in line and "sqlite_schema" not in line]
        finally:
            c.close()

    def before(self):
        return sorted(p for p in (pathlib.Path(self.server.home) / "backups").glob("*before*"))

    def test_a_newer_version_upgrades_the_database_and_an_older_one_leaves_it_alone(self):
        self.assertEqual(self.runs(BIN), OLD)
        self.owner()
        self.api("POST", "/api/keys", {"name": "Script"})
        self.server.stop()
        number, old = self.held()
        self.assertEqual(number, 1)
        self.assertIn("note   Database from version {}. It is upgraded when arrtery starts.".format(OLD), self.told(next_release.PROGRAM, "check"))
        self.assertIn("Start arrtery once to upgrade it.", self.told(next_release.PROGRAM, "owner", "reset", ends=1))
        self.assertEqual(self.held(), (number, old))

        self.assertEqual(self.runs(next_release.PROGRAM), NEW)
        self.assertEqual([k["name"] for k in self.api("GET", "/api/keys")["keys"]], ["Script"])
        self.assertIn("Database upgraded from version {}".format(OLD), self.server.tail())
        self.server.stop()
        (kept,) = self.before()
        self.assertEqual(self.held(kept), (number, old))

        new = self.held()
        self.assertEqual(new[0], 2)
        with self.assertRaises(AssertionError) as no:
            self.runs(BIN)
        for said in (str(no.exception), self.told(BIN, "check", ends=1), self.told(BIN, "owner", "reset", ends=1)):
            self.assertIn("arrtery.db was used by arrtery {}, and this is {}.".format(NEW, OLD), said)
        self.assertIn("Nothing was changed.", str(no.exception))
        self.assertEqual(self.held(), new)
        # The way back that it names.
        self.told(BIN, "restore", str(kept))
        self.assertEqual(self.runs(BIN), OLD)

    def test_a_backup_of_an_earlier_release_can_be_restored_and_one_of_a_later_cannot(self):
        self.runs(BIN)
        self.owner()
        self.server.stop()
        old, new = (os.path.join(self.folder, n) for n in ("old.db", "new.db"))
        self.told(BIN, "backup", old)
        for f in pathlib.Path(self.server.home).glob("arrtery.db*"):
            f.unlink()
        self.told(next_release.PROGRAM, "restore", old)
        self.assertEqual(self.held(old)[0], 1, "the backup itself stays as it was")
        self.assertEqual(self.held()[0], 2)
        self.assertEqual(self.runs(next_release.PROGRAM), NEW)
        self.api("POST", "/api/session", {"name": "rowan", "password": "correct horse battery"})
        self.server.stop()
        self.told(next_release.PROGRAM, "backup", new)
        there = self.held()
        self.assertIn("Install the newer version first.", self.told(BIN, "restore", new, ends=1))
        self.assertEqual(self.held(), there)

    def test_killed_at_any_moment_of_the_upgrade(self):
        self.runs(BIN)
        self.owner()
        self.server.stop()
        first = os.path.join(self.folder, "first.db")
        self.told(BIN, "backup", first)
        whole = self.held(first)
        began = time.monotonic()
        self.runs(next_release.PROGRAM)
        takes = time.monotonic() - began
        self.server.stop()
        seen = set()
        for i in range(24):
            for f in pathlib.Path(self.server.home).glob("arrtery.db*"):
                f.unlink()
            shutil.copy(first, self.db)
            p = Process("arrtery", [str(next_release.PROGRAM)], self.server.env, self.server.log)
            time.sleep(takes * (i + 0.5) / 16)
            p.end(signal.SIGKILL)
            c = sqlite3.connect(self.db)
            self.assertEqual(c.execute("PRAGMA quick_check").fetchone(), ("ok",))
            number = c.execute("PRAGMA user_version").fetchone()[0]
            c.close()
            seen.add(number)
            if number == 1:
                self.assertEqual(self.held(), whole)
            else:
                self.assertEqual(self.told(next_release.PROGRAM, "check").count("ERROR"), 0)
        self.assertEqual(seen, {1, 2})


if __name__ == "__main__":
    unittest.main()
