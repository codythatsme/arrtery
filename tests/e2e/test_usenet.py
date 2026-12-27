"""arrtery's own way to Usenet: what goes wrong between it and the news servers, several of them, and moving over from
SABnzbd. What it has in common with any other client is in the tests that run with either of them: clients.py."""
import base64
import hashlib
import os
import shutil
import time
import unittest

from clients import Ourselves, Sabnzbd
from harness import WEB
from test_fetching import Fetching


class Ours(Fetching):
    kind = Ourselves
    seconds = 2

    def setUp(self):
        super().setUp()
        self.engine_is_there()

    def engine_is_there(self):
        why = next(p for p in self.api("GET", "/api/parts")["parts"] if p["id"] == "usenet")["not_yet"]
        if why:
            self.skipTest(why)

    def connect(self, part, service, **more):
        # Before its engine is there nobody can be asked, and the test is skipped in a moment.
        return super().connect(part, service, **more)

    def problem(self):
        return next(c for c in self.api("GET", "/api/health")["connections"] if c["id"] == self.ids["sabnzbd"])["problem"]

    def servers(self, *more, **first):
        """Changes what is connected: the first server's settings, and one more for each of `more`."""
        settings = self.usenet.settings(**first)
        for n, (server, own) in enumerate(more, 2):
            theirs = self.usenet.settings(server, **own)
            settings.update({"{}.{}".format(k, n): v for k, v in theirs.items() if k != "folder"})
        return self.api("PUT", "/api/connections/{}".format(self.ids["sabnzbd"]), {"part": "usenet", "settings": settings})

    def only(self, title="copperwing", **harm):
        """There is one upload of it and no other, with this wrong with its articles."""
        self.mock("posts", title=title, sites=[])
        p = self.mock("posts/new", title=title, name="Copperwing.2025.1080p.WEB.H264-ONLY", group="ONLY", bytes=5_900_000_000, posted="2026-06-01", sites=["newznab"])
        if harm:
            self.mock("articles/" + p["id"], **harm)
        return p

    def show(self, title, group="HARBR", **change):
        """Of what there is of a title one upload is left, changed like that."""
        self.mock("posts", title=title, sites=[])
        there = self.mock("posts?title={}&resolution=1080".format(title))
        p = next((p for p in there if p["group"] == group), there[0])
        return self.mock("posts/" + p["id"], sites=["newznab"], **change)[0]

    def is_what_was_posted(self, path, post):
        """To the last byte."""
        with open(path, "rb") as f:
            here = f.read()
        (p,) = self.mock("posts/{}?video=1".format(post))
        there = base64.b64decode(p["video"])
        self.assertEqual((len(here), hashlib.sha1(here).hexdigest()), (len(there), hashlib.sha1(there).hexdigest()), path)

    def pieces(self):
        """Of how many articles the only upload is made, without those that are there for repairs."""
        (one,) = self.mock("news")["given"].values()
        return one["of"]

    def said(self, id):
        return self.units(id)[""]["said"] or ""

    def blamed(self):
        return [n for n in self.news() if "copy failed" in n]

    def news_of(self, server="news"):
        return self.mock("news")[server]


