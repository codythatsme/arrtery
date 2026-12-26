"""The library as the app sees it: looking for what exists, asking for it, lists, posters, and taking things out."""
import json
import os
import unittest
from urllib.parse import quote

import test_connections
from harness import ROOT, with_real
from test_recognition import Library


class Asking(Library):
    def find(self, words, kind=""):
        def look():
            f = self.api("GET", "/api/find?words={}&kind={}".format(words, kind))
            return None if f["looking"] else f
        return self.eventually(look, what="somebody to have looked")

    def test_a_film_that_is_found_can_be_asked_for(self):
        f = self.find("moth")
        self.assertIsNone(f["problem"])
        moth = next(x for x in f["found"] if x["title"] == "The Moth Department")
        self.assertEqual((moth["kind"], moth["id"], moth["status"], moth["year"]), ("show", None, None, 2025))
        self.assertTrue(self.eventually(lambda: next(x for x in self.find("moth")["found"] if x["title"] == "The Moth Department")["poster"]).startswith("/api/posters/x"))
        whole = self.api("GET", "/api/find/show/{}%3A{}".format(moth["ids"][0]["key"], moth["ids"][0]["value"]))
        self.assertEqual([(s["number"], s["units"]) for s in whole["seasons"]], [(1, 8), (2, 8)])
        self.api("GET", "/api/find/show/tvmaze%3A1", status=404)
        # Asked for, it has its name at once and its episodes in a moment.
        id = self.api("POST", "/api/titles", {"kind": "show", "ids": moth["ids"], "monitor": "season", "season": 2, "quality": {"resolution": "4k", "size": "small"}})["id"]
        t = self.api("GET", "/api/titles/{}".format(id))
        self.assertEqual((t["title"], t["monitor"], t["quality"]), ("The Moth Department", "some", {"resolution": "4k", "size": "small", "own": True}))
        t = self.eventually(lambda: self.api("GET", "/api/titles/{}".format(id))["seasons"] and self.api("GET", "/api/titles/{}".format(id)))
        self.assertEqual([(s["number"], {u["status"] for u in s["units"]}) for s in t["seasons"]], [(2, {"wanted"}), (1, {"unwanted"})])
        self.assertEqual(self.eventually(lambda: self.api("GET", "/api/titles/{}".format(id))["poster"]), "/api/posters/{}".format(id))
        again = next(x for x in self.find("moth")["found"] if x["title"] == "The Moth Department")
        self.assertEqual((again["id"], again["status"]), (id, "wanted"))
        self.assertEqual(self.api("POST", "/api/titles", {"kind": "show", "ids": moth["ids"], "monitor": "all"})["id"], id)
        for monitor, statuses in (("new", {"unwanted"}), ("none", {"unwanted"}), ("all", {"wanted"})):
            self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": monitor})
            t = self.api("GET", "/api/titles/{}".format(id))
            self.assertEqual((t["monitor"], {u["status"] for s in t["seasons"] for u in s["units"]}), (monitor, statuses))
        self.api("PUT", "/api/titles/{}/quality".format(id), {"own": None})
        self.assertFalse(self.api("GET", "/api/titles/{}".format(id))["quality"]["own"])

    def test_a_number_alone_will_do(self):
        id = self.api("POST", "/api/titles", {"kind": "film", "ids": [{"key": "tmdb", "value": "9000999"}], "monitor": "all"})["id"]
        self.assertEqual(self.api("GET", "/api/titles/{}".format(id))["title"], "A film (tmdb 9000999)")
        nobody = self.eventually(lambda: [n for n in self.api("GET", "/api/news")["news"] if "not found. Search for it again." in n["said"]])
        self.assertEqual(nobody[0]["title"], id)
        id = self.api("POST", "/api/titles", {"kind": "film", "ids": [{"key": "tmdb", "value": "9000004"}], "monitor": "all"})["id"]
        self.assertTrue(self.eventually(lambda: self.api("GET", "/api/titles/{}".format(id))["about"]))

    def test_nonsense_is_a_400(self):
        good = {"kind": "film", "ids": [{"key": "tmdb", "value": "9000004"}], "monitor": "all"}
        for change in ({"kind": "song"}, {"ids": []}, {"ids": [{"key": "", "value": ""}]}, {"monitor": "maybe"}, {"monitor": "season"}, {"quality": {"resolution": "8k", "size": "small"}}, {"kind": 7}, {"ids": "x"}):
            with self.subTest(change):
                self.assertEqual(self.api.ask("POST", "/api/titles", dict(good, **change)).status, 400)
        for path in ("titles?kind=song", "titles?status=lost", "titles?sort=size", "titles?after=x", "titles?after=1-x", "news?after=x"):
            with self.subTest(path):
                self.assertEqual(self.api.ask("GET", "/api/" + path).status, 400)
        for path in ("titles/99", "titles/0", "titles/x", "titles/99999999999999999999", "posters/99", "posters/arrtery.db", "posters/x", "find/song/tmdb:1", "find/film/tmdb"):
            with self.subTest(path):
                self.assertEqual(self.api.ask("GET", "/api/" + path).status, 404)
        self.assertEqual(self.titles(), [])

    def test_a_number_too_large_is_nonsense_everywhere(self):
        """The largest there are, one above what the database holds, and one that no longer is a number to anybody."""
        self.mock("shelve", folder=self.films, titles=["copperwing"], kind="film")
        self.choose()
        self.settled()
        id, site = self.title("Copperwing")["id"], self.mock.key("newznab")
        for n in (18446744073709551615, 9223372036854775808, 9000000000000001, 10 ** 30):
            for method, path, body, fine in (
                ("GET", "news?after={}", None, {400}), ("GET", "titles?after={}-60", None, {400}), ("GET", "titles?after=1-{}", None, {400}), ("GET", "titles/{}", None, {404}), ("DELETE", "titles/{}", None, {404}),
                ("GET", "posters/{}", None, {404}), ("POST", "titles/{}/monitor", {"monitor": "all"}, {404}), ("PUT", "titles/{}/quality", {"own": None}, {404}), ("POST", "titles/{}/match", {"name": "x", "never": True}, {404}),
                ("POST", "recognition/{}", {"never": True}, {404}), ("PUT", "connections/{}", {"part": "newznab", "settings": {"address": site["address"], "key": "k"}}, {404}), ("DELETE", "connections/{}", None, {404}),
                ("DELETE", "keys/{}", None, {404}), ("GET", "find/film/tmdb:{}", None, {404, 503}),
                ("POST", "titles/" + str(id) + "/monitor", {"monitor": "unit", "unit": n}, {400, 404}), ("POST", "titles/" + str(id) + "/monitor", {"monitor": "season", "season": n}, {400, 404}), ("POST", "titles/" + str(id) + "/match", {"name": "x", "units": [n]}, {400}),
                ("POST", "connections/try", {"part": "newznab", "id": n, "settings": {"address": site["address"]}}, {400, 404}), ("POST", "connections/order", {"ids": [n]}, {400}),
                ("PUT", "advanced", {"avoid": [], "prefer": [], "most_gb_per_hour": n, "replace_by_itself": False}, {400}),
            ):
                with self.subTest(method + " " + path, n=n):
                    a = self.api.ask(method, "/api/" + path.format(n), body)
                    self.assertIn(a.status, fine, a)
        self.assertTrue(self.server.alive())

    def test_a_page_of_somebody_else_cannot_even_ask(self):
        """Another program on the same machine is the same site to a cookie."""
        for site in ("same-site", "cross-site"):
            self.assertEqual(self.api.ask("GET", "/api/news", headers={"Sec-Fetch-Site": site}).status, 403)
        for site in ("same-origin", "none"):
            self.assertEqual(self.api.ask("GET", "/api/news", headers={"Sec-Fetch-Site": site}).status, 200)
        # A link to arrtery from elsewhere opens it, and a script with a key asks as it likes.
        self.assertEqual(self.api.ask("GET", "/", headers={"Sec-Fetch-Site": "cross-site"}).status, 200)
        key = self.api("POST", "/api/keys", {"name": "x"})["key"]
        self.assertEqual(self.api.ask("GET", "/api/news", headers={"Sec-Fetch-Site": "cross-site", "Cookie": None, "Authorization": "Bearer " + key}).status, 200)

    def on_disk(self, folder):
        return sorted(os.path.relpath(os.path.join(d, f), folder) for d, _, files in os.walk(folder) for f in files if not f.startswith("."))

    def test_what_is_not_the_titles_stays_when_it_is_deleted(self):
        self.mock("shelve", folder=self.films, titles=["copperwing", "slow-thunder"], kind="film")
        self.put(self.films, "Copperwing (2025)/family letters.txt", 5)
        self.put(self.films, "Copperwing (2025)/Copperwing (2025) 1080p.nl.srt", 5)
        for f in ("Two Moons over Kessel (2022).mkv", "Two Moons over Kessel (2022).en.srt", "Two Moons over Kessel (2022) and other stories.en.srt", "Two Moonshots.en.srt", "loose.txt"):
            self.put(self.films, f, 50000 + len(f))
        self.choose()
        self.settled()
        before = self.on_disk(self.films)
        self.api("DELETE", "/api/titles/{}?files=delete".format(self.title("Copperwing")["id"]))
        self.api("DELETE", "/api/titles/{}?files=delete".format(self.title("Two Moons over Kessel")["id"]))
        gone = {"Copperwing (2025)/Copperwing (2025) 1080p.mkv", "Copperwing (2025)/Copperwing (2025) 1080p.nl.srt", "Two Moons over Kessel (2022).mkv", "Two Moons over Kessel (2022).en.srt"}
        self.assertEqual(self.on_disk(self.films), [f for f in before if f not in gone])
        self.assertTrue(os.path.isdir(self.films))

    def test_a_video_that_somebody_replaced_is_not_deleted(self):
        self.mock("shelve", folder=self.films, titles=["copperwing"], kind="film")
        self.choose()
        self.settled()
        self.put(self.films, "Copperwing (2025)/Copperwing (2025) 1080p.mkv", 777)
        before = self.on_disk(self.films)
        a = self.api("DELETE", "/api/titles/{}?files=delete".format(self.title("Copperwing")["id"]), status=409)
        self.assertEqual(a["error"]["code"], "changed")
        self.assertEqual(self.on_disk(self.films), before)
        self.assertTrue(self.title("Copperwing"), "it is still there, and can be taken out again")

    def test_nothing_is_deleted_while_the_disk_is_away(self):
        self.mock("shelve", folder=self.films, titles=["copperwing", "slow-thunder", "marrow-and-tin"], kind="film")
        self.choose()
        self.settled()
        id = self.title("Copperwing")["id"]
        away = self.films + ".away"
        os.rename(self.films, away)
        os.makedirs(self.films)
        # Something of the same name where the disk was, which nobody has looked at.
        self.put(self.films, "Copperwing (2025)/Copperwing (2025) 1080p.mkv", os.path.getsize(os.path.join(away, "Copperwing (2025)", "Copperwing (2025) 1080p.mkv")))
        self.mock("clock", advance="2m")
        self.eventually(lambda: self.api("GET", "/api/folders")["films"]["there"] is False)
        before = self.on_disk(self.films) + self.on_disk(away)
        self.assertEqual(self.api("DELETE", "/api/titles/{}?files=delete".format(id), status=409)["error"]["code"], "away")
        self.assertEqual(self.on_disk(self.films) + self.on_disk(away), before)
        self.assertTrue(self.title("Copperwing"))

    def test_taking_out(self):
        self.mock("shelve", folder=self.films, titles=["copperwing", "slow-thunder"], kind="film")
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
        self.mock("clock", advance="7h")
        self.never(self.titles, wait=1.5)
        film = next(x for x in self.find("copperwing")["found"] if x["title"] == "Copperwing")
        self.assertIsNone(film["id"])
        self.api("POST", "/api/titles", {"kind": "film", "ids": film["ids"], "monitor": "all"})
        self.eventually(lambda: self.title("Copperwing")["status"] == "here", what="its file to be found again")

    def test_a_poster_is_sent_once(self):
        self.mock("shelve", folder=self.films, titles=["copperwing"], kind="film")
        self.choose()
        self.settled()
        address = self.eventually(lambda: self.title("Copperwing")["poster"])
        a = self.api.ask("GET", address)
        self.assertEqual((a.status, a.headers["Content-Type"], a.body[:2]), (200, "image/jpeg", b"\xff\xd8"))
        b = self.api.ask("GET", address, headers={"If-None-Match": a.headers["ETag"]})
        self.assertEqual((b.status, b.body), (304, b""))
        self.assertEqual(len(self.mock.asked(path="/t/p/w500/copperwing")), 1)


