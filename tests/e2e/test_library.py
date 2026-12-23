"""The library as the app sees it: looking for what exists, asking for it, lists, posters, and taking things out."""
import json
import os
import unittest
from urllib.parse import quote

import test_connections
from harness import ROOT
from test_recognition import Library


class Asking(Library):
    def find(self, words, kind=""):
        def look():
            f = self.api("GET", "/api/find?words={}&kind={}".format(words, kind))
            return None if f["looking"] else f
        return self.eventually(look, what="somebody to have looked")

    def test_a_film_that_is_found_can_be_asked_for(self):
        f = self.find("moth")
        self.assertIsNone(f["snag"])
        moth = next(x for x in f["found"] if x["title"] == "The Moth Department")
        self.assertEqual((moth["kind"], moth["id"], moth["status"], moth["year"]), ("show", None, None, 2025))
        self.assertTrue(self.eventually(lambda: next(x for x in self.find("moth")["found"] if x["title"] == "The Moth Department")["poster"]).startswith("/api/posters/x"))
        whole = self.api("GET", "/api/find/show/{}%3A{}".format(moth["ids"][0]["key"], moth["ids"][0]["value"]))
        self.assertEqual([(s["number"], s["units"]) for s in whole["seasons"]], [(1, 8), (2, 8)])
        self.api("GET", "/api/find/show/tvmaze%3A1", status=404)
        # Asked for, it has its name at once and its episodes in a moment.
        id = self.api("POST", "/api/titles", {"kind": "show", "ids": moth["ids"], "want": "season", "season": 2, "quality": {"look": "4k", "size": "small"}})["id"]
        t = self.api("GET", "/api/titles/{}".format(id))
        self.assertEqual((t["title"], t["want"], t["quality"]), ("The Moth Department", "some", {"look": "4k", "size": "small", "own": True}))
        t = self.eventually(lambda: self.api("GET", "/api/titles/{}".format(id))["seasons"] and self.api("GET", "/api/titles/{}".format(id)))
        self.assertEqual([(s["number"], {u["status"] for u in s["units"]}) for s in t["seasons"]], [(2, {"wanted"}), (1, {"unwanted"})])
        self.assertEqual(self.eventually(lambda: self.api("GET", "/api/titles/{}".format(id))["poster"]), "/api/posters/{}".format(id))
        again = next(x for x in self.find("moth")["found"] if x["title"] == "The Moth Department")
        self.assertEqual((again["id"], again["status"]), (id, "wanted"))
        self.assertEqual(self.api("POST", "/api/titles", {"kind": "show", "ids": moth["ids"], "want": "all"})["id"], id)
        for want, statuses in (("new", {"unwanted"}), ("none", {"unwanted"}), ("all", {"wanted"})):
            self.api("POST", "/api/titles/{}/want".format(id), {"want": want})
            t = self.api("GET", "/api/titles/{}".format(id))
            self.assertEqual((t["want"], {u["status"] for s in t["seasons"] for u in s["units"]}), (want, statuses))
        self.api("PUT", "/api/titles/{}/quality".format(id), {"own": None})
        self.assertFalse(self.api("GET", "/api/titles/{}".format(id))["quality"]["own"])

    def test_a_number_alone_will_do(self):
        id = self.api("POST", "/api/titles", {"kind": "film", "ids": [{"key": "tmdb", "value": "9000999"}], "want": "all"})["id"]
        self.assertEqual(self.api("GET", "/api/titles/{}".format(id))["title"], "A film (tmdb 9000999)")
        nobody = self.eventually(lambda: [n for n in self.api("GET", "/api/news")["news"] if "Nobody knows" in n["said"]])
        self.assertEqual(nobody[0]["title"], id)
        id = self.api("POST", "/api/titles", {"kind": "film", "ids": [{"key": "tmdb", "value": "9000004"}], "want": "all"})["id"]
        self.assertTrue(self.eventually(lambda: self.api("GET", "/api/titles/{}".format(id))["about"]))

    def test_nonsense_is_a_400(self):
        good = {"kind": "film", "ids": [{"key": "tmdb", "value": "9000004"}], "want": "all"}
        for change in ({"kind": "song"}, {"ids": []}, {"ids": [{"key": "", "value": ""}]}, {"want": "maybe"}, {"want": "season"}, {"quality": {"look": "8k", "size": "small"}}, {"kind": 7}, {"ids": "x"}):
            with self.subTest(change):
                self.assertEqual(self.api.ask("POST", "/api/titles", dict(good, **change)).status, 400)
        for path in ("titles?kind=song", "titles?status=lost", "titles?sort=size", "titles?after=x", "titles?after=1-x", "news?after=x"):
            with self.subTest(path):
                self.assertEqual(self.api.ask("GET", "/api/" + path).status, 400)
        for path in ("titles/99", "titles/0", "titles/x", "titles/99999999999999999999", "posters/99", "posters/arrtery.db", "posters/x", "find/song/tmdb:1", "find/film/tmdb"):
            with self.subTest(path):
                self.assertEqual(self.api.ask("GET", "/api/" + path).status, 404)
        self.assertEqual(self.titles(), [])

    def test_taking_out(self):
        self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder"], kind="film")
        self.put(self.films, "Copperwing (2025)/notes.txt", 5)
        self.put(self.films, "Slow Thunder (2013)/Slow Thunder (2013) 1080p.en.srt", 5)
        self.choose()
        self.settled()
        a, b = self.title("Copperwing"), self.title("Slow Thunder")
        self.api("DELETE", "/api/titles/{}?files=keep".format(a["id"]))
        self.api("DELETE", "/api/titles/{}?files=delete".format(b["id"]))
        self.api("GET", "/api/titles/{}".format(a["id"]), status=404)
        self.assertEqual(self.titles(), [])
        self.assertTrue(os.path.exists(os.path.join(self.films, "Copperwing (2025)", "Copperwing (2025) 1080p.mkv")))
        self.assertFalse(os.path.exists(os.path.join(self.films, "Slow Thunder (2013)")))
        # It does not come back by itself, and does when it is asked for.
        self.world("clock", advance="7h")
        self.never(self.titles, wait=1.5)
        film = next(x for x in self.find("copperwing")["found"] if x["title"] == "Copperwing")
        self.assertIsNone(film["id"])
        self.api("POST", "/api/titles", {"kind": "film", "ids": film["ids"], "want": "all"})
        self.eventually(lambda: self.title("Copperwing")["status"] == "here", what="its file to be found again")

    def test_a_poster_is_sent_once(self):
        self.world("shelve", folder=self.films, titles=["copperwing"], kind="film")
        self.choose()
        self.settled()
        address = self.eventually(lambda: self.title("Copperwing")["poster"])
        a = self.api.ask("GET", address)
        self.assertEqual((a.status, a.headers["Content-Type"], a.body[:2]), (200, "image/jpeg", b"\xff\xd8"))
        b = self.api.ask("GET", address, headers={"If-None-Match": a.headers["ETag"]})
        self.assertEqual((b.status, b.body), (304, b""))
        self.assertEqual(len(self.world.asked(path="/t/p/w500/copperwing")), 1)


