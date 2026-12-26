"""TMDB, TVmaze and OpenSubtitles."""
import struct
import threading
import time
import unicodedata
import unittest
import urllib.parse

from case import WorldCase

TMDB = "/at/api.themoviedb.org/3"


class Tmdb(WorldCase):
    def tmdb(self, path, status=200, **q):
        a = self.ask(self.query(TMDB + path, api_key="pretend-tmdb-key", **q))
        self.assertEqual(a.status, status, a.text)
        return a.json

    def test_both_ways_to_give_the_key(self):
        self.assertEqual(self.ask(TMDB + "/configuration").json["status_code"], 7)
        self.assertEqual(self.ask(TMDB + "/configuration").status, 401)
        self.assertEqual(self.ask(TMDB + "/authentication", Authorization="Bearer pretend-tmdb-key").status, 200)

    def test_films_have_titles_and_shows_have_names(self):
        f = self.tmdb("/search/movie", query="harbour nine")
        self.assertEqual((f["total_results"], {x["release_date"][:4] for x in f["results"]}), (2, {"2017", "2025"}))
        self.assertEqual(self.tmdb("/search/movie", query="harbour nine", year=2025)["total_results"], 1)
        s = self.tmdb("/search/tv", query="glass parish")
        self.assertEqual({(x["name"], x["origin_country"][0], x["first_air_date"][:4]) for x in s["results"]}, {("The Glass Parish", "GB", "2008"), ("The Glass Parish", "US", "2021")})
        self.assertEqual({x["media_type"] for x in self.tmdb("/search/multi", query="slow thunder")["results"]}, {"movie"})
        self.assertEqual(self.tmdb("/search/movie", query="no such thing at all"), {"page": 1, "results": [], "total_pages": 1, "total_results": 0})

    def test_two_films_of_one_name_and_one_year(self):
        both = self.tmdb("/search/movie", query="The Glass Orchard", year=2016)["results"]
        self.assertEqual([(f["title"], f["release_date"][:4], f["vote_count"]) for f in both], [("The Glass Orchard", "2016", 21000), ("The Glass Orchard", "2016", 3)])
        self.assertEqual([self.tmdb("/movie/{}".format(f["id"]))["runtime"] for f in both], [116, 9])
        # Of a name that many have only a page comes, and the year finds the rest.
        moss = self.tmdb("/search/movie", query="Moss")
        self.assertEqual((moss["total_pages"], len(moss["results"]), "1977" in {f["release_date"][:4] for f in moss["results"]}), (2, 20, False))
        self.assertEqual(self.tmdb("/search/movie", query="Moss", year=1977)["total_results"], 1)

    def test_a_name_with_its_accents_apart_is_not_found(self):
        self.assertEqual([self.tmdb("/search/movie", query=unicodedata.normalize(how, "Déjà Lune"))["total_results"] for how in ("NFC", "NFD")], [1, 0])

    def test_a_show_by_the_name_it_has_abroad(self):
        s, = self.tmdb("/search/tv", query="The Northern Lake")["results"]
        self.assertEqual((s["name"], s["first_air_date"][:4], s["origin_country"]), ("The Northern Lake", "1996", ["NO"]))
        self.assertEqual(self.tmdb("/tv/{}".format(s["id"]), append_to_response="external_ids")["external_ids"]["tvdb_id"], self.control("titles/nordmere")["tvdb"])
        self.assertEqual(self.ask("/at/api.tvmaze.com/search/shows?q=The+Northern+Lake").json, [])

    def test_a_foreign_film(self):
        f = self.tmdb("/search/movie", query="鯨の郵便局")["results"][0]
        self.assertEqual((f["title"], f["original_title"], f["original_language"]), ("The Whale Post Office", "鯨の郵便局", "ja"))
        names = self.tmdb("/movie/{}/alternative_titles".format(f["id"]))["titles"]
        self.assertIn({"iso_3166_1": "JP", "title": "Kujira no Yubinkyoku", "type": "romanization"}, names)

    def test_one_film_with_everything_at_once(self):
        f = self.tmdb("/movie/9000001", append_to_response="release_dates,alternative_titles,external_ids,images")
        self.assertEqual((f["imdb_id"], f["runtime"], f["status"]), ("tt99000001", 104, "Released"))
        us = next(r for r in f["release_dates"]["results"] if r["iso_3166_1"] == "US")["release_dates"]
        self.assertEqual([d["type"] for d in us], [1, 3, 4, 5])
        self.assertRegex(us[0]["release_date"], r"T00:00:00\.000Z$")
        self.assertEqual(f["images"]["posters"][0]["file_path"], f["poster_path"])
        self.assertNotIn("id", f["images"])
        self.assertEqual(self.tmdb("/movie/1", 404)["status_code"], 34)

    def test_a_film_still_in_cinemas(self):
        f = self.tmdb("/search/movie", query="tomorrow's bread")["results"][0]
        dates = self.tmdb("/movie/{}/release_dates".format(f["id"]))["results"][0]["release_dates"]
        cinema, home = (next(d["release_date"][:10] for d in dates if d["type"] == k) for k in (3, 4))
        self.assertEqual((cinema, home), ("2026-11-14", "2027-01-02"))

    def test_a_show_and_its_seasons(self):
        t = self.tmdb("/tv/9500001")
        self.assertEqual((t["number_of_seasons"], t["status"], t["next_episode_to_air"]["air_date"], t["next_episode_to_air"]["episode_number"]), (3, "Returning Series", "2026-12-24", 4))
        s = self.tmdb("/tv/9500001/season/3")
        self.assertEqual((len(s["episodes"]), s["episodes"][3]["name"], s["episodes"][9]["air_date"]), (10, t["next_episode_to_air"]["name"], None))
        self.assertEqual(self.tmdb("/tv/9500001/season/3/episode/4")["id"], t["next_episode_to_air"]["id"])

    def test_it_counts_differently_from_tvmaze(self):
        comets = self.tmdb("/tv/9500004")
        self.assertEqual([(s["season_number"], s["episode_count"]) for s in comets["seasons"]], [(1, 24)])
        mops = self.tmdb("/tv/9500014")
        self.assertEqual([(s["season_number"], s["episode_count"]) for s in mops["seasons"]], [(0, 1), (1, 10)])
        self.assertEqual(self.tmdb("/tv/9500014/season/0")["episodes"][0]["name"], "Pilot")

    def test_seasons_that_are_cut_elsewhere(self):
        for id, ours, theirs in ((9500016, [8, 16, 8], [(1, 8), (2, 8), (3, 8), (4, 8)]), (9500017, [6, 6, 6], [(2022, 6), (2023, 6), (2024, 6)]), (9500018, [13, 13, 12], [(1, 20), (2, 18)])):
            self.assertEqual([(s["season_number"], s["episode_count"]) for s in self.tmdb("/tv/{}".format(id))["seasons"]], theirs)
            all = self.ask("/at/api.tvmaze.com/shows/{}/episodes".format(id - 8600000)).json
            self.assertEqual([sum(e["season"] == n for e in all) for n in (1, 2, 3)], ours)

    def test_several_seasons_along_with_one_question(self):
        t = self.tmdb("/tv/9500016", append_to_response="external_ids,season/1,season/3")
        self.assertEqual((t["external_ids"]["tvdb_id"], len(t["season/1"]["episodes"]), t["season/3"]["episodes"][0]["air_date"]), (8900016, 8, "2023-06-05"))
        many = ",".join("season/{}".format(n) for n in range(21))
        self.tmdb("/tv/9500016", status=400, append_to_response=many)

    def test_counted_from_the_very_first(self):
        self.assertEqual(self.tmdb("/tv/9500016/episode_groups")["results"], [])
        g, = self.tmdb("/tv/9500018/episode_groups")["results"]
        self.assertEqual((g["type"], g["episode_count"]), (2, 38))
        turns = self.tmdb("/tv/episode_group/" + g["id"])["groups"][0]["episodes"]
        self.assertEqual([(e["order"], e["season_number"], e["episode_number"]) for e in turns][19:21], [(19, 1, 20), (20, 2, 1)])

    def test_finding_by_somebody_elses_id(self):
        self.assertEqual([t["id"] for t in self.tmdb("/find/8900001", external_source="tvdb_id")["tv_results"]], [9500001])
        self.assertEqual([t["id"] for t in self.tmdb("/find/tt99000001", external_source="imdb_id")["movie_results"]], [9000001])
        self.assertEqual(self.tmdb("/tv/9500001/external_ids")["tvdb_id"], 8900001)

    def test_pictures(self):
        path = self.tmdb("/movie/9000001")["poster_path"]
        a = self.ask("/at/image.tmdb.org/t/p/w500" + path)
        self.assertEqual((a.status, a.headers["Content-Type"], a.body[:3]), (200, "image/jpeg", b"\xff\xd8\xff"))
        without = [t.key for t in self.world.catalogue.titles if not self.world.has_picture(t)]
        self.assertEqual(without, ["paper-astronaut", "nowhere-street", "winter-timetable", "marrow-contest", "captain-umbrella"])
        self.assertIsNone(self.tmdb("/search/movie", query="paper astronaut")["results"][0]["poster_path"])


