#!/usr/bin/env python3
"""A household lives with arrtery for a week, in half an hour. `./dev week` runs this; no other command does.

    ./dev week [--days 7] [--pace 330] [--seed 7] [--own]

The mock server's clock hurries. They have torrents and Usenet (through SABnzbd, or with `--own` by arrtery itself), and request
subtitles in two languages. People watch, watchlist item for things and are told yes or no, uploads turn out dead, services go away for
some hours, somebody pauses the client, and arrtery is killed once a day. Every six hours of that time there is a line about
how large it has become: its memory, its threads and files, its database, its log. It fails when something grew that should
not, when a download is stuck, when a torrent was fetched twice, when something says it is wrong and is not, or the other way
round.
"""
import argparse
import os
import random
import re
import subprocess
import sys
import time
import unittest

HOUR = 3600
ASK = argparse.ArgumentParser()
ASK.add_argument("--days", type=float, default=7)
ASK.add_argument("--pace", type=float, default=330)
ASK.add_argument("--seed", type=int, default=7)
ASK.add_argument("--own", action="store_true")
ARGS, REST = ASK.parse_known_args()
if ARGS.own:
    os.environ["ARRTERY_USENET"] = "own"        # before anybody looks: clients.py

import harness
from clients import client
from test_watching import Sofa


def say(line):
    print(line, file=sys.__stdout__, flush=True)


