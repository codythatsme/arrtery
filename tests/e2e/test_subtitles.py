"""Subtitles: found, looked at before they are believed, put beside the video, and kept with it. And everything in the way of that."""
import glob
import json
import os
import shutil
import time
import unittest

import test_connections
from harness import ROOT, with_real
from test_fetching import Fetching
from test_recognition import Library

COPPER = "Copperwing (2025)"
SLOW = "Slow Thunder (2013)"


class Reading(Library):
    """A small library, and a site that has subtitles."""
    films_there = ("copperwing", "slow-thunder")
    shows_there = ()

    def setUp(self):
        super().setUp()
        if self.films_there:
            self.world("shelve", folder=self.films, titles=list(self.films_there), kind="film")
        if self.shows_there:
            self.world("shelve", folder=self.tv, titles=list(self.shows_there), kind="show")

    def known(self):
        self.choose()
        return self.settled()

    def site(self):
        s = self.world.key("opensubtitles")
        return self.api("POST", "/api/connections", {"part": "opensubtitles", "settings": {"name": s["name"], "password": s["password"]}})["id"]

    def wants(self, *languages, **more):
        return self.api("PUT", "/api/languages", dict({"subtitles": list(languages), "sound": None}, **more))

    def beside(self, name, root=None):
        """What lies beside the videos of a title and is no video."""
        top = os.path.join(root or self.films, name)
        return sorted(os.path.relpath(p, top) for p in glob.glob(glob.escape(top) + "/**/*", recursive=True) if os.path.isfile(p) and not p.endswith(".mkv"))

    def text(self, name, file):
        with open(os.path.join(self.films, name, file), encoding="utf-8", newline="") as f:
            return f.read()

    def file(self, name):
        return self.title(name)["unit"]["file"]

    def subtitles(self, name):
        return sorted((t["language"], t["ours"]) for t in self.file(name)["tracks"] if t["kind"] == "subtitles")

    def lacks(self, name):
        return {x["language"]: x["said"] for x in self.file(name)["lacks"]}

    def comes(self, name, *files, wait=40):
        self.eventually(lambda: self.beside(name) == sorted(files), wait=wait, what="{} beside {}, where there is {}".format(files, name, self.beside(name)))
        # A file is on the disk a moment before the page knows of it.
        self.eventually(lambda: len([t for t in self.file(name.rsplit(" (", 1)[0])["tracks"] if t["kind"] == "subtitles"]) >= len(files), what="the page to know of {}".format(files))

    def video(self, name):
        return next(p for p in glob.glob(os.path.join(glob.escape(self.films), glob.escape(name), "*.mkv")))

    def fetched(self):
        return [q for q in self.world.asked("opensubtitles", path="/download") if q["method"] == "POST"]


