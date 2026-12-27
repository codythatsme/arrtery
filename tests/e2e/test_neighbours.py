"""Folders that arrtery is not alone in. Another program puts films there, trades them for sharper ones, gives folders other
names, and leaves some that nobody else may read. What is there is never fetched again, and nobody is asked about what others do
every day."""
import json
import os
import sqlite3
import shutil
import unittest

from clients import a_program
from harness import ROOT
from test_fetching import Fetching

KETTLE = "Kettle & Co (2009)"


class Neighbours(Fetching):
    def health(self, root):
        return next(r for r in self.api("GET", "/api/health")["roots"] if r["id"] == root)

    def shut(self, *path):
        """A folder that another program made under another user."""
        there = os.path.join(*path)
        os.chmod(there, 0)
        self.addCleanup(lambda: os.path.isdir(there) and os.chmod(there, 0o755))
        return there

    def look_again(self):
        """Somebody presses "Look again", which is what happens by itself every six hours."""
        self.api("POST", "/api/recognition", {"do": "go"})
        self.settled()

    def a_later_look(self):
        """Six hours pass."""
        self.mock("clock", advance=22200)
        self.look_again()

    def added(self):
        return self.usenet.given()


@unittest.skipIf(os.geteuid() == 0, "nothing is closed to root")
class Unreadable(Neighbours):
    def test_what_cannot_be_read_is_said_and_not_fetched_again(self):
        # arrtery watches the folders, and must not read them before two of them are closed.
        self.server.stop()
        with sqlite3.connect(os.path.join(self.server.home, "arrtery.db")) as db:
            db.execute("DELETE FROM setting WHERE name = 'recognition.done'")
        db.close()
        self.mock("shelve", folder=self.films, titles=["slow-thunder", "gravelmouth"], kind="film")
        self.mock("shelve", folder=self.tv, titles=["sable-junction"], kind="show")
        show = next(d for d in os.listdir(self.tv) if d.startswith("Sable"))
        film = next(d for d in os.listdir(self.films) if d.startswith("Slow"))
        closed = [self.shut(self.films, film), self.shut(self.tv, show, "Season 02")]
        self.server.start()
        self.look_again()
        # Both are named, where somebody looks who wonders, although nothing of either was ever on the books.
        for root, name in (("films", film), ("tv", show + "/Season 02")):
            said = self.eventually(lambda: self.health(root)["problem"], what="a word about " + name)["said"]
            self.assertIn("Cannot read “{}”".format(name), said)
        self.eventually(lambda: [n for n in self.news() if "Library read" in n and "2 unreadable" in n])
        # Somebody asks for them, and for something else.
        ids = [self.ask_for("slow-thunder"), self.ask_for("sable-junction")]
        self.ready(self.ask_for("copperwing"))
        for id, which, name in ((ids[0], "", film), (ids[1], "2x01", show + "/Season 02")):
            self.eventually(lambda: "Folder “{}” is unreadable".format(name) in (self.units(id)[which]["said"] or ""), what=name)
        self.never(lambda: [o for o in self.downloads()["now"] if o["title"]["id"] in ids], wait=4)
        self.assertEqual([p for p in self.added() if "Copperwing" not in p], [])
        # Whoever looks after the folders lets arrtery read them. It finds out by itself, long before six hours have passed.
        for d in closed:
            os.chmod(d, 0o755)
        self.mock("clock", advance="2m")
        self.eventually(lambda: self.units(ids[0])[""]["status"] == "here" and self.units(ids[1])["2x01"]["status"] == "here", wait=40)
        self.eventually(lambda: not self.health("films")["problem"] and not self.health("tv")["problem"])
        self.assertEqual([p for p in self.added() if "Copperwing" not in p], [])

    def test_a_drawer_that_cannot_be_read_may_hold_whatever_somebody_asks_for(self):
        """Its name says nothing about what is in it, so the owner is asked once, and the answer is about the folder."""
        self.mock("shelve", folder=os.path.join(self.films, "Kids"), titles=["slow-thunder"], kind="film")
        self.mock("shelve", folder=self.films, titles=["gravelmouth"], kind="film")
        kids = self.shut(self.films, "Kids")
        self.look_again()
        self.assertIn("Cannot read “Kids”", self.eventually(lambda: self.health("films")["problem"])["said"])
        id = self.ask_for("slow-thunder")
        q = self.eventually(lambda: [q for q in self.api("GET", "/api/questions")["questions"] if q["kind"] == "unread"], what="a question")[0]
        self.assertEqual((q["files"], q["count"], q["id"]), (["Kids"], 1, "bfilms"))
        self.assertEqual(set(q), set(next(x for x in json.loads((ROOT / "contract" / "questions.json").read_text())["questions"] if x["kind"] == "unread")))
        self.assertIn("may contain Slow Thunder", q["said"])
        self.assertIn("Folder “Kids” is unreadable", self.units(id)[""]["said"])
        self.assertEqual(len([n for n in self.news() if "in “Kids”, which cannot be read" in n]), 1)
        self.never(lambda: self.added(), wait=4)
        # It can be read again: that is the answer, and nobody has to give one.
        os.chmod(kids, 0o755)
        self.mock("clock", advance="2m")
        self.eventually(lambda: self.units(id)[""]["status"] == "here", wait=40)
        self.assertEqual([q for q in self.api("GET", "/api/questions")["questions"] if q["kind"] == "unread"], [])
        # Shut again, with something else that is asked for. The owner says to wait, and thinks otherwise a day later: then it is
        # fetched, and so is all that follows.
        os.chmod(kids, 0)
        self.look_again()
        other = self.ask_for("copperwing")
        self.eventually(lambda: [q for q in self.api("GET", "/api/questions")["questions"] if q["kind"] == "unread"])
        said = lambda: {k: v for k, v in self.api("GET", "/api/folders")["films"]["unread"].items() if k != "said"}
        self.assertEqual(said(), {"folders": ["Kids"], "count": 1, "go_on": None})
        self.assertEqual(set(self.api("GET", "/api/folders")["films"]["unread"]), set(json.loads((ROOT / "contract" / "folders.unread.json").read_text())["films"]["unread"]))
        self.api("POST", "/api/questions/" + q["id"], {"go_on": False})
        self.eventually(lambda: "is unreadable, waiting" in self.units(other)[""]["said"])
        self.assertEqual([q for q in self.api("GET", "/api/questions")["questions"] if q["kind"] == "unread"], [])
        self.assertIs(said()["go_on"], False)
        self.api("POST", "/api/questions/" + q["id"], {"go_on": True})
        self.assertIs(said()["go_on"], True)
        self.ready(other)
        self.assertIn("Cannot read", self.health("films")["problem"]["said"])
        self.ready(self.ask_for("marrow-and-tin"))
        self.api("POST", "/api/questions/" + q["id"], {"go_on": True}, status=404)


    def test_one_folder_of_a_show_that_cannot_be_read_keeps_nothing_else_from_its_place(self):
        """Whatever may be in it waits, and the other seasons go on: also what is finished already."""
        self.mock("shelve", folder=self.tv, titles=["kettle-and-co"], kind="show")
        show = next(d for d in os.listdir(self.tv) if d.startswith("Kettle"))
        os.remove(next(os.path.join(self.tv, f) for f in self.on_disk(self.tv) if "S01E02" in f))
        self.put(self.tv, show + "/Extras/more/x.mkv")
        os.symlink("/nowhere/at/all", os.path.join(self.tv, show, "Season 05"))
        self.shut(self.tv, show, "Season 02")
        self.shut(self.tv, show, "Extras", "more")
        self.look_again()
        self.ready(self.ask_for("kettle-and-co", monitor="season", season=1), "1x02")
        self.assertEqual({os.path.dirname(f) for f in self.on_disk(self.tv) if "S01E02" in f}, {show + "/Season 01"})
        self.eventually(lambda: self.downloads()["now"] == [])