class Articles(Ours):
    def test_what_one_server_lacks_comes_from_the_other_and_nothing_else(self):
        self.servers(("news2", {"reserve": "true"}))
        self.only(lacks=5, server="news")
        self.ready(self.ask_for("copperwing"))
        # Of what is there for repairs it reads the smallest file, which says what the others are called.
        self.assertEqual((self.news_of("news")["articles"], self.news_of("news2")["articles"]), (self.pieces() - 5 + 1, 5))
        self.assertEqual(self.blamed(), [])

    def test_a_reserve_is_not_asked_while_nothing_is_missing(self):
        self.servers(("news2", {"reserve": "true"}))
        self.only()
        self.ready(self.ask_for("copperwing"))
        self.assertEqual(self.news_of("news2")["articles"], 0)

    def test_bytes_that_are_wrong_at_one_server_are_fetched_from_the_other(self):
        self.servers(("news2", {}))
        self.only(spoil=4, crc="wrong", server="news")
        self.ready(self.ask_for("copperwing"))
        self.assertEqual(self.blamed(), [])

    def test_a_few_that_nobody_has_or_that_are_wrong_everywhere_are_mended(self):
        """Only as much of what is there for repairs is fetched as it takes."""
        for harm in (dict(lacks=1), dict(spoil=1, crc="right"), dict(spoil=1, crc="wrong")):
            with self.subTest(harm):
                title = {"lacks": "copperwing", "right": "slow-thunder", "wrong": "two-moons"}[harm.get("crc", "lacks")]
                self.mock("posts", title=title, sites=[])
                p = self.mock("posts", title=title, resolution=1080, group="HARBR", sites=["newznab"])[0]
                for other in self.mock("posts?title={}&group=HARBR".format(title)):
                    if other["id"] != p["id"]:
                        self.mock("posts/" + other["id"], sites=[])
                self.mock("articles/" + p["id"], **harm)
                self.ready(self.ask_for(title))
        self.assertEqual(self.blamed(), [])
        self.assertEqual(len(self.on_disk(self.films)), 3)

    def test_what_is_taken_down_in_the_middle_is_given_up_and_the_next_one_comes(self):
        self.only(gone_after=9)
        self.mock("posts/new", title="copperwing", name="Copperwing.2025.1080p.WEB.H264-NEXT", group="NEXT", bytes=5_800_000_000, posted="2026-06-01", sites=["newznab"])
        self.ready(self.ask_for("copperwing"))
        self.assertEqual(len(self.blamed()), 1, self.news())
        self.assertIn("Incomplete", self.blamed()[0])

    def test_one_that_is_minutes_old_is_waited_for(self):
        self.mock("posts", title="copperwing", sites=[])
        p = self.mock("posts/new", title="copperwing", name="Copperwing.2025.1080p.WEB.H264-FRESH", group="FRESH", bytes=5_900_000_000, sites=["newznab"])
        self.mock("articles/" + p["id"], young="20m")
        id = self.ask_for("copperwing")
        o = self.eventually(lambda: [o for o in self.downloads()["now"] if o["problem"] and o["problem"]["cause"] == "supply"], wait=30)[0]
        self.assertTrue(o["problem"]["said"])
        # It asks again every ten minutes, and each time a part of it may still be missing.
        self.eventually(lambda: self.units(id)[""]["status"] == "here" or not self.mock("clock", advance="5m"), wait=60, every=1, what="it to arrive")
        self.assertEqual(self.blamed(), [])

    def test_names_that_say_nothing_and_a_password_that_only_the_site_knows(self):
        self.mock("posts", title="slow-thunder", sites=[])
        for p in self.mock("posts", title="slow-thunder", group="MOSSY", sites=["newznab"], password="sesame & more", tells="site"):
            self.assertEqual(p["tells"], "site")
        self.ready(self.ask_for("slow-thunder"))
        self.assertEqual(self.on_disk(self.films), ["Slow Thunder (2013)/Slow Thunder (2013) - 1080p.mkv"])
        self.eventually(lambda: self.on_disk(self.usenet.folder) == [])


class NothingSaid(Ours):
    """Nobody said where files should be while they come: beside the films, where nobody looks."""
    def test_it_works_out_of_sight_beside_the_films(self):
        settings = {k: v for k, v in self.usenet.settings().items() if k != "folder"}
        self.assertTrue(self.api("POST", "/api/connections/try", {"part": "usenet", "settings": settings})["ok"])
        self.api("PUT", "/api/connections/{}".format(self.ids["sabnzbd"]), {"part": "usenet", "settings": settings})
        hidden = os.path.join(self.films, ".arrtery-downloads")
        self.usenet.set(seconds=6)
        id = self.ask_for("copperwing")
        self.eventually(lambda: os.path.isdir(hidden) and os.listdir(hidden))
        # A look at the library in the middle of it finds no film that somebody would have to name.
        self.api("POST", "/api/recognition", {"do": "go"})
        self.settled()
        self.assertEqual((self.recognition()["unclear"], len(self.api("GET", "/api/titles")["titles"])), ([], 1))
        self.assertTrue(self.ready(id)["file"]["path"].startswith(self.films + "/Copperwing"))
        self.eventually(lambda: not [f for _, _, files in os.walk(hidden) for f in files], what="nothing to be left there")
        self.assertEqual([d for d in os.listdir(self.films) if not d.startswith(".")], ["Copperwing (2025)"])
        # When it is taken away, that folder goes as well.
        self.api("DELETE", "/api/connections/{}".format(self.ids["sabnzbd"]))
        self.eventually(lambda: not os.path.exists(hidden), what="the hidden folder to go")


