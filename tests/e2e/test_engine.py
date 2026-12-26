"""What becomes of what arrtery fetches by itself when it is ended, whatever it is just at, when the disk is pulled out that it
works on, and when nothing about an upload is easy. What goes wrong with news servers is in test_usenet.py.

    ARRTERY_SEED=42 ./dev e2e -k as_it_was_posted    the same moments again
"""
import glob
import hashlib
import json
import os
import random
import sys
import time
import unittest

import harness
from test_dying import FILMS
from test_usenet import Ours

# Moments that are soon over are looked for often, with a pause in between, and a slow machine needs long for each.
harness.MOST_CALLS = 4_000


class Archives(Ours):
    KINDS = ["plain", "rar", "rar-shut", "rar4", "7z", "7z-packed", "zip"]

    def test_each_kind_is_opened_locked_or_not_and_mended_first(self):
        """In half of them no name says anything, and of most of them two articles are not what was posted."""
        asked = []
        for n, (kind, password) in enumerate([(k, "") for k in self.KINDS] + [(k, "sesame & more") for k in self.KINDS[1:]]):
            p = self.show(FILMS[n], "MOSSY" if n % 2 else "HARBR", box=kind, password=password)
            # Nobody posts anything to repair a video with that lies there as it is.
            if kind != "plain":
                self.mock("articles/" + p["id"], lacks=1, spoil=1, crc="right")
            asked.append((kind, password, self.ask_for(FILMS[n]), p["id"]))
        for kind, password, id, post in asked:
            with self.subTest(kind=kind, password=password):
                self.is_what_was_posted(self.ready(id)["file"]["path"], post)
        self.assertEqual(self.blamed(), [])
        self.eventually(lambda: self.on_disk(self.usenet.folder) == [], what="nothing to be left behind")


class TheDisk(Ours):
    """Files are on a disk of their own while they come, and somebody pulls it out."""
    def pull_out(self, leaves):
        """`leaves`: the folder it was mounted on is still there, with nothing in it, as on Linux and in a container."""
        os.rename(self.usenet.folder, self.usenet.folder + ".away")
        if leaves:
            os.makedirs(self.usenet.folder)

    def put_back(self, leaves):
        if leaves:
            self.assertEqual(os.listdir(self.usenet.folder), [], "something was put where the disk should be")
            os.rmdir(self.usenet.folder)
        os.rename(self.usenet.folder + ".away", self.usenet.folder)

    def pulled(self, title, leaves, ends, when, drag=""):
        """The disk goes away when `when()` is so, and arrtery is ended as well when it `ends`. Some hours later it is back."""
        self.server.inject(*([drag] if drag else []))
        p = self.show(title)
        self.mock("articles/" + p["id"], lacks=1)
        id = self.ask_for(title)
        self.eventually(when(id), wait=40, every=0.05)
        self.pull_out(leaves)
        if ends:
            self.server.restart()
        self.assertEqual(self.eventually(lambda: self.problem(), wait=20)["cause"], "storage")
        self.assertIn("disk", self.eventually(lambda: "disk" in self.said(id).lower() and self.said(id).lower()))
        self.server.inject()
        for _ in range(3):
            self.mock("clock", advance="2h")
            time.sleep(0.7)
        self.assertIn(self.units(id)[""]["status"], ("fetching", "ordered"))
        self.put_back(leaves)
        self.usenet.set(seconds=1)
        self.is_what_was_posted(self.ready(id)["file"]["path"], p["id"])
        self.eventually(lambda: self.problem() is None)
        g = self.mock("news")["given"][p["name"]]
        self.assertEqual(g["anew"], 0, g)
        self.assertLess(g["again"], g["of"] * 2 / 3, "only what had not got there yet")
        self.assertEqual(self.blamed(), [])

    def halfway(self, id):
        before = self.news_of()["articles"]
        return lambda: self.news_of()["articles"] > before + 15

    def test_in_the_middle_of_a_download(self):
        for n, (leaves, ends) in enumerate([(False, False), (True, False), (False, True), (True, True)]):
            with self.subTest(leaves=leaves, ends=ends):
                self.usenet.set(seconds=10)
                self.pulled(FILMS[n], leaves, ends, self.halfway)

    def test_while_it_is_repaired_and_unpacked(self):
        for n, (words, leaves, ends) in enumerate([("Repairing", True, False), ("Unpacking", True, False), ("Unpacking", False, True)]):
            with self.subTest(words, leaves=leaves, ends=ends):
                self.pulled(FILMS[n], leaves, ends, lambda id: lambda: words in str(self.downloads()["now"]), drag="drag 100")


    def test_with_a_finished_film_on_it_that_nobody_could_take_yet(self):
        """The disk with the films went first, so the film has to wait where it came in. Then that one goes too."""
        self.put(self.films, "x.txt", 5)
        self.usenet.set(seconds=4)
        p = self.show("copperwing")
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.units(id)[""]["status"] == "fetching")
        os.rename(self.films, self.films + ".away")
        os.makedirs(self.films)
        self.mock("clock", advance="2m")
        self.eventually(lambda: self.units(id)[""]["status"] == "filing", wait=40)
        self.pull_out(True)
        self.server.restart()
        for _ in range(3):
            self.mock("clock", advance="2h")
            time.sleep(1)
        self.assertIn(self.units(id)[""]["status"], ("filing", "fetching"))
        self.assertEqual((self.blamed(), self.on_disk(self.films)), ([], []))
        self.put_back(True)
        os.rmdir(self.films)
        os.rename(self.films + ".away", self.films)
        self.mock("clock", advance="2m")
        self.is_what_was_posted(self.ready(id)["file"]["path"], p["id"])
        self.assertEqual((self.blamed(), list(self.usenet.given().values())), ([], [1]))
        self.eventually(lambda: self.on_disk(self.usenet.folder) == [], what="nothing to be left behind")