class Tvmaze(WorldCase):
    def maze(self, path, status=200):
        a = self.ask("/at/api.tvmaze.com" + path)
        self.assertEqual(a.status, status, a.text)
        return a.json

    def test_search_forgives_a_typo(self):
        found = self.maze("/search/shows?q=tidewatr+ofice")
        self.assertEqual(found[0]["show"]["name"], "The Tidewater Office")
        self.assertLess(found[0]["score"], 1)
        self.assertEqual({s["show"]["premiered"][:4] for s in self.maze("/search/shows?q=the+glass+parish")}, {"2008", "2021"})

    def test_a_search_is_as_particular_as_the_real_one(self):
        """What the real one answered on 26 December 2026, with other names. Its page only says that it forgives typos."""
        found = lambda q: [(s["show"]["name"], (s["show"]["premiered"] or "")[:4]) for s in self.maze("/search/shows?q=" + urllib.parse.quote_plus(q))]
        moss = [("K.T. Moss", "2018")]
        self.assertEqual([found(q) for q in ("K.T. Moss", "KT Moss", "K T Moss")], [moss, moss, []])
        lamps = [("Aunt Ida's Guild of L.A.M.P.S.", "2013")]
        self.assertEqual([found("Aunt Ida's Guild of " + q) for q in ("L.A.M.P.S", "LAMPS", "L A M P S")], [lamps, lamps, []])
        pier = [("Regatta 9: Race to the Pier", "2019")]
        self.assertEqual([found(q) for q in ("Regatta 9 Race to the Pier", "Regatta 9: Race to the Pier", "Regatta 9 - Race to the Pier")], [pier, pier, []])
        self.assertEqual((found("Umbrella Slayer Kasa no Yaiba"), found("Umbrella Slayer: Kasa no Yaiba"), found("Umbrella Slayer")), ([], [], [("Umbrella Slayer", "2019")]))
        self.assertEqual((found("Lamp Street US"), sorted(found("Lamp Street"))), ([], [("Lamp Street", "2012"), ("Lamp Street", "2019")]))
        self.assertEqual((found("KWB Ruthless Gardeners"), found("Ruthless Gardeners")), ([], [("Ruthless Gardeners", "2020")]))
        # The other names count as well, and a longer one is found by its beginning.
        self.assertEqual(found("The Clock House"), [("La Casa del Reloj", "2020")])
        self.assertEqual({n for n, _ in found("The Attic")}, {"The Attic", "The Attic of Fernside House", "The Attic of Marsh Manor"})
        self.assertEqual(found("Riksby")[0], ("Riksby", "1994"))

    def test_lookup_is_a_redirect_that_stays_here(self):
        a = self.ask("/at/api.tvmaze.com/lookup/shows?thetvdb=8900001")
        self.assertEqual((a.status, a.headers["Location"]), (301, self.world.base + "/at/api.tvmaze.com/shows/900001"))
        self.assertEqual((self.ask("/at/api.tvmaze.com/lookup/shows?thetvdb=1").status, self.ask("/at/api.tvmaze.com/lookup/shows?thetvdb=1").text), (404, "null"))
        self.assertEqual(self.maze("/shows/1", 404)["name"], "Not Found")

    def test_the_show_airing_now(self):
        t = self.maze("/shows/900001?embed[]=episodes&embed[]=akas")
        self.assertEqual((t["status"], t["network"]["country"]["timezone"], t["webChannel"], t["externals"]["thetvdb"]), ("Running", "America/New_York", None, 8900001))
        coming = next(e for e in t["_embedded"]["episodes"] if t["_links"]["nextepisode"]["href"].endswith("/{}".format(e["id"])))
        self.assertEqual((coming["season"], coming["number"], coming["airdate"], coming["airtime"], coming["airstamp"]), (3, 4, "2026-12-24", "13:15", "2026-12-24T18:15:00+00:00"))
        unknown = t["_embedded"]["episodes"][-1]
        self.assertEqual((unknown["name"], unknown["airdate"], unknown["airstamp"]), ("TBA", "", None))

    def test_everything_that_can_be_embedded_is_or_is_said_to_be_missing(self):
        t = self.maze("/shows/900001?embed[]=cast&embed[]=nextepisode&embed[]=previousepisode")
        self.assertEqual((t["_embedded"]["nextepisode"]["number"], t["_embedded"]["previousepisode"]["number"]), (4, 3))
        self.assertTrue(t["_embedded"]["cast"])
        # A show with nothing to come has no such thing, there as here.
        self.assertNotIn("nextepisode", self.maze("/shows/900002?embed=nextepisode").get("_embedded", {}))
        self.ask("/at/api.tvmaze.com/shows/900001?embed=crew")
        self.assertIn("/shows/900001", [q["path"] for q in self.control("requests?unknown=1") if q["service"] == "tvmaze"])

    def test_a_season_that_landed_all_at_once_has_no_hour(self):
        e = [x for x in self.maze("/shows/900010/episodes") if x["season"] == 2]
        self.assertEqual({(x["airdate"], x["airtime"], x["airstamp"]) for x in e}, {("2026-12-21", "", "2026-12-21T12:00:00+00:00")})
        self.assertIsNone(self.maze("/shows/900010")["network"])

    def test_specials_only_when_asked(self):
        self.assertEqual(len(self.maze("/shows/900011/episodes")), 8)
        specials = [e for e in self.maze("/shows/900011/episodes?specials=1") if e["number"] is None]
        self.assertEqual([(e["season"], e["type"]) for e in specials], [(1, "significant_special")] * 2)

    def test_a_daily_show_counts_by_year(self):
        e = self.maze("/shows/900003/episodesbydate?date=2026-12-23")[0]
        self.assertEqual((e["season"], e["airtime"]), (2026, "23:35"))
        self.assertEqual({s["number"] for s in self.maze("/shows/900003/seasons")}, {2026, 2027})
        self.maze("/shows/900003/episodesbydate?date=2026-12-26", 404)       # a Saturday

    def test_other_names(self):
        self.assertEqual([(a["name"], a["country"] and a["country"]["code"]) for a in self.maze("/shows/900004/akas")], [("紙の彗星", None), ("Kami no Suisei", "JP"), ("Paper Comets: Second Fold", "US")])
        self.assertEqual(self.maze("/shows/900001/akas"), [])