class Finding(Reading):
    def test_what_is_missing_comes_and_everybody_hears_of_it(self):
        self.world("library", films=self.films, tv=self.tv)
        self.world("subtitles", unit="copperwing", language="nl", trouble="old")
        self.wants("en", "nl")
        self.known()
        s = self.world.key("plex")
        self.api("POST", "/api/connections", {"part": "plex", "settings": {"address": s["address"], "token": s["token"]}})
        # Without somebody to ask, that is what the page says.
        self.eventually(lambda: "Nothing is connected" in self.lacks("Copperwing")["nl"], what="the page to say why")
        self.site()
        stem = COPPER + " 1080p"
        self.comes(COPPER, stem + ".en.srt", stem + ".nl.srt")
        self.assertEqual(self.subtitles("Copperwing"), [("en", True), ("nl", True)])
        self.assertEqual(self.lacks("Copperwing"), {})
        dutch = self.text(COPPER, stem + ".nl.srt")
        self.assertIn("Heb je de haven afgesloten?\n", dutch)
        self.assertNotIn("\r", dutch)
        self.assertTrue(dutch.startswith("1\n00:00:00,500 --> "), dutch[:60])
        # What people see of the library changed, so the media server is told of the folder.
        self.eventually(lambda: [q for q in self.world.asked("plex", path="/refresh") if COPPER.split(" (")[0] in q["path"] + str(q.get("query", ""))], what="the media server to be told")
        # Both languages of a film are one question.
        self.eventually(lambda: self.subtitles("Slow Thunder") == [("en", True), ("nl", True)], what="the other film")
        films = [q for q in self.world.asked("opensubtitles", path="/subtitles") if "moviehash" in str(q)]
        self.assertEqual(len(films), 2, films)
        self.assertEqual(len(self.fetched()), 4)
        # Once it is here, nobody is asked again.
        self.server.restart(gently=True)
        self.known()
        self.assertEqual(len(self.fetched()), 4)
        self.no_strangers()

    def test_what_is_there_already_is_left_alone(self):
        stem = COPPER + " 1080p"
        for name, words in ((stem + ".en.srt", "mine"), (stem + ".srt", "1\n00:00:01,000 --> 00:00:02,000\n" + "Heb je de haven afgesloten? Hij was open toen ik kwam. Dan heeft iemand de andere sleutel, en ik niet.\n" * 20)):
            with open(os.path.join(self.films, COPPER, name), "w") as f:
                f.write(words)
        self.wants("en", "nl", "de")
        self.known()
        self.site()
        self.comes(COPPER, stem + ".de.srt", stem + ".en.srt", stem + ".srt")
        # The one without a language in its name was read.
        self.assertEqual(self.subtitles("Copperwing"), [("de", True), ("en", False), ("nl", False)])
        self.assertEqual(self.text(COPPER, stem + ".en.srt"), "mine")
        t = next(t for t in self.file("Copperwing")["tracks"] if t["language"] == "en" and t["kind"] == "subtitles")
        self.assertEqual(self.api("POST", "/api/tracks/{}".format(t["id"]), {"do": "wrong"}, status=422)["error"]["code"], "not_ours")
        self.assertEqual(self.text(COPPER, stem + ".en.srt"), "mine")

    def test_what_came_is_looked_at_before_it_is_believed(self):
        for language, how in (("nl", "tongue"), ("es", "short"), ("de", "empty"), ("fr", "page")):
            self.world("subtitles", unit="copperwing", language=language, trouble=how)
        self.world("subtitles", unit="slow-thunder", language="nl", trouble="long")
        self.world("subtitles", unit="slow-thunder", language="es", trouble="halves")
        self.world("subtitles", unit="slow-thunder", language="de", trouble="adverts")
        self.world("subtitles", unit="slow-thunder", language="fr", trouble="gone")
        self.wants("nl", "es", "de", "fr")
        self.known()
        self.site()
        self.comes(SLOW, SLOW + " 1080p.de.srt")
        self.eventually(lambda: len(self.lacks("Copperwing")) == 4 and all("no good" in s for s in self.lacks("Copperwing").values()), what="the page to say why")
        for name, language, why in (("Copperwing", "nl", "They are in Spanish."), ("Copperwing", "es", "They stop after "), ("Copperwing", "de", "nothing in them but advertisements"), ("Copperwing", "fr", "not subtitles"),
                                    ("Slow Thunder", "nl", "after yours is over"), ("Slow Thunder", "es", "begin anew in the middle"), ("Slow Thunder", "fr", "does not have these subtitles any more")):
            self.assertIn(why, self.eventually(lambda: self.lacks(name).get(language), what="a word about " + language))
        self.assertEqual(self.beside(COPPER), [])
        # Advertisements from an uploader are gone. What the site itself says is between it and the people who use it.
        german = self.text(SLOW, SLOW + " 1080p.de.srt")
        self.assertNotIn("Example-SUBS", german)
        self.assertIn("OpenSubtitles.com", german)
        # None of them is fetched twice, however often somebody asks.
        n = len(self.fetched())
        unit = self.title("Copperwing")["unit"]["id"]
        self.api("POST", "/api/units/{}/subtitles".format(unit), {"do": "look"})
        self.eventually(lambda: "none that are for this copy" in self.lacks("Copperwing")["nl"], what="another look")
        self.assertEqual(len(self.fetched()), n)
        self.no_strangers()

    def test_when_somebody_has_uploaded_some_at_last(self):
        self.world("subtitles", all=1, trouble="missing")
        self.wants("nl")
        self.known()
        self.site()
        self.eventually(lambda: self.lacks("Copperwing").get("nl") == "OpenSubtitles has none yet.", what="the page to say so")
        x = self.file("Copperwing")["lacks"][0]
        # It was here before arrtery, so it can wait for a week. A film that came tonight cannot.
        self.assertGreater(x["next_try"], self.world("clock")["now"] + 6 * 86400)
        self.world("subtitles", all=1, trouble="fine")
        self.world("clock", advance="12d")
        self.comes(COPPER, COPPER + " 1080p.nl.srt")


