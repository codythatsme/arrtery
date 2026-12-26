"""Choosing folders, looking for them, and disks that come and go."""
import os
import shutil
import sys
import threading
import time
import unittest
from urllib.parse import quote

from harness import E2E

MARK = ".arrtery-folder"


class Folders(E2E):
    def setUp(self):
        super().setUp()
        self.owner()

    def put(self, status=None, **more):
        body = {"tv": self.tv, "films": self.films}
        body.update(more)
        return self.api("PUT", "/api/folders", body, status=status)

    def fill(self, folder, n, at="Copperwing (2021)"):
        os.makedirs(os.path.join(folder, at), exist_ok=True)
        for i in range(n):
            open(os.path.join(folder, at, "video {}.mkv".format(i)), "w").close()

    def health(self, which):
        return next(r for r in self.api("GET", "/api/health")["roots"] if r["id"] == which)

    def seen(self, which, **want):
        """Waits until the server sees it like this. Asking makes it look again."""
        def look():
            f = self.api("GET", "/api/folders")[which]
            return f if f and all(f[k] == v for k, v in want.items()) else None
        return self.eventually(look, wait=15, every=0.3, what="{} to be {}".format(which, want))


class Choosing(Folders):
    def test_none_to_begin_with(self):
        self.assertEqual(self.api("GET", "/api/folders"), {"tv": None, "films": None})

    def test_one_that_is_given_up_has_nothing_of_ours_in_it(self):
        self.fill(self.films, 2)
        self.put()
        other = os.path.join(self.world.home, "media", "other films")
        self.fill(other, 1)
        self.put(films=other)
        self.assertEqual((os.listdir(self.films), sorted(os.listdir(other))), (["Copperwing (2021)"], [MARK, "Copperwing (2021)"]))
        # Somebody else's file is left alone, whatever it is called.
        with open(os.path.join(other, MARK), "w") as f:
            f.write("folder of-another-arrtery\n")
        self.put()
        self.assertTrue(os.path.exists(os.path.join(other, MARK)))
        self.assertTrue(os.path.exists(os.path.join(self.films, MARK)))

    def test_what_is_found_in_them(self):
        self.fill(self.films, 3)
        self.fill(self.tv, 2, "Paper Comets/Season 01")
        got = self.put()
        for which, path, n in (("tv", self.tv, 2), ("films", self.films, 3)):
            f = got[which]
            self.assertEqual({k: f[k] for k in f if k != "free_bytes"}, {"path": path, "there": True, "writable": True, "videos": n, "counting": False, "said": None, "unread": None})
            self.assertGreater(f["free_bytes"], 1000)
            self.assertTrue(os.path.exists(os.path.join(path, MARK)))
        self.assertEqual(self.api("GET", "/api/folders")["films"]["videos"], 3)
        self.assertEqual([(r["id"], r["path"], r["there"], r["snag"]) for r in self.api("GET", "/api/health")["roots"]], [("tv", self.tv, True, None), ("films", self.films, True, None)])
        # It is all still there after the worst that can happen.
        self.server.restart()
        self.assertEqual(self.api("GET", "/api/folders")["tv"]["path"], self.tv)
        self.seen("tv", videos=2, counting=False)

    def test_one_is_enough_and_both_are_said(self):
        self.assertIsNone(self.put(films=None)["films"])
        self.assertEqual(self.api("PUT", "/api/folders", {"tv": self.tv}, status=400)["error"]["field"], "films")
        self.assertEqual(self.api("GET", "/api/folders")["tv"]["path"], self.tv)
        self.assertEqual(self.put(tv=None, films=None), {"tv": None, "films": None})

    def test_what_will_not_do(self):
        a_file = os.path.join(self.films, "file")
        open(a_file, "w").close()
        os.makedirs(os.path.join(self.tv, "inside"))
        link = os.path.join(self.folder, "link")
        os.symlink(self.tv, link)
        in_ours = os.path.join(self.server.home, "media", "tv")
        os.makedirs(in_ours)
        for tv, films, status, field in (
            (self.tv, self.tv, 422, "films"),
            (self.tv, self.tv + "/", 422, "films"),
            (self.tv, os.path.join(self.tv, "inside"), 422, "films"),
            (os.path.join(self.films, "..", "films"), self.films, 422, "films"),
            (link, self.tv, 422, "films"),                                  # the same folder by another way
            (link, os.path.join(self.tv, "inside"), 422, "films"),
            ("/", None, 422, "tv"),                                         # arrtery's own things are somewhere below it
            (self.folder, None, 422, "tv"),
            (in_ours, None, 422, "tv"),                                     # and nobody else's are among them
            (self.tv, self.films + "-nowhere", 422, "films"),
            (a_file, None, 422, "tv"),
            ("media/tv", None, 400, "tv"),
            ("", None, 400, "tv"),
            (7, None, 400, "tv"),
            ("/a\0b", None, 400, "tv"),
            ("/" + "x" * 5000, None, 400, "tv"),
        ):
            with self.subTest(tv=str(tv)[:80], films=films):
                a = self.api.ask("PUT", "/api/folders", {"tv": tv, "films": films})
                self.assertEqual((a.status, a.json["error"]["field"]), (status, field), a)
                self.assertTrue(a.json["error"]["said"])
        self.assertEqual(self.api("GET", "/api/folders"), {"tv": None, "films": None})
        self.assertFalse(os.path.exists(os.path.join(self.tv, MARK)), "nothing is written before everything was looked at")

    def test_a_folder_it_may_only_look_in(self):
        self.fill(self.films, 1)
        os.chmod(self.films, 0o555)
        self.addCleanup(os.chmod, self.films, 0o755)
        if os.access(self.films, os.W_OK):
            return                          # nothing is shut to root
        f = self.put()["films"]
        self.assertEqual((f["there"], f["writable"], f["videos"]), (True, False, 1))
        self.assertIn("permission", f["said"])
        # Mended, it is noticed by itself, and the folder gets its mark after all.
        os.chmod(self.films, 0o755)
        self.seen("films", writable=True, said=None)
        self.eventually(lambda: os.path.exists(os.path.join(self.films, MARK)))

    def test_a_big_tree_is_counted_on_the_side(self):
        for n in range(120):
            self.fill(self.tv, 25, "Show {}/Season 01".format(n))
        self.server.stop()
        self.server.on_a_sick_host()        # every folder takes a while to open
        self.server.env["SICK_SLOW_FOLDERS"] = "20"
        self.server.start()
        began = time.monotonic()
        first = self.put()["tv"]
        self.assertLess(time.monotonic() - began, 4)
        self.assertTrue(first["counting"])
        self.assertLess(first["videos"], 3000)
        grown = self.eventually(lambda: (lambda f: f if f["videos"] > first["videos"] else None)(self.api("GET", "/api/folders")["tv"]), every=0.3)
        self.assertTrue(grown["videos"] <= 3000)
        self.seen("tv", videos=3000, counting=False)