class OnAShare(Ours):
    """Films, and what comes for them, on another machine: see share.c. There somebody has to be allowed to write to a file to
    settle it, nobody deletes what somebody has open, and now and then the line goes away and takes along all that was open."""
    def setUp(self):
        super().setUp()
        settings = {k: v for k, v in self.usenet.settings().items() if k != "folder"}
        self.api("PUT", "/api/connections/{}".format(self.ids["sabnzbd"]), {"part": "usenet", "settings": settings})
        self.server.on_a_share(os.path.dirname(self.films))
        self.server.restart(gently=True)

    def tearDown(self):
        # Whoever has a file open himself never gets rid of it.
        self.assertEqual(self.server.refused("ours"), [])
        super().tearDown()

    def coming(self, seconds):
        """A film of which a good part is there."""
        self.usenet.set(seconds=seconds)
        post = self.only()
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.mock("news")["given"] and self.news_of()["articles"] * 3 >= self.pieces(), wait=30, what="a third of it")
        return id, post

    def is_whole(self, id, post):
        self.is_what_was_posted(self.ready(id)["file"]["path"], post["id"])
        given = self.mock("news")["given"][post["name"]]
        self.assertEqual(given["articles"], given["of"])
        self.assertLess(given["again"], given["of"] / 2, "what was there is not fetched again")
        self.assertEqual(self.blamed(), [])

    def test_the_line_goes_away_in_the_middle(self):
        id, post = self.coming(seconds=10)
        self.server.hang_up()
        self.assertIn("Reconnect it to resume", self.eventually(lambda: (self.problem() or {}).get("said")))
        self.eventually(lambda: self.problem() is None, wait=30, what="it to go on")
        self.is_whole(id, post)

    def test_arrtery_ends_in_the_middle(self):
        id, post = self.coming(seconds=10)
        self.server.restart()
        self.is_whole(id, post)

    def left(self):
        """Every file of a download that is not in the library: what came, and what is finished and waits."""
        top = os.path.join(self.films, ".arrtery-downloads")
        return sorted(os.path.relpath(os.path.join(d, f), top) for d, _, files in os.walk(top) for f in files if not f.startswith("."))

    def an_episode(self, *faults):
        """One that comes in a dozen .rar files, and belongs on another disk than the one they come to. It is ready, or on its way
        when there is more that is to happen to it."""
        self.server.inject("apart", *faults)
        self.api("PUT", "/api/quality", {"tv": {"resolution": "720p", "size": "small"}, "films": {"resolution": "1080p", "size": "standard"}})
        self.mock("posts", title="kettle-and-co", sites=[])
        post = self.mock("posts/new", title="kettle-and-co", name="Kettle.and.Co.S01E01.720p.WEB-DL.H.264-SMALL", group="SMALL", units=["kettle-and-co/s01e01"], resolution=720, bytes=230_000_000, box="rar")
        id = self.ask_for("kettle-and-co", monitor="none")
        self.eventually(lambda: self.units(id))
        self.api("POST", "/api/titles/{}/monitor".format(id), {"monitor": "unit", "unit": self.units(id)["1x01"]["id"]})
        if faults:
            return id
        self.is_what_was_posted(self.ready(id, "1x01")["file"]["path"], post["id"])
        self.eventually(lambda: self.downloads()["now"] == [], what="its order to end")

    def hints(self):
        return next(c["hints"] for c in self.api("GET", "/api/connections")["connections"] if c["id"] == self.ids["sabnzbd"])

    def test_nothing_stays_of_what_an_episode_came_in(self):
        self.an_episode()
        self.eventually(lambda: self.left() == [], what="all of it to go")
        self.assertTrue(self.server.refused("just"), "the share did not let go of everything at once")
        # Names that say nothing: of the files that turn out to be there for repairs only the first piece is ever fetched.
        self.mock("posts", title="slow-thunder", sites=[])
        self.mock("posts", title="slow-thunder", group="MOSSY", sites=["newznab"])
        self.ready(self.ask_for("slow-thunder"))
        self.usenet.set(seconds=600)
        self.show("copperwing")
        self.ask_for("copperwing")
        self.eventually(lambda: self.news_of()["open"] and not [f for f in self.left() if "Copperwing" not in f], what="all of that to go, while something else comes")

    def test_a_file_that_somebody_has_open_keeps_no_others_and_goes_later(self):
        self.server.somebody_has("part04")
        self.an_episode()
        (one,) = self.eventually(lambda: len(self.left()) == 1 and self.left(), what="all the others to go")
        self.assertTrue(one.endswith(".part04.rar"), one)
        news = [n for n in self.news() if "Kettle" in n]
        # Something else comes in all the time, so nobody goes home and clears up on the way.
        self.usenet.set(seconds=600)
        self.show("copperwing")
        film = self.ask_for("copperwing")
        self.eventually(lambda: self.units(film)[""]["status"] == "fetching" and self.news_of()["open"])
        self.never(lambda: self.hints() or self.problem() or one not in self.left(), wait=3)
        self.server.somebody_has()
        self.eventually(lambda: one not in self.left(), what="the last one to go")
        self.assertEqual(self.units(film)[""]["status"], "fetching")
        # Nobody hears of any of that.
        self.assertEqual([n for n in self.news() if "Kettle" in n], news)

    def test_half_a_copy_is_closed_before_it_is_deleted(self):
        id = self.an_episode("slow 2000")
        self.eventually(lambda: "before disk.copy" in self.server.passed(), wait=60, what="the copy to begin")
        self.server.inject("apart", "full")
        self.eventually(lambda: [o for o in self.downloads()["now"] if o["problem"] and "full" in o["problem"]["said"]], what="it to be given up")
        self.assertEqual(self.server.refused("ours"), [])
        self.server.inject("apart")
        self.ready(id, "1x01")
        half = lambda: [f for d, _, files in os.walk(self.tv) for f in files if f.endswith(".part")]
        self.eventually(lambda: half() == [] and self.left() == [], what="all of it to go")

    def test_what_could_not_go_goes_after_a_restart_when_its_disk_is_there_and_nothing_of_others_ever_does(self):
        self.server.somebody_has("part04")
        self.an_episode()
        (one,) = self.eventually(lambda: len(self.left()) == 1 and self.left())
        self.server.kill()
        # Another arrtery works in the same folder, and somebody put something there.
        work = os.path.join(self.films, ".arrtery-downloads")
        coming = os.path.join(work, *one.split("/")[:2])
        theirs = ["0123456789-1/in/theirs.rar", "notes/film.rar"]
        for path in theirs:
            os.makedirs(os.path.dirname(os.path.join(coming, path)))
            with open(os.path.join(coming, path), "w") as f:
                f.write("theirs")
        self.server.somebody_has()
        away = self.films + ".away"
        os.rename(self.films, away)
        os.makedirs(self.films)
        self.server.start()
        time.sleep(3)
        self.assertTrue(os.path.exists(os.path.join(away, ".arrtery-downloads", one)))
        os.rmdir(self.films)
        os.rename(away, self.films)
        self.eventually(lambda: one not in self.left() or not self.mock("clock", advance="1m"), wait=30, every=1, what="it to go")
        time.sleep(1)
        self.assertEqual(sorted(os.path.relpath(os.path.join(work, f), coming) for f in self.left()), theirs)
        # Nor does it when the downloader is taken away.
        own = os.path.join(self.server.home, "parts", "usenet", os.path.basename(coming))
        self.assertTrue(os.path.isdir(own))
        self.api("DELETE", "/api/connections/{}".format(self.ids["sabnzbd"]))
        self.eventually(lambda: not os.path.exists(own), what="all that is ours to go")
        self.assertEqual(sorted(os.path.relpath(os.path.join(work, f), coming) for f in self.left()), theirs)

    def test_one_that_never_goes_is_said_on_the_page_of_the_downloader(self):
        self.server.somebody_has("part04")
        self.an_episode()
        (one,) = self.eventually(lambda: len(self.left()) == 1 and self.left())
        news = self.news()
        (said,) = self.eventually(lambda: self.hints() or not self.mock("clock", advance="11m"), wait=60, every=1, what="it to be said")
        self.assertIn(os.path.dirname(os.path.dirname(one)), said)
        self.assertIn("cannot be deleted", said)
        # It stops nothing, so it is no trouble, and no news.
        self.assertEqual((self.problem(), self.news()), (None, news))
        self.server.somebody_has()
        self.eventually(lambda: self.left() == [] and self.hints() == [] or not self.mock("clock", advance="11m"), wait=60, every=1, what="that to be over")

    def test_what_comes_somewhere_else_is_copied_there(self):
        self.api("PUT", "/api/connections/{}".format(self.ids["sabnzbd"]), {"part": "usenet", "settings": self.usenet.settings()})
        self.server.inject("apart")
        post = self.only()
        self.is_whole(self.ask_for("copperwing"), post)


