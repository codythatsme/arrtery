"""Videos that were there before arrtery are opened one after the other: how long they run, how sharp they really are and
what can be heard and read in them."""
import os
import sqlite3
import sys
import unittest

from harness import E2E, ROOT

sys.path.insert(0, str(ROOT / "tools" / "mock"))
import video  # noqa: E402  the mock server's own way of making one


class Looking(E2E):
    def rows(self, sql, *values):
        with sqlite3.connect("file:{}?mode=ro".format(os.path.join(self.server.home, "arrtery.db")), uri=True, timeout=5) as db:
            return db.execute(sql, values).fetchall()

    def move_in(self):
        self.mock("shelve", folder=self.films, titles=["slow-thunder", "copperwing", "two-moons", "harbour-nine-2025"])
        self.mock("shelve", folder=self.tv, titles=["kettle-and-co"])
        # Its name says 1080p, as whoever made it hoped. It is 720p inside, with subtitles in two languages.
        folder = os.path.join(self.films, "Marrow & Tin (2023)")
        os.makedirs(folder)
        self.liar = os.path.join(folder, "Marrow & Tin (2023) 1080p.mkv")
        with open(self.liar, "wb") as f:
            f.write(video.matroska("liar", 97, 720, ["en", "ja"], ["nl", "de"], "Somebody's title"))
        self.owner()
        self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})

    def everything_is_open(self):
        files, tried, done = self.rows("SELECT (SELECT count(*) FROM file), (SELECT count(*) FROM inside), (SELECT count(*) FROM inside WHERE at > 0)")[0]
        return (files, tried) if files > 5 and files == tried == done else None

    def settled(self):
        r = self.api("GET", "/api/recognition")
        return not r["first"] and not r["busy"]

    def test_the_library_is_looked_into_once_and_the_picture_outweighs_the_name(self):
        self.move_in()
        self.eventually(self.settled, wait=60, what="everything to be recognised")
        self.eventually(self.everything_is_open, wait=60, what="every video to be opened")
        titles = {t["title"]: t["id"] for t in self.api("GET", "/api/titles?kind=film")["titles"]}
        liar = self.api("GET", "/api/titles/{}".format(titles["Marrow & Tin"]))["unit"]["file"]
        self.assertEqual(liar["look"], "720p")
        self.assertEqual([(t["kind"], t["language"], t["inside"]) for t in liar["tracks"]], [("sound", "en", True), ("sound", "ja", True), ("subtitles", "nl", True), ("subtitles", "de", True)])
        self.assertEqual(self.rows("SELECT length_ms FROM file WHERE path LIKE '%Marrow%'"), [(97 * 60_000,)])
        # A restart does not begin again.
        self.server.restart()
        self.api("POST", "/api/recognition", {"do": "go"})
        self.never(lambda: self.rows("SELECT file FROM inside WHERE tries > 1"), wait=2)
        # Another copy in its place is another file.
        with open(self.liar, "wb") as f:
            f.write(video.matroska("honest", 98, 1080, ["en"], [], "", size=210_000))
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: self.rows("SELECT length_ms, look FROM file WHERE path LIKE '%Marrow%'") == [(98 * 60_000, "1080p")], what="the new copy to be looked into")
        # Nothing was changed on the disk for it.
        self.assertEqual([f for d in (self.films, self.tv) for _, _, names in os.walk(d) for f in names if f.startswith(".arrtery-") and f != ".arrtery-folder"], [])
        self.no_strangers()

    def test_nothing_is_opened_while_somebody_watches(self):
        self.server.stop()
        with sqlite3.connect(os.path.join(self.server.home, "arrtery.db"), timeout=5) as db:
            db.execute("INSERT INTO play(server, stream, person, person_name, showing, began, seen, is_on, watched_ms, at_ms, reached_ms, length_ms, credits_ms, paused, video, sound, why, most_kbps, player, address, away, captions)"
                       " VALUES (1, 's', 'p', 'Imke', '{}', 1, 9999999999, 1, 0, 0, 0, 0, 0, 0, 'direct', 'direct', '', 0, '', '', 0, '')")
        db.close()
        self.server.start()
        self.move_in()
        self.eventually(self.settled, wait=60, what="everything to be recognised")
        self.never(lambda: self.rows("SELECT * FROM inside"), wait=2, what="somebody is watching")
        with sqlite3.connect(os.path.join(self.server.home, "arrtery.db"), timeout=5) as db:
            db.execute("UPDATE play SET is_on = 0")
        db.close()
        self.eventually(self.everything_is_open, wait=60, what="every video to be opened")

    def test_a_disk_that_is_nearly_full_is_said_to_be(self):
        self.server.env["ARRTERY_ROOM"] = "42"
        self.server.restart()
        self.move_in()
        films = self.eventually(lambda: next(r for r in self.api("GET", "/api/health")["roots"] if r["id"] == "films" and r["snag"]), what="the notice")
        self.assertEqual((films["there"], films["free_bytes"], films["snag"]["cause"]), (True, 42_000_000_000, "storage"))
        self.assertEqual(films["snag"]["said"], "The disk with your films has 42 GB free. arrtery leaves 50 GB of it alone. Make some room, and it goes on by itself.")
        self.assertEqual(self.api("GET", "/api/folders")["films"]["said"], films["snag"]["said"])
        # Somebody makes room.
        self.server.env["ARRTERY_ROOM"] = "300"
        self.server.restart()
        self.eventually(lambda: all(r["there"] and not r["snag"] for r in self.api("GET", "/api/health")["roots"]), what="no notice")


if __name__ == "__main__":
    unittest.main()