class Ending(Ours):
    """Somebody stops arrtery, or it is killed, whatever it is just at."""
    MOMENTS = ["Downloading", "Checking files", "Repairing", "Unpacking"]

    def stop(self):
        began = time.monotonic()
        self.server.stop()
        took = time.monotonic() - began
        self.assertLess(took, 5 * harness.SLOW)
        return took

    def test_it_stops_within_five_seconds_whatever_it_is_at(self):
        asked = []
        for n, words in enumerate(self.MOMENTS):
            with self.subTest(words):
                self.server.inject("drag 100")
                p = self.show(FILMS[n])
                self.mock("articles/" + p["id"], lacks=1)
                asked.append((self.ask_for(FILMS[n]), p["id"]))
                self.eventually(lambda: words in str(self.downloads()["now"]), wait=40, every=0.05)
                self.stop()
                self.server.start()
        self.server.inject()
        for id, post in asked:
            self.is_what_was_posted(self.ready(id)["file"]["path"], post)
        self.assertEqual(self.blamed(), [])

    def test_it_stops_while_it_looks_whether_all_of_it_is_there(self):
        p = self.show("copperwing")
        self.mock("trouble", service="news", how="hang", only="STAT")
        id = self.ask_for("copperwing")
        self.eventually(lambda: "Checking availability" in str(self.downloads()["now"]), wait=40, every=0.05)
        self.stop()
        self.mock("trouble", method="DELETE")
        self.server.start()
        self.is_what_was_posted(self.ready(id)["file"]["path"], p["id"])

    def test_nor_does_a_server_that_says_nothing_keep_it(self):
        """Neither one that stopped in the middle of an article, nor one that takes a call and does not even greet."""
        self.usenet.set(seconds=30)
        self.only()
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.news_of()["articles"] > 3)
        self.mock("trouble", service="news", how="hang")
        time.sleep(1.5)
        self.stop()
        self.server.start()
        self.eventually(lambda: self.units(id)[""]["status"] in ("ordered", "fetching"))
        time.sleep(2)
        self.stop()
        self.mock("trouble", method="DELETE")
        self.usenet.set(seconds=1)
        self.server.start()
        self.ready(id)


class Large(Ours):
    """Articles as large as they really are, sixty megabytes of them, that somebody fetches by hand."""
    def noted(self):
        """What the engine wrote down about each download."""
        for file in glob.glob(os.path.join(self.server.home, "parts", "usenet", "*", "*", "download")):
            with open(file) as f:
                yield {k: v for k, v in json.load(f).items() if k in ("id", "stage", "fault_kind", "said", "touched", "mended", "tries")}

    def test_it_is_ended_again_and_again_and_comes_out_as_it_was_posted(self):
        """At any moment, as often stopped as killed."""
        seed = int(os.environ.get("ARRTERY_SEED") or random.randrange(1_000_000))
        print("\nARRTERY_SEED={}".format(seed), file=sys.__stdout__, flush=True)
        luck = random.Random(seed)
        p = self.mock("posts/new", title="copperwing", name="Copperwing.2025.1080p.WEB.H264-LARGE", group="LARGE", bytes=60_000_000, posted="2026-06-01", sites=[], whole=1, box="rar")
        self.mock("articles/" + p["id"], lacks=1, spoil=1, crc="right")
        (post,) = self.mock("posts/{}?nzb=1".format(p["id"]))
        self.usenet.set(seconds=2)
        # Repairing and unpacking take a second or two each then, and are met as well.
        self.server.inject("drag 5")
        by_hand = os.path.join(self.usenet.folder, "add")
        os.makedirs(by_hand, exist_ok=True)
        with open(os.path.join(by_hand, "A large one.nzb"), "w") as f:
            f.write(post["nzb"])
        done = lambda: [f for f in self.on_disk(self.usenet.folder) if f.startswith("A large one.[hand-")]
        with self.subTest("ARRTERY_SEED={}".format(seed)):
            ends = 0
            while not done() and ends < 16:
                time.sleep(luck.uniform(0.3, 1.5))
                if luck.random() < 0.5:
                    began = time.monotonic()
                    self.server.stop()
                    self.assertLess(time.monotonic() - began, 5 * harness.SLOW)
                else:
                    self.server.kill()
                ends += 1
                self.server.start()
            self.server.inject()
            try:
                (film,) = self.eventually(done, wait=40)
            except AssertionError:
                self.fail("after {} ends it still is not there: {}".format(ends, list(self.noted())))
            # It has its own name, because that is no riddle.
            self.assertEqual(os.path.basename(film), "Copperwing.2025.1080p.WEB.H264-LARGE.mkv")
            with open(os.path.join(self.usenet.folder, film), "rb") as f:
                self.assertEqual(hashlib.md5(f.read()).hexdigest(), post["inside"][os.path.basename(film)])
            self.eventually(lambda: self.on_disk(self.usenet.folder) == [film], what="nothing else to be left there")
            given = self.mock("news")["given"][p["name"]]
            self.assertLess(given["again"], 10 * ends + 10)


del Ours
if __name__ == "__main__":
    unittest.main()