class InSecret(Ours):
    """As nearly everybody has it: nobody on the way reads what is fetched, or the password."""
    def test_a_film_comes_over_an_encrypted_line_and_no_stranger_is_believed(self):
        paper = self.mock("news", paper=1)["paper"]
        secret = dict(plain="false", port=str(self.news_of()["tls_port"]))
        # Whoever it is that answers there, nobody vouches for them. It is said as such, and the password stays here.
        before = len(self.mock.asked("news"))
        t = self.api("POST", "/api/connections/try", {"part": "usenet", "settings": self.usenet.settings(**secret)})
        self.assertEqual((t["ok"], t["field"]), (False, "address"), t)
        self.assertEqual(self.mock.asked("news")[before:], [])
        self.server.env["ARRTERY_TEST_CERTIFICATE"] = paper
        self.server.restart()
        self.servers(**secret)
        self.mock("news", hang_up=1)
        self.ready(self.ask_for("copperwing"))
        self.assertEqual(self.blamed(), [])


class Servers(Ours):
    def test_one_that_goes_away_or_says_nothing_blames_no_upload(self):
        for how, title in (("away", "copperwing"), ("hang", "slow-thunder")):
            self.usenet.set(seconds=60)
            id, before = self.ask_for(title), self.news_of()["articles"]
            self.eventually(lambda: self.news_of()["articles"] > before + 2, wait=30)
            self.mock("trouble", service="news", how=how)
            self.mock("news", server="news", hang_up=1)
            self.assertEqual(self.eventually(lambda: self.problem(), wait=60, what="it to be missed: " + how)["cause"], "offline")
            self.assertIn(self.units(id)[""]["status"], ("fetching", "ordered"))
            self.mock("trouble", method="DELETE")
            self.usenet.set(seconds=2)
            # It is asked again after a while, and less and less often: ten minutes is the longest.
            self.eventually(lambda: self.problem() is None or not self.mock("clock", advance="1m"), wait=60, every=1, what="it to be well again: " + how)
            self.ready(id)
        self.assertEqual((self.blamed(), list(self.usenet.given().values())), ([], [1, 1]))

    def test_every_connection_breaks_again_and_again(self):
        self.mock("news", server="news", cuts=3)
        self.only()
        self.ready(self.ask_for("copperwing"))
        self.assertEqual((self.blamed(), self.usenet.given()), ([], {"Copperwing.2025.1080p.WEB.H264-ONLY": 1}))

    def test_it_makes_do_with_fewer_connections_than_it_was_told(self):
        self.mock("news", server="news", limit=2)
        self.servers(connections="12")
        self.only()
        self.ready(self.ask_for("copperwing"))
        self.assertLessEqual(self.news_of()["most_open"], 2)
        self.assertEqual(self.blamed(), [])

    def test_a_password_that_is_not_good_any_more(self):
        self.usenet.set(seconds=30)
        self.only()
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.news_of()["articles"] > 2)
        self.mock("news", server="news", password="another", hang_up=1)
        self.assertEqual(self.eventually(lambda: self.problem(), wait=40)["cause"], "login")
        self.mock("clock", advance="1d")
        self.never(lambda: self.blamed(), wait=2)
        asked = self.news_of()["ever_open"]
        # An account is closed soon when somebody tries a wrong password again and again.
        time.sleep(3)
        self.assertLessEqual(self.news_of()["ever_open"], asked + 2)
        self.usenet.set(seconds=2)
        self.servers()
        self.ready(id)

    def test_a_block_that_is_used_up(self):
        self.mock("news", server="news", allowance=100_000)
        self.only()
        id = self.ask_for("copperwing")
        problem = self.eventually(lambda: self.problem(), wait=40)
        self.assertIn("used up", problem["said"])
        self.assertEqual(self.blamed(), [])
        self.mock("news", server="news", allowance=None)
        # The last of its connections may hear that it is used up while the clock moves, and then it waits from there on.
        self.eventually(lambda: self.problem() is None or not self.mock("clock", advance="1h"), wait=60, every=1, what="it to be asked again")
        self.ready(id)

    def test_one_that_lets_us_in_and_then_refuses_blames_no_upload(self):
        """It takes the password, and says each time it is asked for something that there is nothing more, or that it is not well."""
        for title, says, cause in (("copperwing", "502 Download limit reached", "offline"), ("slow-thunder", "400 Service temporarily unavailable", "offline"), ("two-moons", "503 Timeout, try again", "offline")):
            with self.subTest(says):
                self.mock("news", server="news", body=says)
                before = self.news_of()["ever_open"]
                id = self.ask_for(title)
                self.assertEqual(self.eventually(lambda: self.problem(), wait=40)["cause"], cause)
                self.never(lambda: self.blamed(), wait=3)
                self.assertIn(self.units(id)[""]["status"], ("fetching", "ordered"))
                # Each of its connections finds out, and after that one at a time.
                self.assertLessEqual(self.news_of()["ever_open"], before + 24)
                self.mock("news", server="news", body="none")
                self.eventually(lambda: self.problem() is None or not self.mock("clock", advance="5m"), wait=60, every=1, what="it to be well again")
                self.ready(id)
        self.assertEqual((self.blamed(), list(self.usenet.given().values())), ([], [1, 1, 1]))

    def test_one_upload_that_is_refused_holds_up_no_other(self):
        """It was the only one when that began, so for all that arrtery knew the server had nothing for anybody. Whoever asks for
        something else a minute later gets it, and after a restart it is no other."""
        bad = self.show("copperwing")
        self.mock("articles/" + bad["id"], refused="502 temporarily unavailable")
        id = self.ask_for("copperwing")
        for again, others in ((False, ("slow-thunder", "marrow-and-tin")), (True, ("two-moons",))):
            if again:
                self.server.restart()
            self.eventually(lambda: "accepts the sign-in but refuses downloads" in (self.problem() or {"said": ""})["said"], wait=60, what="it to be refused")
            self.assertIn("accepts the sign-in but refuses downloads", self.eventually(lambda: self.said(id)))
            self.mock("clock", advance="1m")
            for title in others:
                self.ready(self.ask_for(title), wait=60)
            self.assertIsNone(self.problem())
            self.assertIn(self.units(id)[""]["status"], ("fetching", "ordered"))
            self.assertEqual(self.blamed(), [])
        # The server comes round, and so does the film.
        self.mock("articles/" + bad["id"], refused="none")
        self.eventually(lambda: self.units(id)[""]["status"] == "here" or not self.mock("clock", advance="5m"), wait=60, every=1, what="the first one to come after all")

    def test_one_that_cannot_say_what_it_has_or_says_the_wrong_thing_is_sent_for_it(self):
        """Some old ones do not know the question, and some say that they lack what they have."""
        for title, says in (("copperwing", "500 Unknown command"), ("slow-thunder", "430 no such article")):
            with self.subTest(says):
                self.mock("news", server="news", stat=says)
                p = self.show(title)
                self.is_what_was_posted(self.ready(self.ask_for(title))["file"]["path"], p["id"])
        self.assertEqual((self.blamed(), list(self.usenet.given().values())), ([], [1, 1]))

    def test_a_number_of_gigabytes_is_kept_to(self):
        """What somebody bought, by our own count, which goes on after a restart."""
        self.servers(allowance="0.0001")
        self.only()
        id = self.ask_for("copperwing")
        self.eventually(lambda: self.problem(), wait=40, what="it to stop")
        sent = self.settles(lambda: self.news_of()["sent"], still=1, what="the last ones that were asked for")
        self.assertLess(sent, 150_000)
        self.server.restart(gently=True)
        time.sleep(2)
        self.assertEqual(self.news_of()["sent"], sent)
        self.servers(allowance="1")
        self.ready(id)

    def test_what_is_there_is_not_fetched_again_after_the_end(self):
        self.usenet.set(seconds=12)
        self.only()
        id = self.ask_for("copperwing")
        # Before that it would end while it asks the sites, and leave them alone for a while after a few times.
        self.eventually(lambda: self.units(id)[""]["status"] == "fetching" and self.news_of()["articles"], wait=30)
        for _ in range(4):
            before = self.news_of()["articles"]
            self.eventually(lambda: self.news_of()["articles"] >= before + 4 or self.units(id)[""]["status"] != "fetching", every=0.02)
            self.server.restart()
        self.usenet.set(seconds=1)
        self.ready(id)
        given = self.mock("news")["given"]["Copperwing.2025.1080p.WEB.H264-ONLY"]
        self.assertEqual(given["articles"], given["of"])
        self.assertLess(given["again"], given["of"], "of four ends each costs a few articles at most")

    def test_how_it_goes_is_told(self):
        """How fast and how long it takes, and what is done with it after that."""
        self.usenet.set(seconds=8)
        self.only()
        self.ask_for("copperwing")
        o = self.eventually(lambda: [o for o in self.downloads()["now"] if o["rate"] and o["left_s"] is not None], wait=30)[0]
        self.assertEqual((o["downloader"], o["said"], o["status"]), ("Usenet", "Downloading", "fetching"))
        self.assertAlmostEqual(o["left_s"] * o["rate"], o["bytes"] - o["got"], delta=o["bytes"] / 5)