class Lists(Library):
    def test_pages_search_and_order(self):
        made = self.world("shelve", folder=self.films, titles="all", kind="film")["made"]
        self.world("shelve", folder=self.tv, titles=["casa-del-reloj"], kind="show")
        self.choose()
        self.settled()
        names = [t["title"] for t in self.titles()]
        self.assertEqual(names[:5], ["1987 Kilometres", "2041: The Long Weekend", "Antarctica, Continued", "The Ballad of Tram 5", "The Cartographer's Apology"])
        # A page has sixty, and the next one goes on behind it.
        first = self.api("GET", "/api/titles")
        rest = self.api("GET", "/api/titles?after=" + quote(first["next"]))
        self.assertEqual((len(first["titles"]), first["total"], rest["next"]), (60, len(made) + 1, None))
        self.assertEqual([t["title"] for t in first["titles"] + rest["titles"]], names)
        self.assertEqual(len(set(names)), len(made))        # two films are called Harbour Nine
        self.assertEqual([t["title"] for t in self.titles("?words=clock%20hou")], ["La Casa del Reloj"])
        self.assertEqual({t["title"] for t in self.titles("?words=THUND")}, {"Slow Thunder", "Slow Thunder 2: Slightly Faster"})
        self.assertEqual([t["title"] for t in self.titles("?words=orch")], ["The Unlikely Orchard"])
        self.assertEqual(self.titles("?sort=year&kind=film")[0]["year"], 2025)
        self.assertEqual(self.titles("?status=wanted"), [])


class Contract(Asking):
    """Every address of the library answers with the names and kinds of its example in contract/."""
    fits = test_connections.Contract.fits
    test_a_film_that_is_found_can_be_asked_for = test_a_number_alone_will_do = test_nonsense_is_a_400 = test_taking_out = test_a_poster_is_sent_once = None

    def test_every_answer_fits_its_example(self):
        self.world("shelve", folder=self.films, titles=["copperwing", "slow-thunder"], kind="film")
        self.world("shelve", folder=self.tv, titles=["kettle-and-co", "tidewater-office"], kind="show")
        self.put(self.films, "Harbour Nine/Harbour Nine.mkv")
        self.put(self.tv, "Kettle & Co. (2009)/what.mkv")
        self.choose()
        self.settled()
        self.find("moth")
        show, film = self.title("Kettle & Co."), self.title("Copperwing")
        real = {"/titles/12": "/titles/{}".format(show["id"]), "/titles/14": "/titles/{}".format(film["id"]), "/recognition/3": "/recognition/{}".format(self.recognition()["unclear"][0]["id"]),
                "900044": "900010", "9000041": "9000013", "9000050": "9000009", "1210": str(show["unsure"][0]["could_be"][0]["unit"]), "1215": str(show["seasons"][0]["units"][0]["id"]), "Lantern.Keepers.Special.1080p.WEB-EXAMPLE": show["unsure"][0]["name"]}
        seen = []
        for row in json.loads((ROOT / "contract" / "index.json").read_text()):
            method, path = row["ask"].split(" ")
            if not path.startswith(("/api/titles", "/api/find", "/api/recognition", "/api/news", "/api/overview")) or path == "/api/titles/31" or method == "DELETE":
                continue
            body = json.dumps(row.get("body"))
            for a, b in real.items():
                path, body = path.replace(a, b), body.replace(a, b)
            with self.subTest(row["ask"], when=row.get("when")):
                a = self.api.ask(method, path, json.loads(body))
                self.assertEqual(a.status, 200, a)
                self.fits(a.json, json.loads((ROOT / "contract" / row["answer"]).read_text()), row["ask"])
                seen.append(path)
        self.assertGreater(len(seen), 18)


if __name__ == "__main__":
    unittest.main()