class InTheWay(Reading):
    def test_the_day_is_used_up_and_the_next_one_comes(self):
        self.world("limits", service="opensubtitles", downloads=1)
        self.wants("nl")
        self.known()
        # A day's allowance is twenty there, and five of those are kept for what comes tonight.
        self.world("limits", service="opensubtitles", downloads=6)
        site = self.site()
        self.eventually(lambda: len(self.beside(COPPER) + self.beside(SLOW)) == 1, what="the first")
        missing = "Copperwing" if not self.beside(COPPER) else "Slow Thunder"
        # Somebody asks for it, and the rest of the day is for that.
        self.world("limits", service="opensubtitles", downloads=0)
        self.api("POST", "/api/units/{}/subtitles".format(self.title(missing)["unit"]["id"]), {"do": "look"})
        snag = self.eventually(lambda: next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == site)["snag"], what="Settings to say so")
        self.assertEqual(snag["cause"], "offline")
        self.assertIn("may fetch no more today", snag["said"])
        x = self.file(missing)["lacks"][0]
        self.assertIn("may fetch no more today", x["said"])
        self.assertGreater(x["next_try"], self.world("clock")["now"])
        n = len(self.fetched())
        self.world("clock", advance="25h")
        self.eventually(lambda: self.subtitles(missing) == [("nl", True)], wait=40, what="the next day")
        self.assertLessEqual(len(self.fetched()), n + 2)

    def test_a_video_that_somebody_traded_holds_up_no_other(self):
        """Another program replaced one of them, and nobody has gone through the folders since."""
        self.world("shelve", folder=self.films, titles=["gravelmouth", "marrow-and-tin", "slow-thunder-2"], kind="film")
        self.known()
        # Before arrtery has looked into one nobody looks for its subtitles, and so nobody misses it.
        self.eventually(lambda: all(self.api("GET", "/api/titles/{}".format(t["id"]))["unit"]["file"]["tracks"] for t in self.titles()), what="all of them to be looked into")
        names = sorted(n for n in os.listdir(self.films) if not n.startswith("."))
        for name in names[:3]:
            v = self.video(name)
            os.rename(v, v.replace(".mkv", " Proper.mkv"))
        self.site()
        self.wants("en")
        self.eventually(lambda: all(self.beside(n) for n in names[3:]), wait=40, what="subtitles beside the others")
        # Those go on where they went.
        self.world("clock", advance="20m")
        self.eventually(lambda: all(self.beside(n) for n in names), wait=60, what="subtitles beside all of them")

    def test_a_site_that_is_away_is_waited_for(self):
        self.wants("nl")
        self.known()
        site = self.site()
        self.eventually(lambda: self.beside(COPPER) and self.beside(SLOW), what="both")
        self.world("trouble", service="opensubtitles", how="away")
        self.world("shelve", folder=self.films, titles=["two-moons"], kind="film")
        self.api("POST", "/api/recognition", {"do": "go"})
        snag = lambda: next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == site)["snag"]
        self.eventually(snag, what="Settings to say so")
        self.eventually(lambda: self.title("Two Moons over Kessel")["unit"]["file"]["lacks"][0]["said"] == snag()["said"], what="the page to say the same")
        self.world("trouble", method="DELETE")
        self.eventually(lambda: ("nl", True) in self.subtitles("Two Moons over Kessel"), wait=40, what="them to come")
        self.eventually(lambda: snag() is None, what="all to be well")
        self.no_strangers()

    def test_killed_while_it_fetches_and_while_it_writes(self):
        self.wants("nl")
        self.known()
        self.server.die_when("opensubtitles", "/download", "after")
        self.site()
        self.server.wait_dead()
        self.server.start()
        self.comes(COPPER, COPPER + " 1080p.nl.srt")
        self.comes(SLOW, SLOW + " 1080p.nl.srt")
        for place, key, name in (("before disk.rename", "two-moons", "Two Moons over Kessel"), ("after disk.rename", "marrow-and-tin", "Marrow & Tin")):
            self.server.pull("die " + place)
            self.world("shelve", folder=self.films, titles=[key], kind="film")
            self.api("POST", "/api/recognition", {"do": "go"})
            self.server.wait_dead()
            self.server.pull()
            self.server.start()
            self.eventually(lambda: ("nl", True) in self.subtitles(name), wait=40, what="those of {}, after {}".format(name, place))
            folder = os.path.dirname(self.file(name)["path"])
            # One film, and one file beside it, under the name it should have.
            stem = os.path.basename(self.file(name)["path"])[:-len(".mkv")]
            self.assertEqual(sorted(f for f in os.listdir(folder) if not f.startswith(".DS")), [stem + ".mkv", stem + ".nl.srt"])
        self.assertEqual([p for p in glob.glob(self.films + "/**/.arrtery-*", recursive=True) if not p.endswith("-folder")], [])