class ComingAndGoing(Folders):
    def test_an_empty_folder_where_the_disk_was_is_not_the_disk(self):
        """A file that cannot be seen is not taken as deleted."""
        self.fill(self.films, 4)
        self.put()
        aside = self.films + "-unplugged"
        os.rename(self.films, aside)
        self.assertIn("not there", self.seen("films", there=False)["said"])
        os.mkdir(self.films)                # what a disk leaves behind
        self.eventually(lambda: "not the disk" in self.api("GET", "/api/folders")["films"]["said"], wait=15, every=0.3, what="the empty folder to be seen through")
        h = self.health("films")
        self.assertEqual((h["there"], h["free_bytes"], h["snag"]["cause"]), (False, None, "storage"))
        self.assertIn("Nothing is deleted", h["snag"]["said"])
        self.assertIsNone(self.health("tv")["snag"], "the other one has nothing to do with it")
        # Choosing something else for the shows does not make the empty folder right.
        other = os.path.join(self.folder, "other shows")
        os.mkdir(other)
        self.assertFalse(self.put(tv=other)["films"]["there"])
        self.assertFalse(os.path.exists(os.path.join(self.films, MARK)))
        os.rmdir(self.films)
        os.rename(aside, self.films)
        self.assertEqual(self.seen("films", there=True, counting=False)["videos"], 4)
        self.assertIsNone(self.health("films")["snag"])
        self.assertIn("is back", self.server.tail())

    def test_away_from_the_start(self):
        self.fill(self.films, 4)
        self.put()
        self.server.stop()
        os.rename(self.films, self.films + "-unplugged")
        self.server.start()
        f = self.seen("films", there=False)
        self.assertEqual(f["videos"], 4, "what was there is remembered")

    def test_two_disks_that_changed_places(self):
        self.fill(self.films, 4)
        self.fill(self.tv, 4)
        self.put()
        for a, b in ((self.films, "x"), (self.tv, self.films), ("x", self.tv)):
            os.rename(a if a != "x" else self.folder + "/x", b if b != "x" else self.folder + "/x")
        self.seen("films", there=False)
        self.seen("tv", there=False)

    def test_somebody_who_tidies_away_our_file(self):
        self.fill(self.films, 4)
        self.put()
        mark = os.path.join(self.films, MARK)
        was = open(mark).read()
        os.remove(mark)
        self.eventually(lambda: self.api("GET", "/api/folders") and os.path.exists(mark), wait=15, every=0.3, what="our file to be put back")
        self.assertEqual(open(mark).read(), was)
        self.assertTrue(self.seen("films", there=True))

    def test_a_new_disk_is_right_when_the_owner_says_so(self):
        self.fill(self.films, 40)
        self.put()
        shutil.rmtree(self.films)
        os.mkdir(self.films)
        self.fill(self.films, 3)
        self.seen("films", there=False)
        self.assertFalse(self.put()["films"]["there"])
        # The answer waits a second and a half for the disk to be looked at. On a busy machine that may not be enough.
        self.put(anew=["films"])
        self.assertEqual(self.seen("films", counting=False, there=True)["videos"], 3)
        self.assertTrue(os.path.exists(os.path.join(self.films, MARK)))

    def test_a_library_that_moved_to_another_disk(self):
        self.fill(self.films, 4)
        self.put()
        moved = os.path.join(self.folder, "bigger disk")
        shutil.move(self.films, moved)
        was = open(os.path.join(moved, MARK)).read()
        self.assertEqual(self.put(films=moved)["films"]["videos"], 4)
        self.assertEqual(open(os.path.join(moved, MARK)).read(), was)

    def test_a_disk_that_hangs_keeps_nobody_waiting(self):
        self.fill(self.films, 4)
        self.put()
        self.server.stop()
        self.server.on_a_sick_host()
        self.server.env["SICK_HANGING_FOLDER"] = self.films
        self.server.start()
        began = time.monotonic()
        for _ in range(3):
            self.assertFalse(self.api("GET", "/api/folders")["films"]["there"])
            self.api("GET", "/api/health")
            self.assertTrue(self.api("GET", "/api/folders")["tv"]["there"])
        self.assertLess(time.monotonic() - began, 15)
        # Nor does it keep arrtery from stopping.
        self.server.stop()
        self.assertIn("without waiting for it", self.server.tail())

    def test_open_pages_hear_of_it(self):
        self.put()
        events = self.api.events(wait=20)
        os.rename(self.films, self.films + "-unplugged")
        heard = []
        threading.Thread(target=lambda: [heard.append(e) for e in events], daemon=True).start()
        self.seen("films", there=False)
        self.eventually(lambda: any(e == "changed" and "health" in d["what"] and "folders" in d["what"] for e, d in heard))


