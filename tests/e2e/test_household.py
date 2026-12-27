"""A library as people really have one: sixty films and twelve shows, named in every way there is. What arrtery takes
each video for is compared with what it is."""
import os
import sqlite3
import unittest

from harness import E2E


class Household(E2E):
    def taken_for(self):
        """{path: "copperwing" or "sable-junction/s01e02"} of every video that arrtery knows, in the mock server's words."""
        name, units = {}, {}
        for t in self.mock("titles"):
            by = "tmdb" if t["kind"] == "film" else "tvmaze"
            name[by, str(t[by])] = t["key"]
        with sqlite3.connect("file:{}?mode=ro".format(os.path.join(self.server.home, "arrtery.db")), uri=True, timeout=5) as db:
            for root, path, kind, title, unit in db.execute("SELECT f.root, f.path, t.kind, f.title, u.unit FROM file f JOIN title t ON t.id = f.title JOIN file_unit u ON u.file = f.id"):
                key = next(name[k, v] for k, v in db.execute("SELECT key, value FROM ident WHERE title = ?", (title,)) if (k, v) in name)
                if kind == "show":
                    key += "/s{:02d}e{:02d}".format(*db.execute("SELECT season, episode FROM number WHERE unit = ? AND by = 'aired'", (unit,)).fetchone())
                units[os.path.join(self.tv if root == "tv" else self.films, path)] = key
        return units

    def test_everything_is_what_it_is_or_is_asked_about(self):
        made = self.mock("mess", films=self.films, tv=self.tv)["made"]
        self.owner()
        self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})
        def settled():
            r = self.api("GET", "/api/recognition")
            return r if not r["first"] and not r["busy"] else None
        r = self.eventually(settled, wait=120, every=0.3, what="everything to be looked at")
        known = self.taken_for()
        wrong = {p[len(self.mock.home):]: (k, made.get(p)) for p, k in known.items() if made.get(p) != k}
        self.assertEqual(wrong, {})
        # What it does not know, nobody could: two films have that name, and the rest are somebody's own.
        self.assertEqual({p[len(self.films) + 1:] if p.startswith(self.films) else p[len(self.tv) + 1:] for p in set(made) - set(known)},
                         {"Harbour Nine/Harbour Nine.mkv", "Holiday 2019/beach day.mp4", "Holiday 2019/the boat.mp4", "Holiday 2019/uncle falls in.mp4", "untitled folder/final_v3_really.mp4",
                          "Kettle & Co. (2009)/Season 02/the one with the tea cosy.mkv"})
        self.assertEqual({u["name"]: u["videos"] for u in r["unclear"]}, {"Harbour Nine": 1, "Holiday 2019": 3, "untitled folder": 1})
        self.assertEqual((r["known"], r["of"]), (len(known), len(made)))
        kettle = next(t for t in self.api("GET", "/api/titles?kind=show")["titles"] if t["title"] == "Kettle & Co.")
        self.assertEqual([v["name"] for u in self.api("GET", "/api/titles/{}".format(kettle["id"]))["unsure"] for v in u["videos"]], ["Kettle & Co. (2009)/Season 02/the one with the tea cosy.mkv"])
        self.assertEqual([(e["title"]["title"], e["videos"]) for e in r["episodes"]], [("Kettle & Co.", 1)])
        # All of that was there already. What comes from now on is new.
        fresh = self.api("GET", "/api/overview")["fresh"]
        self.assertTrue(fresh and all(f["found"] for f in fresh), fresh)
        self.mock("shelve", folder=self.films, titles=["marrow-and-tin"])
        self.mock("clock", advance="1m")
        self.api("POST", "/api/recognition", {"do": "go"})
        new = self.eventually(lambda: next((f for f in self.api("GET", "/api/overview")["fresh"] if not f["found"]), None), what="the new film")
        self.assertEqual(new["title"]["title"], "Marrow & Tin")
        self.no_strangers()


if __name__ == "__main__":
    unittest.main()