class Deciding(Reading):
    films_there = ("copperwing",)

    def texts(self, language=""):
        unit = self.title("Copperwing")["unit"]["id"]
        def look():
            a = self.api("GET", "/api/units/{}/subtitles{}".format(unit, "?language=" + language if language else ""))
            return a if not a["looking"] else None
        return unit, self.eventually(look, what="the list")

    def test_these_are_wrong_and_the_next_ones_come(self):
        self.wants("en")
        self.known()
        self.site()
        stem = COPPER + " 1080p"
        self.comes(COPPER, stem + ".en.srt")
        track = lambda: self.eventually(lambda: [t["id"] for t in self.file("Copperwing")["tracks"] if t["ours"]], what="ours")[0]
        unit, all_ = self.texts()
        self.assertEqual([(f["verdict"], f["for_deaf"]) for f in all_["found"]], [("here", False), ("best", True), ("no", False)])
        self.api("POST", "/api/tracks/{}".format(track()), {"do": "wrong"})
        self.comes(COPPER, stem + ".en.sdh.srt")
        _, all_ = self.texts()
        self.assertIn("You said that they are wrong.", [f["said"] for f in all_["found"]])
        # And those too. Now there is nothing left, and nothing comes back by itself.
        self.api("POST", "/api/tracks/{}".format(track()), {"do": "wrong"})
        self.eventually(lambda: "none that are for this copy" in self.lacks("Copperwing").get("en", ""), what="the page to say so")
        self.assertEqual(self.beside(COPPER), [])
        # Whoever wants them all the same gets them.
        _, all_ = self.texts()
        chosen = next(f for f in all_["found"] if f["said"] == "You said that they are wrong." and not f["for_deaf"])
        self.api("POST", "/api/units/{}/subtitles".format(unit), {"do": "take", "id": chosen["id"], "language": "en"})
        self.comes(COPPER, stem + ".en.srt")
        self.assertEqual(self.api("POST", "/api/tracks/99999", {"do": "wrong"}, status=404)["error"]["code"], "nothing")

    def test_choosing_in_a_language_that_nobody_wants(self):
        self.wants("en")
        self.known()
        self.site()
        self.comes(COPPER, COPPER + " 1080p.en.srt")
        unit, all_ = self.texts("fr")
        self.assertEqual((all_["language"], [f["verdict"] for f in all_["found"]]), ("fr", ["best"]))
        self.assertEqual(self.api("POST", "/api/units/{}/subtitles".format(unit), {"do": "take", "id": "f1", "language": "fr"}, status=409)["error"]["code"], "gone")
        self.api("POST", "/api/units/{}/subtitles".format(unit), {"do": "take", "id": all_["found"][0]["id"], "language": "fr"})
        self.comes(COPPER, COPPER + " 1080p.en.srt", COPPER + " 1080p.fr.srt")

    def test_one_film_in_other_languages_than_the_rest(self):
        self.wants("en")
        self.known()
        self.site()
        self.comes(COPPER, COPPER + " 1080p.en.srt")
        t = self.title("Copperwing")
        self.assertEqual(t["languages"], {"subtitles": ["en"], "own": False})
        self.api("PUT", "/api/titles/{}/languages".format(t["id"]), {"own": ["de"]})
        self.comes(COPPER, COPPER + " 1080p.de.srt", COPPER + " 1080p.en.srt")
        self.assertEqual(self.title("Copperwing")["languages"], {"subtitles": ["de"], "own": True})
        self.api("PUT", "/api/titles/{}/languages".format(t["id"]), {"own": None})
        self.assertEqual(self.title("Copperwing")["languages"], {"subtitles": ["en"], "own": False})

    def test_what_another_language_would_mean(self):
        self.world("shelve", folder=self.films, titles="all", kind="film")
        self.wants("en")
        self.known()
        ask = lambda q: self.api("GET", "/api/languages/outlook" + q)
        self.eventually(lambda: ask("")["unseen"] == 0, what="every video to be opened")
        o = ask("?subtitles=en,nl")
        self.assertGreater(o["files"], 50)
        self.assertIn("Nothing is connected", o["said"])
        self.wants()
        self.site()
        o = self.eventually(lambda: (lambda o: o if o["per_day"] else None)(ask("?subtitles=nl")), what="the allowance to be known")
        self.assertEqual(o["per_day"], 20)
        self.assertRegex(o["said"], r"^Your account may fetch 20 a day, so that takes about \d days\.")
        # Only for what is new: then what is here is left alone, and says so.
        self.wants("nl", only_new=True)
        self.eventually(lambda: "It was here before" in self.lacks("Copperwing").get("nl", ""), what="the page to say so")
        self.assertEqual(self.api("GET", "/api/languages")["only_new"], True)
        self.assertEqual(self.fetched(), [])
        self.api("PUT", "/api/languages", {"subtitles": ["nl"], "sound": None, "deaf": "loud"}, status=400)