class Week(Sofa):
    films_there = shows_there = ()

    def setUp(self):
        super().setUp()
        self.usenet = client(self)

    def connect(self, part, service, **more):
        if part == "sabnzbd":
            return self.api("POST", "/api/connections", {"part": self.usenet.part, "settings": self.usenet.settings()})["id"]
        s = self.mock.key(service)
        wants = {"qbittorrent": ("address", "name", "password"), "opensubtitles": ("name", "password")}.get(part, ("address", "key", "token"))
        given = {k: s[k] for k in wants if k in s}
        return self.api("POST", "/api/connections", {"part": part, "settings": dict(given, **more)})["id"]

    def size(self):
        """Megabytes, threads and open files of arrtery, and processor seconds since it began."""
        pid = str(self.server.running.pid)
        rss, spent = subprocess.run(["ps", "-o", "rss=,time=", "-p", pid], capture_output=True, text=True).stdout.split()
        spent = sum(float(x) * 60 ** i for i, x in enumerate(reversed(re.split("[:-]", spent))))
        if sys.platform == "darwin":
            threads = len(subprocess.run(["ps", "-M", "-p", pid], capture_output=True, text=True).stdout.splitlines()) - 1
        else:
            threads = len(os.listdir("/proc/{}/task".format(pid)))
        files = len(subprocess.run(["lsof", "-n", "-P", "-p", pid], capture_output=True, text=True).stdout.splitlines()) - 1
        db = sum(os.path.getsize(self.server.home + "/arrtery.db" + x) for x in ("", "-wal") if os.path.exists(self.server.home + "/arrtery.db" + x))
        with open(self.server.log, "rb") as f:
            lines = f.read().count(b"\n")
        return dict(mb=int(rss) / 1024, threads=threads, files=files, db_mb=db / 1e6, log_lines=lines, cpu_s=spent, notes_kb=self.lies_in(self.notes) / 1000, work_mb=self.lies_in(self.usenet.folder) / 1e6)

    @property
    def notes(self):
        """What the engine remembers of its downloads."""
        return os.path.join(self.server.home, "parts", "usenet")

    def lies_in(self, folder):
        """Bytes of the disk, whatever the files say they are."""
        total = 0
        for d, _, files in os.walk(folder):
            for f in files:
                try:
                    total += os.lstat(os.path.join(d, f)).st_blocks * 512
                except OSError:
                    pass            # it went just now
        return total

    def downloads(self):
        return self.api("GET", "/api/downloads")

    def health(self):
        h = self.api("GET", "/api/health")
        # A library of years requests more subtitles than a week allows. That goes on by itself every day.
        return [(c["name"], c["problem"]["said"]) for c in h["connections"] + h["roots"] if c.get("problem") and "aily limit reached" not in c["problem"]["said"]]

    def test_a_week(self):
        harness.MOST_CALLS = 60_000
        luck = random.Random(ARGS.seed)
        titles = self.mock("titles")
        films = [t for t in titles if t["kind"] == "film"]
        luck.shuffle(films)
        # Half of what there is they have, and some of it nobody can name.
        self.mock("shelve", folder=self.films, titles=[films.pop()["key"] for _ in range(24)], kind="film")
        self.mock("shelve", folder=self.tv, titles=["kettle-and-co", "sable-junction", "quillfeather", "casa-del-reloj", "orbital-janitors"], kind="show")
        for f in ("final_v3_really.mp4", "Harbour Nine/Harbour Nine.mkv", "holiday/beach.avi"):
            self.put(self.films, f)
        self.mock("library", films=self.films, tv=self.tv)
        for who in ("imke", "teodor"):
            self.mock("watched", who=who, unit="all", at="2026-10-01T20:00:00Z", every="3h")
        self.choose()
        self.api("PUT", "/api/languages", {"subtitles": ["en", "nl"], "sound": None})
        for part, service in (("newznab", "newznab"), ("newznab", "newznab2"), ("sabnzbd", "sabnzbd"), ("plex", "plex"), ("jellyfin", "jellyfin"), ("torznab", "torznab"), ("qbittorrent", "qbittorrent"), ("opensubtitles", "opensubtitles")):
            self.connect(part, service)
        self.api("POST", "/api/connections", {"part": "plex.watchlist", "settings": {"token": self.mock.key("plex")["token"]}})
        self.settled(240)
        say("the library is known: {} titles".format(len(self.titles())))
        self.usenet.set(seconds=900)
        self.mock("qbittorrent", seconds=3600, days=1)
        # What has only torrents, so that there are always some.
        for t in films[::3]:
            self.mock("posts", title=t["key"], sites=["tide"])
        for key in ("tidewater-office", "late-with-odalys", "moth-department", "nowhere-street"):
            t = next(t for t in titles if t["key"] == key)
            self.api("POST", "/api/titles", {"kind": "show", "ids": [{"key": "tvmaze", "value": str(t["tvmaze"])}], "monitor": "all" if key == "moth-department" else "new"})
        began = self.mock("clock")["now"]
        self.mock("clock", pace=ARGS.pace)
        trouble, hour, rows, killed, slowest = {}, 0, [], 0, 0.0
        most = {self.notes: 0, self.usenet.folder: 0}       # how much ever lay there: that is seldom seen every six hours
        say("{:>5} {:>7} {:>7} {:>5} {:>7} {:>6} {:>7} {:>9} {:>8}  {}".format("day", "MB", "threads", "files", "db MB", "log", "cpu s", "notes KB", "work MB", "on its way, still looking, here"))
        while True:
            now = self.mock("clock")["now"]
            if now >= began + ARGS.days * 86_400:
                break
            if now < began + hour * HOUR:
                for folder in most:
                    most[folder] = max(most[folder], self.lies_in(folder))
                time.sleep(0.2)
                continue
            hour += 1
            # What people do, and what goes wrong.
            for service, until in list(trouble.items()):
                if hour >= until:
                    del trouble[service]
                    self.mock("trouble", service=service, how="fine")
            if hour % 24 in (19, 20, 21):
                who, server = luck.choice(["imke", "teodor", "sunniva"]), luck.choice(["plex", "jellyfin"])
                there = [f["unit"] for f in self.mock("library")[server]["files"] if f["unit"]]
                self.mock("watching", who=who, server=server, unit=luck.choice(there), at=0, player="Room {}".format(luck.randrange(3)))
            if hour % 24 == 23:
                self.mock("watching", method="DELETE")
            if luck.random() < 0.25 and films:
                self.mock("watchlist", who=luck.choice(["imke", "teodor", "rowan"]), title=films.pop()["key"])
            if luck.random() < 0.15:
                for w in self.api("GET", "/api/requests?state=asked")["requests"]:
                    self.api("POST", "/api/requests/{}".format(w["id"]), {"do": "approve" if luck.random() < 0.8 else "decline"})
            if luck.random() < 0.05:
                self.mock("posts", title=luck.choice(titles)["key"], group=luck.choice(["HARBR", "MOSSY", "KITE"]), trouble=luck.choice(["dead", "damaged", "fake"]))
            if luck.random() < 0.05:
                s = luck.choice(["newznab", "newznab2", self.usenet.service, "plex", "jellyfin", "tmdb", "tvmaze", "plextv", "torznab", "qbittorrent", "opensubtitles"])
                trouble[s] = hour + luck.randrange(1, 8)
                self.mock("trouble", service=s, how=luck.choice(["away", "error", "busy"]))
            # Nobody can pause arrtery's own engine, so its lines break instead.
            if luck.random() < 0.04:
                self.mock("news", hang_up=1) if ARGS.own else self.mock("sab", paused=True)
            elif luck.random() < 0.5 and not ARGS.own:
                self.mock("sab", paused=False)
            if luck.random() < 0.1:
                for q in self.api("GET", "/api/questions")["questions"]:
                    if q["could_be"]:
                        self.api.ask("POST", "/api/questions/" + q["id"], {"units": [q["could_be"][0]["unit"]]})
            if hour % 24 == 9:
                self.server.restart()
                killed += 1
            for path in ("/api/overview", "/api/titles", "/api/downloads", "/api/plays", "/api/news"):
                at = time.monotonic()
                self.api("GET", path)
                slowest = max(slowest, time.monotonic() - at)
            # Nothing waits without a reason.
            o = self.downloads()
            for x in o["now"] + o["next"]:
                self.assertTrue(x["said"], x)
            if hour % 6 == 0:
                s = self.size()
                rows.append(s)
                say("{:>5.2f} {mb:>7.1f} {threads:>7} {files:>5} {db_mb:>7.1f} {log_lines:>6} {cpu_s:>7.1f} {notes_kb:>9.0f} {work_mb:>8.1f}  {}, {}, {}".format(hour / 24, len(o["now"]), len(o["next"]), len(self.titles("?status=here")), **s))
        # All is well again, and a day later nothing is left that should not be.
        self.mock("trouble", method="DELETE")
        self.mock("watching", method="DELETE")
        self.mock("sab", paused=False)
        self.usenet.set(seconds=60)
        self.mock("qbittorrent", seconds=60)
        ended = self.mock("clock")["now"]
        self.eventually(lambda: self.mock("clock")["now"] > ended + 86_400, wait=86_400 / ARGS.pace + 60)
        self.mock("clock", pace=1)
        time.sleep(5)
        say("a day of peace later:")
        s = self.size()
        say("      {mb:>7.1f} {threads:>7} {files:>5} {db_mb:>7.1f} {log_lines:>6} {cpu_s:>7.1f} {notes_kb:>9.0f} {work_mb:>8.1f}".format(**s))
        stuck = [(x["title"]["title"], x["label"], x["said"], x["since"]) for x in self.downloads()["now"] if x["since"] < ended - 86_400 and not x["question"]]
        self.assertEqual(stuck, [], "downloads that go nowhere")
        self.assertEqual(self.health(), [], "nobody is in trouble any more")
        self.assertEqual(self.now(), [])
        shared = self.mock("qbittorrent")
        say("{} torrents came, {} are still shared, and there are {} files of subtitles".format(len(shared["given"]), len(shared["torrents"]), sum(f.endswith(".srt") for _, _, fs in list(os.walk(self.films)) + list(os.walk(self.tv)) for f in fs)))
        self.assertTrue(shared["given"], "no torrent ever came")
        self.assertEqual({k: n for k, n in shared["given"].items() if n > 1}, {}, "torrents that were asked for twice")
        with open(self.server.log, errors="replace") as f:
            log = f.read().splitlines()
        kinds = {}
        for l in log:
            k = re.sub(r"\d+", "#", l.split(" ", 1)[-1])[:110]
            kinds[k] = kinds.get(k, 0) + 1
        for k, n in sorted(kinds.items(), key=lambda x: -x[1])[:12]:
            say("  {:>4} x {}".format(n, k))
        first = rows[min(3, len(rows) - 1)]
        say("slowest answer: {:.0f} ms. Killed {} times.".format(slowest * 1000, killed))
        self.assertLess(s["mb"], first["mb"] * 1.5 + 20, "memory grows")
        self.assertLessEqual(s["threads"], first["threads"] + 4)
        self.assertLessEqual(s["files"], first["files"] + 20)
        self.assertLess(len(log), 400 * ARGS.days, "the log is chatty")
        if ARGS.own:
            given = self.mock("news")["given"]
            say("the engine fetched {} uploads, {} articles, and {} of them twice".format(len(given), sum(g["articles"] for g in given.values()), sum(g["again"] for g in given.values())))
            say("its notes never took more than {:.0f} KB, and where it works never lay more than {:.1f} MB".format(most[self.notes] / 1000, most[self.usenet.folder] / 1e6))
            self.assertEqual({n: g for n, g in given.items() if g["anew"]}, {}, "uploads that were fetched twice")
            # What is over has left nothing behind, neither in its notes nor where it works.
            running = len(self.downloads()["now"])
            kept = [d for c in os.listdir(self.notes) if os.path.isdir(os.path.join(self.notes, c)) for d in os.listdir(os.path.join(self.notes, c))]
            self.assertLessEqual(len(kept), running, kept)
            there = [f for _, _, files in os.walk(self.usenet.folder) for f in files if not f.startswith(".")]
            self.assertTrue(running or not there, there)
        self.no_strangers()


del Sofa
if __name__ == "__main__":
    unittest.main(argv=[sys.argv[0]] + REST, verbosity=1)
