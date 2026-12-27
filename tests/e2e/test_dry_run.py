"""arrtery beside other programs that look after the same library, when it is told to only look. Everything it changes on a disk is
recorded, tried or done, and everything it asks anybody. It says what it would do, and does none of it."""
import json
import os
import sqlite3
import time
import unittest

from clients import Ourselves
from test_fetching import Fetching
from test_recognition import Library

NOTHING_BEGINS = {"only": False, "fixed": False, "begins": None, "subtitles": False, "shut": None}


def only_asks(r):
    """Whether a request leaves everything over there as it is. What this does not know counts as a change."""
    service, method, path, body = r["service"], r["method"], r["path"], r["body"] or ""
    q = dict(r["query"])
    if service.startswith(("newznab", "torznab")):
        return q.get("t") in ("caps", "search", "tvsearch", "movie")
    if service == "sabnzbd":
        said = dict(p.split("=", 1) for p in body.split("&") if "=" in p)
        return said.get("mode") in ("queue", "history", "warnings", "get_cats", "get_config", "version", "translate") and "name" not in said
    if service == "qbittorrent":
        return method == "GET" or path.endswith("/auth/login")
    if service == "transmission":
        return json.loads(body)["method"].replace("-", "_") in ("torrent_get", "session_get", "free_space")
    if service == "opensubtitles":
        return method == "GET" and "/subtitles" in path or path.endswith(("/login", "/infos/user"))
    if service == "plextv":
        return method == "GET" or path.endswith(("/pins", "/api"))
    return service in ("tmdb", "tvmaze", "plex", "jellyfin", "github", "pictures", "posters") and method == "GET" and "refresh" not in path


class Watched(Library):
    """A library that was there before, a recorder, and an arrtery that has not been told where anything is."""
    starts = False
    env = {}
    films_there, shows_there = ("slow-thunder", "gravelmouth", "two-moons"), ("kettle-and-co", "glass-parish-2021")
    connect, named, ask_for, one, units, ready, downloads, news, FORMS = (Fetching.__dict__[k] for k in ("connect", "named", "ask_for", "one", "units", "ready", "downloads", "news", "FORMS"))
    kind = None

    def setUp(self):
        super(Library, self).setUp()
        self.usenet = (self.kind or __import__("clients").client)(self)
        self.usenet.set(seconds=1)
        self.mock("shelve", folder=self.films, titles=list(self.films_there), kind="film")
        self.mock("shelve", folder=self.tv, titles=list(self.shows_there), kind="show")
        self.mock("library", films=self.films, tv=self.tv)
        # Something half done by somebody else, an empty folder, and subtitles that belong to no video.
        self.put(self.films, "Slow Thunder (2013)/.Slow Thunder.partial~", 5)
        self.put(self.films, "nothing in here/x", 1)
        os.remove(os.path.join(self.films, "nothing in here", "x"))
        self.put(self.tv, "Loose/Loose.S01E01.nl.srt", 40)
        self.ids = {}
        self.server.env.update(self.env)
        self.server.is_watched()
        self.server.start()
        self.owner()
        self.films_known()
        self.since = 0

    def picture(self):
        """Every file and folder of the library and of the downloaders, and everything about each that a change would show in."""
        out = {}
        for top in (self.films, self.tv, os.path.join(self.mock.home, "downloads")):
            for d, folders, files in os.walk(top):
                for path in [d] + [os.path.join(d, f) for f in files + [x for x in folders if os.path.islink(os.path.join(d, x))]]:
                    s = os.lstat(path)
                    out[path] = (s.st_size, s.st_ino, s.st_mode, s.st_nlink, s.st_mtime_ns, s.st_ctime_ns)
        return out

    def acted(self, since=0):
        """The requests that changed something anywhere."""
        return ["{} {} {} {}".format(r["service"], r["method"], r["path"], (r["body"] or "")[:200]) for r in self.mock("requests?since={}".format(since)) if not only_asks(r)]

    def only(self, on):
        return self.api("PUT", "/api/dry-run", {"only": on})

    def everything(self):
        """Folders, and one of each kind of thing that can be connected."""
        self.choose()
        w = self.mock
        for s in ("newznab", "torznab", "sabnzbd", "qbittorrent"):
            self.ids[s] = self.connect(self.FORMS.get(s, (s,))[0], s)
        tried = self.api("POST", "/api/connections/try", {"part": "webhook", "settings": {"address": w.address + "/hook/phone", "kind": "other"}})
        self.assertTrue(tried["ok"])
        if self.api("GET", "/api/dry-run")["only"]:
            self.assertIn("no test message sent", " ".join(tried["hints"]))
        for part, settings in (("webhook", {"address": w.address + "/hook/phone", "kind": "other"}), ("jellyfin", {k: w.key("jellyfin")[k] for k in ("address", "key")}), ("plex", {k: w.key("plex")[k] for k in ("address", "token")}),
                               ("opensubtitles", {k: w.key("opensubtitles")[k] for k in ("name", "password")}), ("plex.watchlist", {"token": w.key("plex")["token"]})):
            self.ids[part] = self.api("POST", "/api/connections", {"part": part, "settings": settings})["id"]
        self.api("PUT", "/api/languages", {"subtitles": ["en", "nl"], "sound": None})
        self.api("PUT", "/api/advanced", {"avoid": [], "prefer": [], "most_gb_per_hour": None, "replace_by_itself": True})

    def would(self, id, which=""):
        """What it says it would have done for this one."""
        return self.eventually(lambda: (lambda s: "Would download with" in (s or "") and s)(self.units(id)[which]["said"]), wait=60, what="a word about what it would do")


