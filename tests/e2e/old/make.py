#!/usr/bin/env python3
"""Makes a small database with an arrtery of long ago, as text, for test_updating.py. Kept to show how it was done; nothing
runs it by itself.

    git archive fb21699 | tar x -C /somewhere
    (cd /somewhere && python3 tools/fetch.py packages && ./dev slot blood build app.dev.main --dev -o out/arrtery)
    tests/e2e/old/make.py /somewhere > tests/e2e/old/milestone-1.sql

It lives in that arrtery's own pretend world for a moment: an owner, a key, three connections, two films, a show and a folder
that nobody can name. The world's address and the folders become @WORLD@ and @MEDIA@, so that the test can put its own there.

    git archive 74410d9 | tar x -C /somewhere       and the same again, but for the packages
    tests/e2e/old/make.py /somewhere names-only > tests/e2e/old/names-only.sql

This one is about folders that need more than a name (`lay_what_a_name_does_not_say` in test_updating.py), as the last arrtery left
them that went by names alone. What is in them is in the pretend world of today.
"""
import os
import re
import sqlite3
import sys

there, names_only = os.path.abspath(sys.argv[1]), sys.argv[2:] == ["names-only"]
if names_only:
    os.environ["ARRTERY_BIN"] = os.path.join(there, "out", "arrtery")
    sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
else:
    sys.path.insert(0, os.path.join(there, "tests", "e2e"))
from harness import E2E     # noqa: E402

out = []


def keep(test, *about):
    test.server.stop()
    c = sqlite3.connect(os.path.join(test.server.home, "arrtery.db"))
    version = c.execute("PRAGMA user_version").fetchone()[0]
    out.extend("-- " + line for line in about)
    for line in c.iterdump():
        line = line.replace(os.path.dirname(test.films), "@MEDIA@").replace(test.world.address, "@WORLD@")
        out.append(re.sub(r"(?m)^(INSERT .*)$", r"\1 -- check: invented", line))
    out.append("PRAGMA user_version = {};".format(version))
    c.close()


class Lately(E2E):
    def test_ago(self):
        from test_updating import lay_what_a_name_does_not_say, say_what_it_is
        self.owner()
        tmdb = next(c for c in self.api("GET", "/api/connections")["connections"] if c["part"] == "tmdb")
        self.api("PUT", "/api/connections/{}".format(tmdb["id"]), {"part": "tmdb", "settings": {"key": self.world.key("tmdb")["key"]}})
        lay_what_a_name_does_not_say(self)
        self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})
        self.settled()
        say_what_it_is(self)
        self.api("POST", "/api/setup/step", {"at": "done"})
        self.settled()
        keep(self, "A database as arrtery made it at commit 74410d9, before it weighed more than names. See make.py beside this file.", "Its owner is rowan, with the password: correct horse battery")

    def settled(self):
        self.eventually(lambda: not (r := self.api("GET", "/api/recognition"))["busy"] and not r["first"], wait=60)


class Long(E2E):
    def test_ago(self):
        self.world("shelve", folder=self.films, titles=["copperwing", "marrow-and-tin"])
        self.world("shelve", folder=self.tv, titles=["sable-junction"])
        os.makedirs(os.path.join(self.films, "untitled folder"))
        os.link(next(os.path.join(d, f) for d, _, files in os.walk(self.films) for f in files if f.endswith(".mkv")), os.path.join(self.films, "untitled folder", "final_v3_really.mkv"))
        self.owner()
        key = self.api("POST", "/api/keys", {"name": "Doorbell"})["key"]
        self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})
        services = self.world("")["services"]
        for part, fields in (("newznab", ("address", "key")), ("sabnzbd", ("address", "key")), ("plex", ("address", "token"))):
            self.api("POST", "/api/connections", {"part": part, "settings": {f: services[part][f] for f in fields}})
        self.api("PUT", "/api/quality", {"tv": {"look": "720p", "size": "small"}, "films": {"look": "4k", "size": "best"}})
        self.api("PUT", "/api/languages", {"subtitles": ["en", "nl"], "sound": None})
        self.api("POST", "/api/setup/step", {"at": "done"})
        self.eventually(lambda: (r := self.api("GET", "/api/recognition"))["unclear"] and not r["busy"] and not r["first"], wait=60)
        self.eventually(lambda: all(t["poster"] for t in self.api("GET", "/api/titles")["titles"]), wait=60)
        keep(self, "A database as arrtery made it at commit fb21699 (milestone 1). See make.py beside this file.", "Its owner is rowan, with the password: correct horse battery", "Its key for a script: {}".format(key))


if __name__ == "__main__":
    import unittest
    r = unittest.TextTestRunner(stream=sys.stderr).run((Lately if names_only else Long)("test_ago"))
    if not r.wasSuccessful():
        sys.exit(1)
    text = "\n".join(out) + "\n"
    if "/Users/" in text or "/home/" in text:
        sys.exit("somebody's folder is still in it")
    sys.stdout.write(text)