class Browsing(Folders):
    def browse(self, path, status=None):
        return self.api("GET", "/api/browse?path=" + quote(path), status=status)

    def test_only_folders_and_the_way_up(self):
        for name in ("Shows", "films", "a b", "Zoë", 'od"d\nname', "%41", "+plus"):
            os.makedirs(os.path.join(self.films, name, "inner"))
        for name in ("film.mkv", ".hidden", "@eaDir", "lost+found"):
            (os.mkdir if "." not in name[1:] else lambda p: open(p, "w").close())(os.path.join(self.films, name))
        os.symlink(os.path.join(self.films, "Shows"), os.path.join(self.films, "linked"))
        os.symlink("/nowhere/at/all", os.path.join(self.films, "dangling"))
        os.symlink(os.path.join(self.films, "circle"), os.path.join(self.films, "circle"))
        got = self.browse(self.films)
        self.assertEqual((got["path"], got["up"]), (self.films, os.path.dirname(self.films)))
        self.assertEqual([f["name"] for f in got["folders"]], ["%41", "+plus", "a b", "films", "linked", 'od"d\nname', "Shows", "Zoë"] if sys.platform != "darwin" else [f["name"] for f in got["folders"]])
        self.assertEqual({f["name"] for f in got["folders"]} - {"Zoë", "Zoe\u0308"}, {"%41", "+plus", "a b", "films", "linked", 'od"d\nname', "Shows"})
        for f in got["folders"]:
            self.assertEqual([x["name"] for x in self.browse(f["path"])["folders"]], ["inner"], f)
        self.assertEqual(self.browse(self.films + "//Shows/../Shows/")["path"], os.path.join(self.films, "Shows"))

    def test_whoever_starts_with_nothing_makes_them_here(self):
        top = os.path.join(self.films, "nothing yet")
        os.mkdir(top)
        make = lambda names, path=top, status=None: self.api("POST", "/api/browse", {"path": path, "names": names}, status=status)
        self.assertEqual([f["name"] for f in make(["films", " tv "])["folders"]], ["films", "tv"])
        self.assertTrue(os.path.isdir(os.path.join(top, "tv")))
        # Pressed twice it is the same, and they can be chosen at once.
        self.assertEqual(len(make(["tv"])["folders"]), 2)
        both = self.api("PUT", "/api/folders", {"tv": top + "/tv", "films": top + "/films"})
        self.assertEqual((both["tv"]["writable"], both["films"]["there"]), (True, True))
        for names in (["../out"], ["a/b"], [".hidden"], ["x" * 300], ["two\nlines"], [".."]):
            self.assertEqual(make(names, status=422)["error"]["field"], "names", names)
        for names in ([], [""], ["a", "b", "c", "d", "e"]):
            make(names, status=400)
        make(["films"], path="relative", status=400)
        make(["films"], path=top + "/nowhere", status=422)
        self.assertFalse(os.path.exists(top + "/nowhere"))
        if os.geteuid() != 0:
            os.chmod(top, 0o555)
            self.assertIn("permission to write", make(["more"], status=422)["error"]["said"])
            os.chmod(top, 0o755)
        self.assertEqual(sorted(os.listdir(top)), ["films", "tv"])

    def test_the_top(self):
        top = self.browse("/")
        self.assertIsNone(top["up"])
        self.assertTrue(top["folders"])
        self.assertFalse({"/proc", "/sys", "/dev"} & {f["path"] for f in top["folders"]})
        self.assertEqual(self.api("GET", "/api/browse"), top)
        # Whoever starts it can say where the collection is, and then choosing begins there.
        for told, begins in ((self.films, self.films), (self.films + "/nowhere", "/"), ("films", "/")):
            self.server.env["ARRTERY_MEDIA"] = told
            self.server.restart()
            self.assertEqual((self.api("GET", "/api/browse")["path"], self.browse("/")), (begins, top))

    def test_what_cannot_be_looked_into(self):
        open(os.path.join(self.films, "file"), "w").close()
        shut = os.path.join(self.films, "shut")
        os.mkdir(shut, 0o000)
        self.addCleanup(os.chmod, shut, 0o755)
        self.browse(self.films + "/nowhere", status=404)
        self.browse(self.films + "/file", status=400)
        self.browse("relative", status=400)
        self.assertEqual(self.api.ask("GET", "/api/browse?path=%zz").status, 400)
        if not os.access(shut, os.R_OK):
            self.assertIn("permission", self.browse(shut, status=403)["error"]["said"])
        self.assertIn("shut", [f["name"] for f in self.browse(self.films)["folders"]])

    def test_thousands_of_folders(self):
        for n in range(5000):
            os.mkdir(os.path.join(self.films, "title {:04}".format(n)))
        began = time.monotonic()
        self.assertEqual(len(self.browse(self.films)["folders"]), 5000)
        self.assertLess(time.monotonic() - began, 3)

    def test_a_name_that_is_no_text(self):
        if sys.platform == "darwin":
            return                          # a Mac's disks take no such names
        os.mkdir(os.path.join(self.films, "fine").encode())
        os.mkdir(self.films.encode() + b"/caf\xe9")
        self.assertEqual([f["name"] for f in self.browse(self.films)["folders"]], ["fine"])


if __name__ == "__main__":
    unittest.main()