class Following(Reading):
    films_there = ("copperwing",)

    def setUp(self):
        super().setUp()
        self.wants("nl")
        self.known()
        self.site()
        self.comes(COPPER, COPPER + " 1080p.nl.srt")

    def go_through(self):
        self.api("POST", "/api/recognition", {"do": "go"})

    def test_a_video_that_is_called_something_else_now(self):
        video = self.video(COPPER)
        shutil.move(video, os.path.join(self.films, COPPER, "Copperwing.mkv"))
        self.go_through()
        self.comes(COPPER, "Copperwing.nl.srt")
        self.eventually(lambda: self.subtitles("Copperwing") == [("nl", True)], what="the page")
        self.assertEqual(len(self.fetched()), 1)

    def test_thrown_away_by_hand_they_stay_away(self):
        os.remove(os.path.join(self.films, COPPER, COPPER + " 1080p.nl.srt"))
        self.go_through()
        self.eventually(lambda: "You removed them" in self.lacks("Copperwing").get("nl", ""), what="the page to say so")
        self.world("clock", advance="30d")
        self.assertEqual(self.beside(COPPER), [])
        self.api("POST", "/api/units/{}/subtitles".format(self.title("Copperwing")["unit"]["id"]), {"do": "look"})
        self.comes(COPPER, COPPER + " 1080p.nl.srt")

    def test_somebody_put_another_cut_in_its_place(self):
        with open(self.video(COPPER), "rb") as f:
            old = f.read()
        two = self.world("shelve", folder=self.films, titles=["slow-thunder"], kind="film")["made"][0]
        shutil.move(two, self.video(COPPER))
        with open(self.video(COPPER), "ab") as f:
            f.write(bytes(1000))
        self.assertNotEqual(len(old), os.path.getsize(self.video(COPPER)))
        self.go_through()
        # They were made for one that ran longer or shorter, so they go, and others are looked for.
        self.eventually(lambda: len(self.fetched()) > 1 or self.beside(COPPER) == [], what="the old ones to go")

    def test_what_somebody_has_mended_is_theirs(self):
        path = os.path.join(self.films, COPPER, COPPER + " 1080p.nl.srt")
        with open(path, "a") as f:
            f.write("mended")
        t = next(t for t in self.file("Copperwing")["tracks"] if t["ours"])
        self.assertEqual(self.api("POST", "/api/tracks/{}".format(t["id"]), {"do": "wrong"}, status=422)["error"]["code"], "not_ours")
        self.assertTrue(self.text(COPPER, os.path.basename(path)).endswith("mended"))
        self.assertEqual(self.subtitles("Copperwing"), [("nl", False)])

    def test_a_film_that_is_another_one_does_not_keep_those_of_the_first(self):
        t = self.title("Copperwing")
        self.api("POST", "/api/titles/{}/not-it".format(t["id"]), {"path": os.path.join(self.films, COPPER)})
        self.eventually(lambda: self.beside(COPPER) == [], what="arrtery's own to go")
        q, = self.recognition()["unclear"]
        self.api("POST", "/api/recognition/{}".format(q["id"]), {"kind": "film", "ids": [{"key": "tmdb", "value": str(self.world("titles/marrow-and-tin")["tmdb"])}]})
        self.eventually(lambda: self.title("Marrow & Tin") and self.file("Marrow & Tin"), what="the film to be what they said")
        self.never(lambda: ("nl", False) in self.subtitles("Marrow & Tin"), wait=2)

    def test_a_title_that_is_taken_out(self):
        t = self.title("Copperwing")["id"]
        self.api("DELETE", "/api/titles/{}?files=keep".format(t))
        self.server.restart(gently=True)
        self.known()
        self.assertEqual(self.beside(COPPER), [COPPER + " 1080p.nl.srt"])
        self.eventually(lambda: not self.api("GET", "/api/find?words=copperwing")["looking"], what="it to be found again")
        self.api("POST", "/api/titles", {"kind": "film", "ids": [{"key": "tmdb", "value": str(self.world("titles/copperwing")["tmdb"])}], "want": "all"})
        t = self.eventually(lambda: (self.title("Copperwing") or {}).get("status") == "here" and self.title("Copperwing")["id"], what="it to be back")
        self.api("DELETE", "/api/titles/{}?files=delete".format(t))
        self.assertFalse(os.path.exists(os.path.join(self.films, COPPER)))


