#!/usr/bin/env python3
"""Makes a small database with an arrtery of long ago, as text, for test_updating.py. Kept to show how it was done; nothing
runs it by itself.

    git archive fb21699 | tar x -C /somewhere
    (cd /somewhere && python3 tools/fetch.py packages && ./dev slot blood build app.dev.main --dev -o out/arrtery)
    tests/e2e/old/make.py /somewhere > tests/e2e/old/milestone-1.sql

It lives in that arrtery's own pretend world for a moment: an owner, a key, three connections, two films, a show and a folder
that nobody can name. The world's address and the folders become @WORLD@ and @MEDIA@, so that the test can put its own there.
"""
import os
import re
import sqlite3
import sys

there = os.path.abspath(sys.argv[1])
sys.path.insert(0, os.path.join(there, "tests", "e2e"))
from harness import E2E     # noqa: E402

out = []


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
        self.server.stop()
        c = sqlite3.connect(os.path.join(self.server.home, "arrtery.db"))
        version = c.execute("PRAGMA user_version").fetchone()[0]
        out.append("-- A database as arrtery made it at commit fb21699 (milestone 1). See make.py beside this file.")
        out.append("-- Its owner is rowan, with the password: correct horse battery")
        out.append("-- Its key for a script: {}".format(key))
        for line in c.iterdump():
            line = line.replace(os.path.dirname(self.films), "@MEDIA@").replace(self.world.address, "@WORLD@")
            out.append(re.sub(r"(?m)^(INSERT .*)$", r"\1 -- check: invented", line))
        out.append("PRAGMA user_version = {};".format(version))
        c.close()


if __name__ == "__main__":
    import unittest
    r = unittest.TextTestRunner(stream=sys.stderr).run(Long("test_ago"))
    if not r.wasSuccessful():
        sys.exit(1)
    text = "\n".join(out) + "\n"
    if "/Users/" in text or "/home/" in text:
        sys.exit("somebody's folder is still in it")
    sys.stdout.write(text)