class Forms(Ours):
    """What is wrong is said under its field, while somebody still sits at the form."""
    def tried(self, *more, **first):
        settings = self.usenet.settings(**first)
        for n, (server, own) in enumerate(more, 2):
            settings.update({"{}.{}".format(k, n): v for k, v in self.usenet.settings(server, **own).items() if k != "folder"})
        return self.api("POST", "/api/connections/try", {"part": "usenet", "settings": settings})

    def test_what_works_and_what_does_not(self):
        t = self.tried()
        self.assertEqual((t["ok"], t["said"], t["field"]), (True, "Connected", None))
        self.assertTrue(self.tried(("news2", {}))["ok"])
        for change, field in ((dict(password="wrong"), "password"), (dict(port="9"), "address"), (dict(folder="/nowhere/at/all"), "folder"), (dict(folder=self.films), "folder"), (dict(plain="false"), "address")):
            t = self.tried(**change)
            self.assertEqual((t["ok"], t["field"]), (False, field), (change, t))
            self.assertTrue(t["said"] and "wrong" not in t["said"], t)
        t = self.tried(("news2", {"password": "wrong"}))
        self.assertEqual((t["ok"], t["field"]), (False, "password.2"))

    def test_a_port_may_stand_behind_the_address(self):
        port = str(self.news_of()["port"])
        self.assertTrue(self.tried(address="127.0.0.1:" + port, port="")["ok"])
        settings = self.usenet.settings(port="99999")
        no = self.api("POST", "/api/connections/try", {"part": "usenet", "settings": settings}, status=400)
        self.assertEqual((no["error"]["field"], no["error"]["said"]), ("port", "A port is a number from 1 to 65535."))

    def test_that_all_connections_are_in_use_is_said(self):
        self.mock("news", server="news", limit=0)
        t = self.tried()
        self.assertTrue(t["ok"], t)
        self.assertIn("are in use", " ".join(t["hints"]))

    def test_a_site_or_a_web_page_is_no_news_server(self):
        t = self.tried(port=str(self.mock.port))
        self.assertEqual((t["ok"], t["field"]), (False, "address"), t)

    def test_somebody_who_is_connected_already_can_try_it_all_the_same(self):
        """The engine has all the connections there may be."""
        self.mock("news", server="news", limit=2)
        self.servers(connections="2")
        self.usenet.set(seconds=60)
        self.only()
        self.ask_for("copperwing")
        self.eventually(lambda: self.news_of()["open"] == 2)
        t = self.api("POST", "/api/connections/try", {"part": "usenet", "settings": self.usenet.settings(connections="2"), "id": self.ids["sabnzbd"]})
        self.assertTrue(t["ok"], t)


