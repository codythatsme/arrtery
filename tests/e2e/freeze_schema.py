#!/usr/bin/env python3
"""Writes down the database of this version, so that every later version can be tested with it. `./dev freeze` runs this,
before a release whose schema has a new number: docs/releasing.md.

    server/store/released/<number>.sql

A small household uses arrtery for a minute in the mock server, so that there is something in most tables.
"""
import os
import sqlite3
import sys
import unittest

import harness

sys.path.insert(0, str(harness.ROOT / "tools"))
import schemas          # noqa: E402
from test_watchlists import Watchlists      # noqa: E402

FILE = harness.ROOT / schemas.FOLDER / "{}.sql".format(schemas.number())
# Where the folders of this run seem to have been.
HOME = "/srv/arrtery"


def written(db, folder):
    """All of it as SQL. The numbers in front are what arrtery knows its own database by."""
    pragma = lambda name: db.execute("PRAGMA " + name).fetchone()[0]
    # What SQLite counts for itself is not arrtery's, and nothing may begin or end a transaction: an upgrade is one.
    lines = [line for line in db.iterdump() if "sqlite_stat1" not in line and "sqlite_schema" not in line and line not in ("BEGIN TRANSACTION;", "COMMIT;")]
    return "PRAGMA application_id = {};\nPRAGMA user_version = {};\n{}\n".format(pragma("application_id"), pragma("user_version"), "\n".join(lines).replace(folder, HOME))


class Household(Watchlists):
    films_there = ("copperwing",)
    shows_there = ("glass-parish-2021",)

    def filled(self, *tables):
        """Whether there is something in each of them."""
        with sqlite3.connect("file:{}/arrtery.db?mode=ro".format(self.server.home), uri=True) as db:
            return all(db.execute("SELECT 1 FROM {} LIMIT 1".format(t)).fetchone() for t in tables)

    def test_a_household(self):
        for part, service in (("newznab", "newznab"), ("torznab", "torznab"), ("sabnzbd", "sabnzbd"), ("qbittorrent", "qbittorrent"), ("opensubtitles", "opensubtitles")):
            s = self.mock.key(service)
            wants = {"qbittorrent": ("address", "name", "password"), "opensubtitles": ("name", "password")}.get(part, ("address", "key"))
            self.api("POST", "/api/connections", {"part": part, "settings": {k: s[k] for k in wants}})
        self.mock("sab", seconds=2)
        self.api("PUT", "/api/languages", {"subtitles": ["en"], "sound": None})
        self.api("POST", "/api/keys", {"name": "Doorbell", "read_only": True})
        self.mock("watched", who="imke", title="copperwing", at="2026-10-01T20:00:00Z")
        self.ready(self.plex(), self.jellyfin())
        self.mock("watchlist", who="imke", title="moth-department")
        self.mock("watchlist", who="teodor", title="grandmother-moon")
        self.lists()
        self.waiting(("imke.osei", "The Moth Department"), ("teodorv", "Grandmother Versus the Moon"))
        film = next(r for r in self.requests() if r["title"]["kind"] == "film")
        self.api("POST", "/api/requests/{}".format(film["id"]), {"do": "approve"})
        here = lambda: self.title("Grandmother Versus the Moon")["status"] == "here"
        self.eventually(here, wait=90, what="the film")
        self.put(self.films, "holiday/beach.avi")
        self.api("POST", "/api/recognition", {"do": "go"})
        self.settled()
        self.eventually(lambda: self.filled("play", "placed_subtitle", "unmatched_folder"), wait=30, what="what comes last")
        self.server.stop()
        db = sqlite3.connect(os.path.join(self.server.home, "arrtery.db"))
        self.addCleanup(db.close)
        self.assertEqual(db.execute("PRAGMA user_version").fetchone()[0], schemas.number())
        tables = [r[0] for r in db.execute("SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")]
        empty = [t for t in tables if not db.execute('SELECT 1 FROM "{}" LIMIT 1'.format(t)).fetchone()]
        self.assertLess(len(empty), len(tables) / 2, "nothing is in {}".format(empty))
        text = written(db, self.folder)
        # What was written has to be a database again, and the same one.
        again = sqlite3.connect(":memory:")
        self.addCleanup(again.close)
        again.executescript(text)
        self.assertEqual(written(again, self.folder), text)
        FILE.parent.mkdir(parents=True, exist_ok=True)
        FILE.write_text(text)
        print("= {}, {} KB. Nothing is in {}".format(FILE.relative_to(harness.ROOT), len(text) // 1000, ", ".join(empty)), file=sys.__stdout__)


def main():
    since = schemas.released(harness.ROOT).get(FILE.name)
    if since:
        sys.exit("The schema {} was released with {} and stays as it is. When this version changed it, it wants a step in STEPS, in server/store/upgrade.blood.".format(schemas.number(), since))
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(Household)
    return 0 if unittest.TextTestRunner(verbosity=0).run(suite).wasSuccessful() else 1


if __name__ == "__main__":
    sys.exit(main())
