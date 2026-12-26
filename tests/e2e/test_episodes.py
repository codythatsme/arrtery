"""Which episode each video of a show is, when whoever named them had another list in front of them. All of a season is looked at
together, and what is left is one question for a season."""
import os
import sqlite3
import unittest

from test_recognition import Library


class Episodes(Library):
    SHOW = "The Tidewater Office"

    def setUp(self):
        super().setUp()
        self.names = {tuple(int(n) for n in u["key"].rsplit("/s", 1)[1].split("e")): u["name"] for u in self.world("titles/tidewater-office")["units"]}

    def video(self, season, episode, name="", show=None):
        """One named as the well-known tools do it. "S02E04-E05" when it holds two."""
        show = show or self.SHOW
        at = "S{:02d}".format(season) + "-".join("E{:02d}".format(e) for e in (episode if isinstance(episode, tuple) else (episode,)))
        return self.put(self.tv, "{0}/Season {1:02d}/{0} - {2}{3} WEBDL-1080p.mkv".format(show, season, at, " - " + name if name else ""))

    def taken(self):
        """{"S02E04": ["2x03"]} for each video that is taken for something."""
        out = {}
        for s in self.title(self.SHOW)["seasons"]:
            for u in s["units"]:
                if u["file"]:
                    name = os.path.basename(u["file"]["path"]).split(" - ")[1].split(" ")[0]
                    out.setdefault(name, []).append("{}x{:02d}".format(s["number"], u["episode"]))
        return out

    def look(self):
        self.api("POST", "/api/recognition", {"do": "go"})
        return self.settled()

    def test_a_season_that_is_counted_otherwise_goes_by_its_names(self):
        n = self.names
        # They had a special as the third, so everything behind it is one later. The seventh is called something else there.
        for at, name in [(1, n[1, 1]), (2, n[1, 2]), (3, "The Long Night Shift"), (4, n[1, 3]), (5, n[1, 4]), (6, n[1, 5]), (7, "Ebb and Flow"), (8, n[1, 7]), (9, n[1, 8])]:
            self.video(1, at, name)
        # And another season goes by its numbers, whatever some of them are called.
        for e in range(1, 7):
            self.video(2, e, "Das andere Ufer" if e == 3 else n[2, e])
        self.choose()
        r = self.settled()
        want = {"S01E01": ["1x01"], "S01E02": ["1x02"], "S01E04": ["1x03"], "S01E05": ["1x04"], "S01E06": ["1x05"], "S01E07": ["1x06"], "S01E08": ["1x07"], "S01E09": ["1x08"]}
        want.update({"S02E{:02d}".format(e): ["2x{:02d}".format(e)] for e in range(1, 7)})
        # What the list does not have at all is kept under the number it has, and nobody is asked about it.
        want["S01E03"] = ["1x03"]
        self.assertEqual(self.taken(), want)
        self.assertEqual((r["episodes"], r["titles"], r["known"]), ([], 0, 15))
        odd = [u for s in self.title(self.SHOW)["seasons"] for u in s["units"] if not u["listed"]]
        self.assertEqual([(u["title"], u["status"]) for u in odd], [("The Long Night Shift", "here")])

    def test_what_no_list_has_is_kept_and_never_fetched(self):
        for e in range(1, 9):
            self.video(1, e, self.names[1, e])
        top = max(e for s, e in self.names if s == 1)
        reunion = self.video(1, top + 1, "The Reunion")
        self.choose()
        r = self.settled()
        self.assertEqual((r["episodes"], r["titles"]), ([], 0))
        t = self.title(self.SHOW)
        season = next(s for s in t["seasons"] if s["number"] == 1)
        odd = next(u for u in season["units"] if not u["listed"])
        self.assertEqual((odd["title"], odd["episode"], odd["status"], odd["file"]["lacks"]), ("The Reunion", top + 1, "here", []))
        said = [n["said"] for n in self.api("GET", "/api/news")["news"] if "The Reunion" in n["said"]]
        self.assertEqual(len(said), 1, said)
        self.assertIn("No list of the episodes of The Tidewater Office has", said[0])
        # Said once, whatever is looked at again.
        self.server.restart(gently=True)
        self.look()
        self.world("clock", advance="7h")
        self.settled()
        self.assertEqual(len([n for n in self.api("GET", "/api/news")["news"] if "The Reunion" in n["said"]]), 1)
        # All of the show is asked for, and the video goes. Then it is gone, and nobody looks for it.
        self.api("POST", "/api/titles/{}/want".format(t["id"]), {"want": "all"})
        os.remove(reunion)
        for _ in range(4):
            self.world("clock", advance="1d")
            self.look()
        self.eventually(lambda: all(u["listed"] for s in self.title(self.SHOW)["seasons"] for u in s["units"]), wait=60, what="the reunion to be forgotten")

    def test_a_season_that_nobody_can_place_is_one_question(self):
        for e in range(1, 7):
            self.video(1, e, self.names[1, e])
        # Two seasons in which some say nothing at all.
        for name in ("office party", "cut 7 final"):
            self.put(self.tv, "{}/Season 02/{}.mkv".format(self.SHOW, name))
        self.put(self.tv, "{}/Season 03/what is this.mkv".format(self.SHOW))
        self.choose()
        r = self.settled()
        self.assertEqual([(e["title"]["title"], e["season"], e["videos"]) for e in r["episodes"]], [(self.SHOW, 2, 2), (self.SHOW, 3, 1)])
        self.assertEqual(r["titles"], 1, "one title, however many videos")
        self.eventually(lambda: any("One title needs a word from you." in x["said"] for x in self.api("GET", "/api/news")["news"]), what="the news of the first day")
        t = self.title(self.SHOW)
        self.assertEqual([(d["season"], len(d["videos"]), d["alike"]) for d in t["unsure"]], [(2, 2, False), (3, 1, False)])
        units = {(s["number"], u["episode"]): u["id"] for s in t["seasons"] for u in s["units"]}
        match = "/api/titles/{}/match".format(t["id"])
        two = [v["name"] for v in t["unsure"][0]["videos"]]
        # All or nothing.
        self.api("POST", match, {"all": [{"name": two[0], "units": [units[2, 4]]}, {"name": two[1], "units": [987654]}]}, status=400)
        self.api("POST", match, {"all": []}, status=400)
        self.assertEqual(len(self.title(self.SHOW)["unsure"]), 2)
        # They stop in the middle and come back, and what was said is kept.
        self.api("POST", match, {"all": [{"name": two[0], "units": [units[2, 4]]}, {"name": two[1], "never": True}]})
        self.server.restart(gently=True)
        self.look()
        t = self.title(self.SHOW)
        self.assertEqual([d["season"] for d in t["unsure"]], [3])
        self.assertIn("2x04", self.here(self.SHOW))
        self.assertEqual([(e["season"], e["videos"]) for e in self.recognition()["episodes"]], [(3, 1)])

    def test_whoever_knows_better_can_say_so_of_any_video(self):
        for e in range(1, 5):
            self.video(1, e, self.names[1, e])
        self.choose()
        self.settled()
        t = self.title(self.SHOW)
        units = {(s["number"], u["episode"]): u for s in t["seasons"] for u in s["units"]}
        # As the page has it, with the whole path.
        self.api("POST", "/api/titles/{}/match".format(t["id"]), {"name": units[1, 4]["file"]["path"], "units": [units[1, 7]["id"]]})
        self.assertEqual(self.here(self.SHOW), ["1x01", "1x02", "1x03", "1x07"])
        # The names say otherwise, and what the owner says counts for more, whatever is looked at again.
        self.look()
        self.server.restart(gently=True)
        self.look()
        self.assertEqual(self.here(self.SHOW), ["1x01", "1x02", "1x03", "1x07"])

    def test_after_an_update_all_of_it_is_looked_at_again_but_for_what_the_owner_said(self):
        n = self.names
        for at, name in [(1, n[1, 1]), (2, n[1, 2]), (4, n[1, 3]), (5, n[1, 4]), (6, n[1, 5])]:
            self.video(1, at, name)
        self.choose()
        self.settled()
        t = self.title(self.SHOW)
        units = {"{}x{:02d}".format(s["number"], u["episode"]): u["id"] for s in t["seasons"] for u in s["units"]}
        files = {u["file"]["path"]: u["id"] for s in t["seasons"] for u in s["units"] if u["file"]}
        said = next(p for p in files if "S01E01" in p)
        self.api("POST", "/api/titles/{}/match".format(t["id"]), {"name": said, "units": [units["1x08"]]})
        self.settled()
        self.server.stop()
        # As an older arrtery would have left it: one video in the place of another, and one in question.
        with sqlite3.connect(os.path.join(self.server.home, "arrtery.db")) as db:
            def path(p):
                return os.path.relpath(p, self.tv)
            wrong, asked = (next(path(p) for p in files if "S01E0{}".format(e) in p) for e in (4, 5))
            db.execute("UPDATE file_unit SET unit = ? WHERE file = (SELECT id FROM file WHERE path = ?)", (units["1x04"], wrong))
            root, size, title = db.execute("SELECT root, bytes, title FROM file WHERE path = ?", (asked,)).fetchone()
            db.execute("DELETE FROM file WHERE path = ?", (asked,))
            db.execute("DELETE FROM newcomer")
            db.execute("INSERT INTO newcomer(id, root, folder, name, found, title, asked, said) VALUES (900, ?, ?, '', 1, ?, 1, 'One video does not say which episode it is.')", (root, self.SHOW, title))
            db.execute("INSERT INTO newcomer_file(root, path, bytes, newcomer) VALUES (?, ?, ?, 900)", (root, asked, size))
            db.execute("INSERT INTO unsure(title, name, said, units, at) VALUES (?, ?, 'Number and episode name do not belong together.', ?, 1)", (title, asked, "[{}]".format(units["1x05"])))
            db.execute("UPDATE title SET laid = 0")
        self.server.start()
        self.eventually(lambda: self.taken() == {"S01E01": ["1x08"], "S01E02": ["1x02"], "S01E04": ["1x03"], "S01E05": ["1x04"], "S01E06": ["1x05"]}, wait=30, what="every video to be where it belongs")
        r = self.recognition()
        self.assertEqual((r["episodes"], r["titles"]), ([], 0))
        self.assertEqual(len([x for x in self.api("GET", "/api/news")["news"] if "has put that right" in x["said"]]), 1)


if __name__ == "__main__":
    unittest.main()