class Sharing(Reading):
    """A library that needs more than a day allows."""
    films_there = ()
    shows_there = ("kettle-and-co", "paper-comets")

    def test_who_goes_first_and_what_is_kept_for_tonight(self):
        films = [t["key"] for t in self.world("titles") if t["kind"] == "film" and t["key"] != "two-moons"][:30]
        self.world("shelve", folder=self.films, titles=films, kind="film")
        self.world("library", films=self.films, tv=self.tv)
        self.world("watched", who="imke", unit="kettle-and-co/s01e02", at="2026-12-20T20:00:00Z")
        s = self.world.key("plex")
        self.api("POST", "/api/connections", {"part": "plex", "settings": {"address": s["address"], "token": s["token"]}})
        self.known()
        episodes = lambda: [u for x in self.title("Kettle & Co.")["seasons"] for u in x["units"]]
        self.eventually(lambda: any(u["watched_by"] for u in episodes()), what="who watched what to be known")
        self.eventually(lambda: self.api("GET", "/api/languages/outlook")["unseen"] == 0, wait=60, what="every video to be opened")
        self.wants("es")
        self.site()
        # Twenty a day, and five of them are kept for what comes tonight.
        self.eventually(lambda: len(self.fetched()) >= 15, wait=60, what="the day's share")
        time.sleep(3)
        self.assertEqual(len(self.fetched()), 15)
        texts = lambda top: [f for _, _, fs in os.walk(top) for f in fs if f.endswith(".srt")]
        shows = texts(self.tv)
        # The next episodes of what somebody watches, and not the one that was seen.
        self.assertTrue(any("S01E03" in f for f in shows), shows)
        self.assertFalse(any("Kettle" in f and ("S01E01" in f or "S01E02" in f) for f in shows), shows)
        # And one of each title before the second of any, so the films had a share as well.
        self.assertGreaterEqual(len(texts(self.films)), 3)
        waiting = next(u for u in episodes() if u["file"]["lacks"])
        self.assertEqual(waiting["file"]["lacks"][0]["said"], "Not looked for yet. New ones and what you watch go first.")
        # What comes now does not have to wait for tomorrow.
        self.world("shelve", folder=self.films, titles=["two-moons"], kind="film")
        self.api("POST", "/api/recognition", {"do": "go"})
        self.eventually(lambda: ("es", True) in self.subtitles("Two Moons over Kessel"), wait=40, what="tonight's film")
        self.assertEqual(len(self.fetched()), 16)