class OpenSubtitles(WorldCase):
    HEAD = {"Api_Key": "pretend-opensubtitles-key", "User_Agent": "arrtery test"}

    def subs(self, query, **more):
        a = self.ask("/at/api.opensubtitles.com/api/v1/subtitles?" + query, **dict(self.HEAD, **more))
        self.assertEqual(a.status, 200, a.text)
        return a.json

    def test_no_key_no_service(self):
        self.assertEqual(self.ask("/at/api.opensubtitles.com/api/v1/subtitles?imdb_id=99000001", User_Agent="x").status, 403)

    def test_while_it_looks_for_a_print_the_others_go_on_answering(self):
        """The first time it has to make those of all videos. On a crowded machine that took half a minute, all of the world
        stood still, and arrtery rightly took everybody to be away."""
        begun, go_on, usual = threading.Event(), threading.Event(), self.world.hashes

        def slowly(post):
            begun.set()
            go_on.wait(15)
            return usual(post)
        self.world.hashes = slowly
        asking = threading.Thread(target=self.subs, args=("imdb_id=99000001&languages=en&moviehash=0123456789abcdef",))
        try:
            asking.start()
            self.assertTrue(begun.wait(10))
            began = time.monotonic()
            self.assertEqual(self.ask("/at/api.tvmaze.com/shows/900001").status, 200)
            self.assertLess(time.monotonic() - began, 5)
        finally:
            go_on.set()
            asking.join()
            del self.world.hashes

    def test_an_untidy_question_is_sent_to_a_tidy_address(self):
        a = self.ask("/at/api.opensubtitles.com/api/v1/subtitles?languages=EN&imdb_id=tt099000001", **self.HEAD)
        self.assertEqual((a.status, a.headers["Location"]), (301, self.world.base + "/at/api.opensubtitles.com/api/v1/subtitles?imdb_id=99000001&languages=en"))

    def test_a_space_is_a_plus(self):
        """Their page of advice, "Best Practices": use "+" instead of "%20", to avoid being sent on."""
        get = lambda q: self.ask("/at/api.opensubtitles.com/api/v1/subtitles?" + q, **self.HEAD)
        self.assertEqual(get("languages=en&query=slow+thunder").status, 200)
        a = get("languages=en&query=slow%20thunder")
        self.assertEqual((a.status, a.headers["Location"].rpartition("?")[2]), (301, "languages=en&query=slow+thunder"))

    def test_what_is_the_default_anyway_is_untidy_too(self):
        where = lambda q: self.ask("/at/api.opensubtitles.com/api/v1/subtitles?" + q, **self.HEAD).headers["Location"]
        self.assertTrue(where("imdb_id=99000001&languages=en&machine_translated=exclude").endswith("?imdb_id=99000001&languages=en"))
        self.assertTrue(where("imdb_id=99000001&languages=es%2Cen").endswith("languages=en%2Ces"))
        self.assertIsNone(where("ai_translated=exclude&imdb_id=99000001&languages=en"))

    def test_translations_by_machines(self):
        kinds = lambda q: {(d["attributes"]["ai_translated"], d["attributes"]["machine_translated"]) for d in self.subs(q)["data"]}
        self.assertEqual(kinds("imdb_id=99000001&languages=en"), {(False, False), (True, False)})
        self.assertEqual(kinds("ai_translated=exclude&imdb_id=99000001&languages=en"), {(False, False)})
        self.assertEqual(kinds("imdb_id=99000001&languages=en&machine_translated=include"), {(False, False), (True, False), (False, True)})

    def test_who_pays_is_sent_to_another_host(self):
        self.control("limits", service="opensubtitles", vip=1)
        try:
            a = self.ask("/at/api.opensubtitles.com/api/v1/login", {"username": "rowanhale", "password": "pretend-password"}, **self.HEAD).json
            self.assertEqual((a["base_url"], a["user"]["vip"]), ("vip-api.opensubtitles.com", True))
        finally:
            self.control("limits", service="opensubtitles", vip=0)

    def test_a_film_in_two_languages(self):
        found = self.subs("imdb_id=99000001&languages=en,es")
        self.assertEqual({d["attributes"]["language"] for d in found["data"]}, {"en", "es"})
        a = found["data"][0]["attributes"]
        self.assertNotIn("moviehash_match", a)
        self.assertEqual((a["feature_details"]["imdb_id"], a["feature_details"]["feature_type"]), (99000001, "Movie"))
        self.assertIsInstance(found["data"][0]["id"], str)
        self.assertIsInstance(a["files"][0]["file_id"], int)
        self.assertTrue(all(not d["attributes"]["hearing_impaired"] for d in self.subs("hearing_impaired=exclude&imdb_id=99000001&languages=en")["data"]))

    def test_the_hash_of_the_very_file_finds_it(self):
        post = next(p for p in self.world.posts if p.name.startswith("The.Lighthouse.Accountant") and p.group == "HARBR" and p.height == 1080)
        data = post.files()[0][1]
        n = len(data) + sum(struct.unpack("<8192Q", data[:65536])) + sum(struct.unpack("<8192Q", data[-65536:]))
        rows = self.subs("languages=en&moviehash={:016x}".format(n % 2 ** 64))["data"]
        self.assertEqual([r["attributes"]["moviehash_match"] for r in rows][:1], [True])
        self.assertEqual(rows[0]["attributes"]["release"], post.name)
        self.assertFalse(rows[-1]["attributes"]["moviehash_match"])

    def test_an_episode_by_its_shows_id(self):
        found = self.subs("episode_number=3&languages=en&parent_tmdb_id=9500002&season_number=2")["data"]
        d = found[0]["attributes"]["feature_details"]
        self.assertEqual((d["season_number"], d["episode_number"], d["parent_title"]), (2, 3, "Kettle & Co."))

    def test_downloading_until_the_quota_is_used_up(self):
        login = self.ask("/at/api.opensubtitles.com/api/v1/login", {"username": "rowanhale", "password": "pretend-password"}, **self.HEAD).json
        self.assertEqual(login["base_url"], "api.opensubtitles.com")
        head = dict(self.HEAD, Authorization="Bearer " + login["token"])
        number = self.subs("imdb_id=99000001&languages=en")["data"][0]["attributes"]["files"][0]["file_id"]
        get = lambda who=head: self.ask("/at/api.opensubtitles.com/api/v1/download", {"file_id": number}, **who)
        self.assertEqual(get(self.HEAD).status, 401)
        a = get()
        self.assertEqual((a.status, a.json["remaining"]), (200, 19))
        self.assertTrue(a.json["link"].startswith("https://www.opensubtitles.com/download/"))
        text = self.ask("/at/" + a.json["link"][len("https://"):]).text
        self.assertRegex(text, r"^1\n00:00:20,000 --> 00:00:23,000\n")
        # Whoever does not pay gets a word from the site itself.
        self.assertIn("become VIP member", text)
        self.control("limits", service="opensubtitles", downloads=0)
        out = get()
        self.assertEqual((out.status, out.json["remaining"]), (406, -1))
        self.assertRegex(out.json["reset_time_utc"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.000Z$")
        self.later(86401)
        # A token is good for 24 hours. https://opensubtitles.stoplight.io/docs/opensubtitles-api: "Error codes"
        self.assertEqual((get().status, get().json), (406, {"message": "invalid token"}))
        head["Authorization"] = "Bearer " + self.ask("/at/api.opensubtitles.com/api/v1/login", {"username": "rowanhale", "password": "pretend-password"}, **self.HEAD).json["token"]
        self.assertEqual(get().json["remaining"], 19)
        self.assertEqual(self.ask("/at/api.opensubtitles.com/api/v1/download", {"file_id": 1}, **head).json, {"message": "Invalid file_id", "status": 406})
        # Some keys allow a few without a login, counted by themselves.
        self.control("limits", service="opensubtitles", anonymous=1)
        try:
            self.assertEqual([get(self.HEAD).status for _ in range(6)], [200] * 5 + [406])
            self.assertEqual(get().json["remaining"], 18)
        finally:
            self.control("limits", service="opensubtitles", anonymous=0)

    def test_what_people_upload_may_be_no_good(self):
        login = self.ask("/at/api.opensubtitles.com/api/v1/login", {"username": "rowanhale", "password": "pretend-password"}, **self.HEAD).json
        head = dict(self.HEAD, Authorization="Bearer " + login["token"])
        self.control("limits", service="opensubtitles", downloads=100)
        all_ = self.control("subtitles?unit=copperwing&language=es")
        self.assertTrue(all_ and not any(s["trouble"] for s in all_), all_)

        def body(how):
            self.control("subtitles", unit="copperwing", language="es", trouble=how)
            a = self.ask("/at/api.opensubtitles.com/api/v1/download", {"file_id": all_[0]["id"]}, **head).json
            return self.ask("/at/" + a["link"][len("https://"):])
        try:
            self.assertIn("puerto", body("fine").text)
            self.assertIn("Hafen", body("tongue").text)
            self.assertLess(len(body("short").body) * 2, len(body("fine").body))
            self.assertGreater(len(body("long").body), len(body("fine").body))
            self.assertEqual(body("halves").text.count("\n1\n") + body("halves").text.startswith("1\n"), 2)
            self.assertIn(b"\xbfCerraste el puerto?\r\n", body("old").body)
            self.assertIn("Example-SUBS", body("adverts").text)
            self.assertNotIn("puerto", body("empty").text)
            self.assertTrue(body("page").text.startswith("<!DOCTYPE"))
            self.assertEqual(body("gone").status, 410)
            self.control("subtitles", unit="copperwing", language="es", trouble="missing")
            t = self.control("titles/copperwing")
            self.assertEqual(self.subs("imdb_id={}&languages=es".format(t["imdb"].lstrip("t").lstrip("0")))["data"], [])
        finally:
            self.control("subtitles", all=1, trouble="fine")
        self.assertEqual({s["foreign_only"] for s in self.control("subtitles?unit=copperwing&language=en")}, {True, False})


if __name__ == "__main__":
    unittest.main()