class Beside(Neighbours):
    def test_what_another_program_has_just_put_there_is_not_fetched(self):
        self.mock("shelve", folder=self.tv, titles=["kettle-and-co"], kind="show")
        show = next(d for d in os.listdir(self.tv) if d.startswith("Kettle"))
        five = next(os.path.join(self.tv, show, "Season 02", f) for f in os.listdir(os.path.join(self.tv, show, "Season 02")) if "S02E05" in f)
        size = os.path.getsize(five)
        os.remove(five)
        self.look_again()
        self.eventually(lambda: self.recognition()["known"] > 5 and not self.recognition()["busy"])
        # An hour later the other program has found both, and calls them what it likes.
        self.put(self.films, "Copperwing (2025)/Copperwing (2025) 1080p.mkv", 100000)
        self.put(self.tv, show + "/Season 02/Kettle & Co. - S02E05 - Name WEBDL-1080p.mkv", size)
        film, series = self.ask_for("copperwing"), self.ask_for("kettle-and-co", monitor="season", season=2)
        self.ready(film)
        self.ready(series, "2x05")
        self.assertEqual(self.added(), {})
        self.assertEqual(self.on_disk(self.films), ["Copperwing (2025)/Copperwing (2025) 1080p.mkv"])
        self.assertEqual(len([f for f in self.on_disk(self.tv) if "S02E05" in f]), 1)

    def test_nor_what_it_put_into_a_drawer(self):
        """Some sort their films, and arrtery knows how from those that are there: in folders of their own, or loose."""
        self.mock("shelve", folder=os.path.join(self.films, "Drama", "New"), titles=["slow-thunder"], kind="film")
        for f in ("Kids/Gravelmouth (2016).mkv", "Kids/Marrow & Tin (2023).mkv"):
            self.put(self.films, f, 100000)
        self.look_again()
        self.eventually(lambda: self.recognition()["known"] == 3 and not self.recognition()["busy"])
        self.put(self.films, "Drama/Copperwing (2025)/Copperwing (2025) 1080p.mkv", 100000)
        self.put(self.films, "Kids/Two Moons over Kessel (2022).mkv", 100000)
        for key in ("copperwing", "two-moons"):
            self.ready(self.ask_for(key))
        self.assertEqual(self.added(), {})
        self.assertEqual(len(self.on_disk(self.films)), 5)

    def test_what_comes_while_ours_is_on_its_way_is_not_put_beside_it(self):
        self.usenet.set(seconds=6)
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.downloads()["now"] and self.downloads()["now"][0]["status"] == "fetching")
        self.put(self.films, "Copperwing (2025)/Copperwing (2025) 1080p.mkv", 100000)
        self.eventually(lambda: self.downloads()["now"] == [] and self.units(id)[""]["status"] == "here", wait=60)
        self.assertEqual(self.on_disk(self.films), ["Copperwing (2025)/Copperwing (2025) 1080p.mkv"])
        # And what was fetched for nothing does not stay behind.
        self.eventually(lambda: self.on_disk(self.usenet.folder) == [])

    def on_the_way(self, *ids):
        self.eventually(lambda: {o["title"]["id"] for o in self.downloads()["now"]} == set(ids), what="all of them to be on their way")

    def nothing_came_twice(self, *ids):
        """Nothing is on its way any more, and what lies in the folders are the copies that others put there."""
        self.eventually(lambda: self.downloads()["now"] == [] and all(self.one(i)["status"] == "here" for i in ids), wait=90, what="the end of all of it")
        self.assertEqual([f for f in self.on_disk(self.films) + self.on_disk(self.tv) if "-GRP" not in f], [])
        self.assertEqual([q for q in self.api("GET", "/api/questions")["questions"] if q["kind"] != "name"], [])

    def theirs(self, folder, *paths):
        for i, p in enumerate(paths):
            self.put(folder, p, 100000 + i)

    def eight(self, folder):
        """A season as another program files it."""
        return [folder + "/Kettle & Co - S01E{:02d} - x WEBDL-1080p-GRP.mkv".format(e) for e in range(1, 9)]

    def test_nor_beside_what_somebody_keeps_in_a_folder_with_another_name(self):
        """Both were asked for the same thing, and the other program was faster. It writes a number into the names of its folders,
        leaves out the year, or cannot write a colon."""
        self.usenet.set(seconds=6)
        ids = [self.ask_for("copperwing"), self.ask_for("slow-thunder-2"), self.ask_for("kettle-and-co", monitor="season", season=1)]
        self.on_the_way(*ids)
        self.theirs(self.films, "Copperwing (2025) {tmdb-1}/Copperwing.2025.1080p.WEB-DL-GRP.mkv", "Slow Thunder 2 Slightly Faster (2016)/Slow.Thunder.2.Slightly.Faster.2016.1080p-GRP.mkv")
        self.theirs(self.tv, *self.eight("Kettle & Co (2009) {tvdb-1}/Season 1"))
        self.nothing_came_twice(*ids)

    def test_when_both_begin_with_another_season_the_show_lies_in_one_folder(self):
        """One list feeds both. arrtery has nothing of the show yet, and what the other program files says which folder is its own."""
        self.usenet.set(seconds=6)
        id = self.ask_for("kettle-and-co", monitor="season", season=1)
        self.on_the_way(id)
        there = "Kettle & Co (2009) {tvdb-1}"
        self.theirs(self.tv, *[there + "/Season 2/Kettle & Co - S02E{:02d} - x WEBDL-1080p-GRP.mkv".format(e) for e in range(1, 9)])
        self.ready(id, "1x08")
        self.eventually(lambda: self.downloads()["now"] == [], wait=60)
        self.assertEqual({f.split("/")[0] for f in self.on_disk(self.tv)}, {there})
        self.assertEqual(len(self.on_disk(self.tv)), 16)

    def test_nobody_waits_for_a_look_that_does_not_come(self):
        """The owner stopped recognising. What may be the same waits and says for what, and another season does not."""
        self.usenet.set(seconds=6)
        self.look_again()
        self.api("POST", "/api/recognition", {"do": "stop"})
        film, show = self.ask_for("copperwing"), self.ask_for("kettle-and-co", monitor="season", season=1)
        self.on_the_way(film, show)
        self.theirs(self.films, "Copperwing (2025) {tmdb-1}/Copperwing.2025.1080p.WEB-DL-GRP.mkv")
        self.theirs(self.tv, *["Kettle & Co (2009) {{tvdb-1}}/Season 2/Kettle & Co - S02E{:02d} - x WEBDL-1080p-GRP.mkv".format(e) for e in range(1, 9)])
        self.ready(show, "1x08")
        self.eventually(lambda: "recognising is paused" in (self.units(film)[""]["said"] or ""), wait=30, what="why it waits")
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: self.downloads()["now"] == [] and self.units(film)[""]["status"] == "here", wait=60)
        self.assertEqual([f for f in self.on_disk(self.films) if "-GRP" not in f], [])

    @a_program      # one that goes on with what it has. arrtery's own engine rests.
    def test_nor_when_arrtery_dry_ran_meanwhile(self):
        self.usenet.set(seconds=6)
        id = self.ask_for("kettle-and-co", monitor="season", season=1)
        self.eventually(self.usenet.queue, what="the downloader to have it")
        self.api("PUT", "/api/dry-run", {"only": True})
        self.theirs(self.tv, *self.eight("Kettle & Co/Season 1"))
        self.eventually(lambda: not self.usenet.queue() and self.usenet.history())
        self.api("PUT", "/api/dry-run", {"only": False})
        self.nothing_came_twice(id)

    def test_a_second_way_to_what_is_there_is_no_news(self):
        """Somebody sorts with links: one folder of a show lies elsewhere and two lead to it. When all is gone through one of them
        is followed, and the other holds nothing back for ever."""
        away = os.path.join(self.mock.home, "elsewhere")
        self.mock("shelve", folder=away, titles=["kettle-and-co"], kind="show")
        show = next(d for d in os.listdir(away) if d.startswith("Kettle"))
        os.remove(next(os.path.join(away, f) for f in self.on_disk(away) if "S01E02" in f))
        for f in (KETTLE, "Kettle and Co"):
            os.symlink(os.path.join(away, show), os.path.join(self.tv, f))
        self.look_again()
        self.eventually(lambda: self.recognition()["known"] > 5)
        self.ready(self.ask_for("kettle-and-co", monitor="season", season=1), "1x02")
        self.assertEqual(len([f for f in self.on_disk(away) if "S01E02" in f]), 1)

    def test_copies_that_somebody_trades_are_no_question(self):
        """A season in sharper copies under other names, and one film that was really deleted."""
        self.mock("shelve", folder=self.films, titles=["slow-thunder", "gravelmouth", "copperwing"], kind="film")
        self.mock("shelve", folder=self.tv, titles=["kettle-and-co"], kind="show")
        self.look_again()
        show = next(d for d in os.listdir(self.tv) if d.startswith("Kettle"))
        old = [f for f in self.on_disk(self.tv) if "Season 02" in f]
        self.assertGreater(len(old), 5)
        for i, f in enumerate(old):
            code = f.split(" - ")[1]
            os.remove(os.path.join(self.tv, f))
            self.put(self.tv, "{}/Season 02/Kettle & Co. - {} - x Bluray-1080p Proper.mkv".format(show, code), 200000 + i)
        gone = next(f for f in self.on_disk(self.films) if f.startswith("Slow"))
        shutil.rmtree(os.path.dirname(os.path.join(self.films, gone)))
        for _ in range(12):
            self.a_later_look()
        self.assertEqual([q for q in self.api("GET", "/api/questions")["questions"] if q["kind"] == "files"], [])
        self.assertTrue([n for n in self.news() if n == "{} videos replaced in the folder with shows".format(len(old))], self.news())
        self.assertEqual([n for n in self.news() if "removed from its folder" in n], ["“{}” removed from its folder".format(os.path.basename(gone))])

    def test_a_show_whose_folder_got_another_name_is_not_torn_in_two(self):
        self.usenet.set(seconds=1)
        id = self.ask_for("kettle-and-co", monitor="season", season=1)
        self.ready(id, "1x01")
        self.eventually(lambda: self.downloads()["now"] == [], wait=60)
        had = self.on_disk(self.tv)
        self.assertTrue(all(f.startswith(KETTLE + "/") for f in had), had)
        self.look_again()
        named = KETTLE + " {tvdb-900020}"
        os.rename(os.path.join(self.tv, KETTLE), os.path.join(self.tv, named))
        self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": "season", "season": 2})
        self.ready(id, "2x01")
        self.eventually(lambda: self.downloads()["now"] == [], wait=60)
        self.assertEqual({f.split("/")[0] for f in self.on_disk(self.tv)}, {named})
        self.assertGreater(len(self.on_disk(self.tv)), len(had))

    def ask_in_vain(self, title, **more):
        """Nobody has it, and arrtery knows that before anything else happens."""
        for p in self.mock("posts?title=" + title):
            self.mock("posts/" + p["id"], sites="")
        id = self.ask_for(title, **more)
        self.eventually(lambda: self.units(id)["1x08"]["said"] == "None available", what="it to be looked for")
        return id

    def test_a_show_that_another_program_files_stays_in_its_folder(self):
        """arrtery was asked for it while no site had any, and the other program was faster with all but the last one."""
        self.usenet.set(seconds=1)
        id = self.ask_in_vain("sable-junction", monitor="season", season=1)
        for e in range(1, 8):
            self.put(self.tv, "Sable Junction (2022) {{tvdb-1}}/Season 1/Sable Junction - S01E{:02d} - x WEBDL-1080p.mkv".format(e), 100000 + e)
        self.look_again()
        self.eventually(lambda: self.units(id)["1x07"]["status"] == "here")
        had = self.on_disk(self.tv)
        self.mock("posts/new", name="Sable.Junction.S01E08.1080p.WEB-DL.DDP5.1.H.264-LATE", title="sable-junction", units=["sable-junction/s01e08"], bytes=1900000000, posted="2026-06-01")
        self.mock("clock", advance="1h")
        self.ready(id, "1x08")
        new = [f for f in self.on_disk(self.tv) if f not in had]
        self.assertEqual([os.path.dirname(f) for f in new], ["Sable Junction (2022) {tvdb-1}/Season 1"], new)

    def test_whatever_its_seasons_are_called(self):
        """A year or a name behind the number, or nothing but a number. What comes goes to its season, and never into another one."""
        self.usenet.set(seconds=1)
        id = self.ask_in_vain("sable-junction")
        folders = {1: "Season 1 (2022)", 2: "2"}
        for s, folder in folders.items():
            for e in range(1, 5):
                self.put(self.tv, "Sable Junction (2022)/{}/Sable Junction - S{:02d}E{:02d}.mkv".format(folder, s, e), 100000 + 10 * s + e)
        self.look_again()
        self.eventually(lambda: self.units(id)["2x04"]["status"] == "here")
        for s in folders:
            self.mock("posts/new", name="Sable.Junction.S0{}E05.1080p.WEB-DL.DDP5.1.H.264-LATE".format(s), title="sable-junction", units=["sable-junction/s0{}e05".format(s)], bytes=1900000000, posted="2026-06-01")
        self.mock("clock", advance="1h")
        for s, folder in folders.items():
            self.ready(id, "{}x05".format(s))
            self.assertEqual([os.path.dirname(f) for f in self.on_disk(self.tv) if "S0{}E05".format(s) in f], ["Sable Junction (2022)/" + folder])

    def test_a_show_moves_to_where_another_program_goes_on_with_it(self):
        """arrtery brought the first one and has a folder for it. The other program does the rest in its own, and what comes after
        that does not go into two."""
        self.usenet.set(seconds=1)
        id = self.ask_for("sable-junction", monitor="none")
        units = self.eventually(lambda: self.units(id) and self.units(id).get("1x01") and self.units(id))
        self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": "unit", "unit": units["1x01"]["id"]})
        self.ready(id, "1x01")
        ours = self.on_disk(self.tv)
        self.assertEqual([f.split("/")[0] for f in ours], ["Sable Junction (2022)"])
        for e in range(2, 5):
            self.put(self.tv, "Sable Junction (2022) {{tvdb-1}}/Season 01/Sable Junction - S01E{:02d} - x WEBDL-1080p.mkv".format(e), 100000 + e)
        self.look_again()
        self.eventually(lambda: self.units(id)["1x04"]["status"] == "here")
        self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": "unit", "unit": units["1x05"]["id"]})
        self.ready(id, "1x05")
        self.assertEqual([f.split("/")[0] for f in self.on_disk(self.tv) if "S01E05" in f], ["Sable Junction (2022) {tvdb-1}"])


if __name__ == "__main__":
    unittest.main()