class DryRuning(Watched):
    def test_saved_dry_run_protects_the_library_from_startup(self):
        self.server.stop()
        db = os.path.join(self.server.home, "arrtery.db")
        # Seed the setting independently of the API. Renaming both reader and writer would pass a round trip.
        with sqlite3.connect(db) as c:
            c.execute("INSERT INTO setting(name, value) VALUES ('only look', 'yes')")
        self.server.start()
        self.assertIs(self.api("GET", "/api/state")["dry_run"], True)
        self.choose()
        self.settled()
        self.assertEqual(self.server.changed(), [])
        self.assertEqual(self.acted(), [])
        self.only(False)
        self.server.restart(gently=True)
        self.assertIs(self.api("GET", "/api/state")["dry_run"], False)
        self.eventually(lambda: os.path.exists(os.path.join(self.films, ".arrtery-folder")), what="writes to resume")

    def test_nothing_is_changed_anywhere_and_it_is_said_what_would_be(self):
        self.assertEqual(self.api("GET", "/api/dry-run"), NOTHING_BEGINS)
        self.assertEqual(self.only(True), {"only": True, "fixed": False, "begins": None, "subtitles": False, "shut": None})
        self.assertIs(self.api("GET", "/api/state")["dry_run"], True)
        before = self.picture()
        self.everything()
        self.settled()
        self.assertEqual(self.title("Slow Thunder")["status"], "here")
        film, show = self.ask_for("copperwing"), self.ask_for("sable-junction", monitor="season", season=1)
        self.mock("watchlist", who="rowan", title="marrow-and-tin")
        said = self.would(film)
        self.assertRegex(said, r"^Would download with SABnzbd: “Copperwing\.2025\..*”, \d.* GB$")
        self.would(show, "1x01")
        self.eventually(lambda: self.title("Marrow & Tin"), wait=40, what="the watchlist to be read")
        # It is in the news once, however often it was worked out.
        for _ in range(3):
            self.mock("clock", advance="7h")
            time.sleep(2)
        self.assertEqual(self.news().count(said), 1, self.news())
        self.assertEqual(self.downloads()["now"], [])
        # Every button that would do something says why it does not.
        unit = self.units(film)[""]["id"]
        offers = self.eventually(lambda: self.api("GET", "/api/units/{}/offers".format(unit))["offers"])
        slow = self.title("Slow Thunder")
        for method, path, body in (("POST", "/api/downloads", {"unit": unit, "offer": offers[0]["id"]}), ("POST", "/api/units/{}/another".format(slow["unit"]["id"]), {}), ("DELETE", "/api/titles/{}?files=delete".format(slow["id"]), None),
                                   ("POST", "/api/units/{}/subtitles".format(slow["unit"]["id"]), {"do": "search"}), ("POST", "/api/browse", {"path": self.films, "names": ["more"]})):
            a = self.api.ask(method, path, body)
            self.assertEqual((a.status, a.json["error"]["code"]), (409, "dry_run"), "{} {} {}".format(method, path, a))
        # What it knows is still its own to copy, and it does so where it lives.
        self.assertTrue(self.api("POST", "/api/backups")["backups"])
        # A restart does not make it forget.
        self.server.restart(gently=True)
        self.assertIs(self.api("GET", "/api/dry-run")["only"], True)
        self.mock("clock", advance="26h")
        time.sleep(4)
        self.assertEqual(self.acted(), [])
        self.assertEqual(self.server.changed(), [])
        self.assertEqual(self.picture(), before)
        for c in self.api("GET", "/api/health")["connections"]:
            self.assertIsNone(c["problem"], c)
        # The switch says what begins when it is turned, and then that begins.
        begins = self.api("GET", "/api/dry-run")["begins"]
        self.assertRegex(begins, r"^\d+ films? and \d+ episodes?, about .*B · \d+ subtitle files, about .* · automatic upgrades$")
        self.assertEqual(self.only(False), NOTHING_BEGINS)
        self.ready(film)
        self.ready(self.title("Marrow & Tin")["id"])
        self.ready(show, "1x01")
        self.eventually(lambda: all(os.path.exists(os.path.join(f, ".arrtery-folder")) for f in (self.films, self.tv)), what="the files by which it knows the folders")
        self.assertTrue(self.acted())
        self.assertTrue(self.server.changed())
        # What was there is as it was.
        after = self.picture()
        self.assertEqual({p: v for p, v in after.items() if p in before and os.path.isfile(p)}, {p: v for p, v in before.items() if os.path.isfile(p)})

    def test_what_it_says_of_a_show_in_a_week_is_what_it_then_does(self):
        """Episodes are looked for each at its own time. Worked out one by one there is no season left that a pack would be good for."""
        self.only(True)
        self.choose()
        for s in ("newznab", "sabnzbd"):
            self.ids[s] = self.connect(s, s)
        show, film = self.ask_for("sable-junction"), self.ask_for("copperwing")

        def said():
            return {k: u["said"] for k, u in self.units(show).items() if u["status"] == "wanted"}

        def lines():
            return [n["said"] for n in self.api("GET", "/api/news")["news"] if "Would download" in n["said"]]
        first = self.eventually(lambda: (lambda s: len(s) == 30 and all("Would download with" in (x or "") for x in s.values()) and s)(said()), wait=60, what="a word about each episode")
        copies = {x.split("“")[1].split("”")[0] for x in first.values()}
        self.assertEqual(len(copies), 3, copies)
        self.would(film)
        for _ in range(28):
            self.mock("clock", advance="6h")
            time.sleep(0.4)
        self.assertEqual(said(), first)
        self.assertEqual({u["next_try"] for u in self.units(show).values() if u["status"] == "wanted"}, {None})
        self.assertEqual(len(lines()), 2, lines())
        self.assertRegex(next(x for x in lines() if "Sable" in x), r"^Would download 3 copies of Sable Junction, \d.* GB in all$")
        # Another choice is worked out anew, and takes the place of what was said.
        self.api("PUT", "/api/quality", {"tv": {"resolution": "720p", "size": "standard"}, "films": {"resolution": "1080p", "size": "standard"}})
        self.eventually(lambda: said() != first and all("Would download with" in (x or "") for x in said().values()), wait=60, what="other copies")
        self.api("PUT", "/api/quality", {"tv": {"resolution": "1080p", "size": "standard"}, "films": {"resolution": "1080p", "size": "standard"}})
        self.eventually(lambda: said() == first, wait=60, what="the same copies again")
        self.assertEqual(len(lines()), 2, lines())
        self.only(False)

        def ordered():
            with sqlite3.connect("file:{}?mode=ro".format(os.path.join(self.server.home, "arrtery.db")), uri=True, timeout=5) as db:
                return {post for post, in db.execute("SELECT post FROM download WHERE title = ?", (show,))}
        self.ready(show, "3x01")
        self.assertEqual(ordered(), copies)

    def test_a_folder_it_may_not_write_in_is_no_trouble_until_it_is_to_do_more(self):
        self.only(True)
        self.mock("shelve", folder=self.films, titles=["slow-thunder"])
        os.chmod(self.films, 0o555)
        self.addCleanup(os.chmod, self.films, 0o755)
        if os.access(self.films, os.W_OK):
            return                          # nothing is shut to root
        self.choose()
        self.settled()
        def said():
            """Every place where somebody would read of it."""
            page = self.api.ask("GET", "/plain")
            health = self.api("GET", "/api/health")
            return [self.api("GET", "/api/folders")["films"]["said"], next(r["problem"] for r in health["roots"] if r["id"] == "films"), "permission to write" in page.body.decode() or None]
        self.assertIs(self.api("GET", "/api/folders")["films"]["writable"], False)
        self.assertEqual(said(), [None, None, None])
        # Before they let it do more they hear of it there.
        shut = self.api("GET", "/api/dry-run")["shut"]
        self.assertEqual(shut, self.films)
        # From then on it is trouble, as it always was.
        self.assertIsNone(self.only(False)["shut"])
        self.eventually(lambda: all(said()), wait=20, what="somebody to be told")
        self.only(True)
        self.eventually(lambda: said() == [None, None, None], wait=20, what="nobody to be told")

    def texts(self):
        return [p for p in self.picture() if p.endswith(".srt")]

    def test_what_is_here_gets_subtitles_only_when_somebody_has_read_that(self):
        """Nothing was asked for, so subtitles are all that begins. Whoever does not request them for years of videos says so there."""
        self.only(True)
        self.everything()
        self.api("PUT", "/api/advanced", {"avoid": [], "prefer": [], "most_gb_per_hour": None, "replace_by_itself": False})
        self.settled()
        had = self.texts()
        videos = len([p for p in self.picture() if p.endswith((".mkv", ".mp4", ".avi"))])
        looking = self.eventually(lambda: (lambda s: s["begins"] and "not checked yet" not in s["begins"] and s)(self.api("GET", "/api/dry-run")), wait=90, what="every video to be looked into")
        self.assertRegex(looking["begins"], r"^\d+ subtitle files, about ")
        self.assertIs(looking["subtitles"], True)
        self.assertEqual(self.api("PUT", "/api/dry-run", {"only": False, "only_new": True}), NOTHING_BEGINS)
        self.assertIs(self.api("GET", "/api/languages")["only_new"], True)
        # What comes from now on has them, and that is some time in which the others would have got theirs.
        film = self.ask_for("copperwing")
        self.ready(film)
        self.eventually(lambda: [p for p in self.texts() if "Copperwing" in p], wait=60, what="subtitles for the new one")
        self.mock("clock", advance="7h")
        time.sleep(3)
        self.assertEqual([p for p in self.texts() if "Copperwing" not in p], had)

    def test_it_stops_in_the_middle_of_everything(self):
        self.only(False)
        self.everything()
        self.settled()
        self.usenet.set(seconds=5)
        self.server.inject("apart", "slow 4000")      # what is there has to be copied, and that takes a while
        film, other = self.ask_for("copperwing"), self.ask_for("moth-department", monitor="season", season=1)
        self.eventually(lambda: any(o["status"] == "filing" for o in self.downloads()["now"]) and self.downloads()["now"], wait=60, what="something to be copied")
        self.only(True)
        # Whoever was in the middle of something lets go of it.
        self.settles(lambda: (len(self.acted()), len(self.server.changed())), still=4, what="everybody to let go")
        since, seen, before = self.mock.asked()[-1]["n"], len(self.server.changed()), self.picture()
        self.usenet.set(seconds=1)
        self.mock("clock", advance="3h")
        time.sleep(4)
        self.assertEqual(self.acted(since), [])
        self.assertEqual(self.server.changed()[seen:], [])
        mine = {p: v for p, v in self.picture().items() if "/downloads" not in p}      # the downloader goes on by itself
        self.assertEqual(mine, {p: v for p, v in before.items() if "/downloads" not in p})
        for o in self.downloads()["now"]:
            self.assertEqual(o["problem"]["said"], "Dry run")
            self.assertEqual(self.api.ask("DELETE", "/api/downloads/{}".format(o["id"])).json["error"]["code"], "dry_run")
        self.server.inject()
        self.only(False)
        self.ready(film)
        self.ready(other, "1x01")