class Lists(Library):
    def test_pages_search_and_download(self):
        made = self.mock("shelve", folder=self.films, titles="all", kind="film")["made"]
        self.mock("shelve", folder=self.tv, titles=["casa-del-reloj"], kind="show")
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
    test_a_number_too_large_is_nonsense_everywhere = test_a_page_of_somebody_else_cannot_even_ask = test_what_is_not_the_titles_stays_when_it_is_deleted = None
    test_a_video_that_somebody_replaced_is_not_deleted = test_nothing_is_deleted_while_the_disk_is_away = None

    def test_every_answer_fits_its_example(self):
        self.mock("shelve", folder=self.films, titles=["copperwing", "slow-thunder"], kind="film")
        self.mock("shelve", folder=self.tv, titles=["kettle-and-co", "tidewater-office"], kind="show")
        self.put(self.films, "Harbour Nine/Harbour Nine.mkv")
        self.put(self.films, "Home videos/the boat.mp4", 70000)
        self.put(self.films, "Home videos/uncle falls in.mp4", 80000)
        for i, name in enumerate(("what", "that", "which")):
            self.put(self.tv, "Kettle & Co. (2009)/{}.mkv".format(name), 90000 + i)
        self.choose()
        self.settled()
        self.find("moth")
        show, film = self.title("Kettle & Co."), self.title("Copperwing")
        unclear = {u["name"]: u["id"] for u in self.recognition()["unclear"]}
        real = {"/titles/12": "/titles/{}".format(show["id"]), "/titles/14": "/titles/{}".format(film["id"]), "/recognition/3": "/recognition/{}".format(unclear["Harbour Nine"]), "/recognition/12": "/recognition/{}".format(unclear["the boat.mp4"]),
                "900044": "900010", "9000041": "9000013", "9000050": "9000009", "1210": str(show["unsure"][0]["videos"][0]["could_be"][0]["unit"]), "1215": str(show["seasons"][0]["units"][0]["id"]), "Lantern.Keepers.Special.1080p.WEB-EXAMPLE": show["unsure"][0]["videos"][0]["name"],
                "/titles/24": "/titles/{}".format(show["id"]), "2420": str(show["seasons"][0]["units"][1]["id"]), "Kitchen for Strangers/Season 02/Kitchen for Strangers - S02E02 - Salt & Smoke.mkv": show["unsure"][0]["videos"][1]["name"],
                "Kitchen for Strangers/Season 02/Kitchen for Strangers - S02E01 - A Word Before Dinner.mkv": show["unsure"][0]["videos"][2]["name"],
                "/media/films/Salt and Satellites (2025)": film["folders"][0]["path"]}
        seen = []
        for row in json.loads((ROOT / "contract" / "index.json").read_text()):
            method, path = row["ask"].split(" ")
            if not path.startswith(("/api/titles", "/api/find", "/api/recognition", "/api/news", "/api/overview")) or path.startswith("/api/titles/31") or method == "DELETE":
                continue
            body = json.dumps(row.get("body"))
            path, body = with_real(path, real), with_real(body, real)
            with self.subTest(row["ask"], when=row.get("when")):
                a = self.api.ask(method, path, json.loads(body))
                self.assertEqual(a.status, 200, a)
                self.fits(a.json, json.loads((ROOT / "contract" / row["answer"]).read_text()), row["ask"])
                seen.append(path)
        self.assertGreater(len(seen), 18)


if __name__ == "__main__":
    unittest.main()