class Tonight(Fetching):
    """What arrtery fetches itself."""
    def begin(self, *languages):
        self.api("PUT", "/api/languages", {"subtitles": list(languages), "sound": None})
        s = self.world.key("opensubtitles")
        self.api("POST", "/api/connections", {"part": "opensubtitles", "settings": {"name": s["name"], "password": s["password"]}})

    def mine(self, id):
        return sorted(t["language"] for t in self.units(id)[""]["file"]["tracks"] if t["ours"])

    def test_a_film_that_came_a_moment_ago_and_another_copy_of_it(self):
        self.world("posts", title="copperwing", words="repack", sites="")
        self.begin("nl")
        id = self.ask_for("copperwing")
        self.ready(id)
        # The site is asked about this very file, and for that the pretend one first makes every upload there is of it.
        self.eventually(lambda: self.mine(id) == ["nl"], wait=90, what="its subtitles")
        there = ["Copperwing (2025)/Copperwing (2025) - 1080p.mkv", "Copperwing (2025)/Copperwing (2025) - 1080p.nl.srt"]
        self.assertEqual(self.on_disk(self.films), there)
        # The site knows this very file, whatever it is called.
        unit = self.units(id)[""]["id"]
        found = self.eventually(lambda: self.api("GET", "/api/units/{}/subtitles?language=nl".format(unit))["found"], what="the list")
        self.assertEqual((found[0]["verdict"], found[0]["said"]), ("here", "Made for this very file."))
        fetched = lambda: len([q for q in self.world.asked("opensubtitles", path="/download") if q["method"] == "POST"])
        self.assertEqual(fetched(), 1)
        # Another copy that runs just as long is cut alike, so what was made for the first one goes with it.
        self.world("posts", title="copperwing", words="repack", sites="newznab")
        size = lambda: self.units(id)[""]["file"]["bytes"]
        was = size()
        self.api("POST", "/api/units/{}/another".format(unit))
        self.eventually(lambda: size() != was, wait=60, what="the other one")
        self.eventually(lambda: self.mine(id) == ["nl"] and self.on_disk(self.films) == there, wait=30, what="them to be with it: {}".format(self.on_disk(self.films)))
        self.assertEqual(fetched(), 1)

    def test_nobody_has_any_yet_on_the_first_evening(self):
        self.world("subtitles", unit="copperwing", language="nl", trouble="missing")
        self.begin("nl")
        id = self.ask_for("copperwing")
        self.ready(id)
        lack = lambda: self.units(id)[""]["file"]["lacks"][0]
        x = self.eventually(lambda: lack() if lack()["next_try"] else None, wait=90, what="a first look")
        now = self.world("clock")["now"]
        self.assertEqual(x["said"], "OpenSubtitles has none yet.")
        # Somebody is making them just now, so it is worth looking again tonight.
        self.assertLess(x["next_try"], now + 2 * 3600)
        self.world("subtitles", unit="copperwing", language="nl", trouble="fine")
        self.world("clock", advance="2h")
        self.eventually(lambda: self.mine(id) == ["nl"], wait=40, what="them to come")


class TwoInOne(Reading):
    films_there = ()
    shows_there = ("quillfeather",)

    def test_a_file_with_two_episodes_gets_none_that_are_for_one(self):
        self.wants("es")
        self.known()
        self.site()
        t = self.title("Quillfeather")
        two = lambda: [u for x in self.title(t["title"])["seasons"] for u in x["units"] if u["file"]]
        self.eventually(lambda: any(u["file"]["lacks"] and "for this copy" in u["file"]["lacks"][0]["said"] or any(k["ours"] for k in u["file"]["tracks"]) for u in two()), wait=40, what="a look")
        for f in [f for r, _, fs in os.walk(self.tv) for f in fs if f.endswith(".srt")]:
            self.assertRegex(f, r"E\d+-?E\d+")


class Contract(Reading):
    """Every address about subtitles answers with the names and kinds of its example in contract/."""
    fits = test_connections.Contract.fits
    films_there = ("copperwing",)

    def test_every_answer_fits_its_example(self):
        self.wants("en")
        self.known()
        self.site()
        self.comes(COPPER, COPPER + " 1080p.en.srt")
        unit = self.title("Copperwing")["unit"]["id"]
        ask = "/api/units/{}/subtitles".format(unit)
        self.eventually(lambda: self.api("GET", ask + "?language=nl")["found"], what="something to choose")
        real = {"/units/1400": "/units/{}".format(unit), "/units/1213": "/units/{}".format(unit), "/tracks/238": "/tracks/{}".format(next(t["id"] for t in self.file("Copperwing")["tracks"] if t["ours"])),
                "f3b": self.api("GET", ask + "?language=nl")["found"][0]["id"]}
        seen = 0
        for row in json.loads((ROOT / "contract" / "index.json").read_text()):
            method, path = row["ask"].split(" ")
            if not ("/subtitles" in path or path.startswith("/api/tracks")):
                continue
            body = json.dumps(row.get("body"))
            path, body = with_real(path, real), with_real(body, real)
            with self.subTest(row["ask"], when=row.get("when")):
                a = self.api.ask(method, path, json.loads(body))
                self.assertEqual(a.status, 200, a)
                self.fits(a.json, json.loads((ROOT / "contract" / row["answer"]).read_text()), row["ask"])
                seen += 1
        self.assertEqual(seen, 5)


if __name__ == "__main__":
    unittest.main()