class StartedSo(Watched):
    """With --only-look, and with arrtery's own way to Usenet."""
    kind = Ourselves
    env = {"ARRTERY_ONLY_LOOK": "true"}

    def test_no_page_can_change_it(self):
        self.assertEqual(self.api("GET", "/api/dry-run"), {"only": True, "fixed": True, "begins": None, "subtitles": False, "shut": None})
        self.usenet.settings()          # the owner has made a folder for what comes
        before = self.picture()
        self.everything()
        self.settled()
        a = self.api.ask("PUT", "/api/dry-run", {"only": False})
        self.assertEqual((a.status, a.json["error"]["code"]), (409, "fixed"))
        self.assertIn("Would download with Usenet", self.would(self.ask_for("copperwing")))
        time.sleep(3)
        self.assertEqual((self.acted(), self.server.changed()), ([], []))
        self.assertEqual(self.picture(), before)
        self.assertIn("Dry run, set by --only-look", self.server.tail(400))
        # Started without it, it does what it was made for.
        self.server.stop()
        del self.server.env["ARRTERY_ONLY_LOOK"]
        self.server.start()
        self.assertEqual(self.api("GET", "/api/dry-run"), NOTHING_BEGINS)
        self.ready(self.title("Copperwing")["id"])


class LeftBehind(Watched):
    """arrtery's own way to Usenet is taken away while it only looks, in the middle of a film."""
    kind = Ourselves

    def left(self):
        return [os.path.join(d, f) for d, _, files in os.walk(self.usenet.folder) for f in files]

    def test_what_was_half_fetched_goes_when_arrtery_may_do_so_again(self):
        self.usenet.set(seconds=600)
        self.choose()
        self.ids["newznab"] = self.connect("newznab", "newznab")
        for again in (False, True):
            id = self.api("POST", "/api/connections", {"part": self.usenet.part, "settings": self.usenet.settings()})["id"]
            self.ask_for("copperwing" if again else "marrow-and-tin")
            self.eventually(lambda: any(f.endswith(".arrtery-folder") for f in self.left()) and len(self.left()) > 1, wait=60, what="something of it to come")
            self.only(True)
            self.api("DELETE", "/api/connections/{}".format(id))
            time.sleep(4)
            self.assertGreater(len(self.left()), 1, "while it only looks nothing is deleted")
            # A restart does not make it forget that there is something to clear away.
            if again:
                self.server.restart()
                time.sleep(2)
                self.assertGreater(len(self.left()), 1)
            self.only(False)
            self.eventually(lambda: self.left() == [], what="the folder to be empty")
            self.assertTrue(os.path.isdir(self.usenet.folder), "it is the owner's")


if __name__ == "__main__":
    unittest.main()