class MovingOver(Ours):
    """Somebody has SABnzbd and lets arrtery do it from now on."""
    kind = Sabnzbd
    seconds = 6

    def test_what_is_on_its_way_ends_where_it_is_and_the_next_comes_the_new_way(self):
        a, b = self.ask_for("copperwing"), self.ask_for("slow-thunder")
        self.eventually(lambda: len(self.usenet.queue()) == 2)
        ours = Ourselves(self)
        new = self.api("POST", "/api/connections", {"part": "usenet", "settings": ours.settings()})["id"]
        # The new one goes last until somebody says otherwise.
        self.usenet.set(seconds=1)
        self.ready(a)
        self.ready(b)
        self.ready(self.ask_for("marrow-and-tin"))
        self.assertEqual((len(self.usenet.given()), ours.given()), (3, {}))
        self.usenet.set(seconds=30)
        c = self.ask_for("two-moons")
        self.eventually(lambda: len(self.usenet.queue()) == 1)
        self.api("POST", "/api/connections/order", {"ids": [new, self.ids["sabnzbd"]]})
        ours.set(seconds=1)
        d = self.ask_for("button-museum")
        self.ready(d)
        self.assertEqual((len(self.usenet.given()), len(ours.given())), (4, 1), "it went the new way")
        self.assertEqual(self.units(c)[""]["status"], "fetching")
        self.usenet.set(seconds=1)
        self.ready(c)
        self.eventually(lambda: not self.usenet.history() and self.downloads()["now"] == [])
        # Nobody misses it, and nothing is fetched for the second time.
        self.api("DELETE", "/api/connections/{}".format(self.ids["sabnzbd"]))
        self.ready(self.ask_for("seven-umbrellas"))
        self.server.restart()
        self.eventually(lambda: not self.downloads()["now"])
        self.never(lambda: self.downloads()["now"], wait=2)
        self.assertEqual((len(self.usenet.given()), len(ours.given())), (4, 2))
        self.assertEqual({n for n in list(self.usenet.given().values()) + list(ours.given().values())}, {1})
        self.assertEqual(len(self.on_disk(self.films)), 6)

    def test_whoever_takes_it_away_too_soon_loses_nothing_but_time(self):
        self.usenet.set(seconds=600)
        a = self.ask_for("copperwing")
        self.eventually(lambda: self.units(a)[""]["status"] == "fetching")
        ours = Ourselves(self)
        self.api("POST", "/api/connections", {"part": "usenet", "settings": ours.settings()})
        self.api("DELETE", "/api/connections/{}".format(self.ids["sabnzbd"]))
        self.ready(a)
        self.assertEqual((list(ours.given().values()), self.blamed()), ([1], []))


    @unittest.skipUnless((WEB / "index.html").exists(), "the app is not built: ./dev build")
    def test_the_same_in_a_browser(self):
        self.api("POST", "/api/setup/step", {"at": "done"})
        self.usenet.set(seconds=600)
        self.mock("news", seconds=25)
        self.ask_for("copperwing")
        self.eventually(lambda: len(self.usenet.queue()) == 1)
        self.play("moving-over")
        self.assertEqual({c["part"] for c in self.api("GET", "/api/connections")["connections"] if c["role"] == "downloader"}, {"usenet"})
        self.assertEqual(len(self.on_disk(self.films)), 2)
        self.assertEqual(self.blamed(), [])
        self.no_strangers()


class Lost(Ours):
    def test_its_own_folder_is_lost_and_no_film_with_it(self):
        self.usenet.set(seconds=600)
        a = self.ask_for("copperwing")
        self.eventually(lambda: self.news_of()["open"] > 0)
        self.server.kill()
        shutil.rmtree(os.path.join(self.server.home, "parts", "usenet"))
        self.usenet.set(seconds=1)
        self.server.start()
        q = lambda: self.api("GET", "/api/questions")["questions"]
        self.eventually(lambda: self.units(a)[""]["status"] == "here" or q(), wait=40)
        if q():
            self.api("POST", "/api/questions/" + q()[0]["id"], {"removed": False})
        self.ready(a)
        self.assertEqual(self.blamed(), [])


del Fetching
if __name__ == "__main__":
    unittest.main()
