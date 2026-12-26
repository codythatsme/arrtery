"""The strings: time, trouble, and the record of what was asked."""
import base64
import http.client
import os
import pathlib
import re
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import urllib.request

from case import WorldCase
from world import control                # noqa: E402

WORLD = str(pathlib.Path(__file__).resolve().parents[2] / "tools" / "world")


class Ending(unittest.TestCase):
    def test_it_ends_quietly_while_people_hang_up_on_it(self):
        """Once in a while Python aborted here, and a Mac told its owner that Python quit unexpectedly."""
        with tempfile.TemporaryDirectory() as home, open(os.path.join(home, "said"), "w+") as said:
            p = subprocess.Popen([sys.executable, WORLD, "--port", "0", "--home", os.path.join(home, "world")], stdout=subprocess.PIPE, stderr=said, text=True)
            self.addCleanup(p.stdout.close)
            port = int(re.search(r":(\d+)/", p.stdout.readline())[1])
            until = time.monotonic() + 1

            def rude():
                while time.monotonic() < until:
                    try:
                        with socket.create_connection(("127.0.0.1", port), 1) as s:
                            s.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))   # hangs up with a bang
                            s.sendall(b"GET /world/ HTTP/1.1\r\nHost: world\r\n\r\n")
                    except OSError:
                        return
                    time.sleep(0.01)
            guests = [threading.Thread(target=rude) for _ in range(4)]
            for g in guests:
                g.start()
            time.sleep(0.6)
            p.terminate()
            self.assertEqual(p.wait(20), 0)
            for g in guests:
                g.join()
            said.seek(0)
            self.assertEqual(said.read(), "")


class Control(WorldCase):
    def tearDown(self):
        self.ask("/world/trouble", method="DELETE")

    def test_the_clock_is_also_a_file_for_the_server(self):
        def line():
            with open(os.path.join(self.home, "clock")) as f:
                return f.read()
        self.assertEqual(line(), "=1798135200.000\n")
        self.assertEqual(self.control("clock", advance="90m")["iso"], "2026-12-24T19:30:00Z")
        self.assertEqual(line(), "=1798140600.000\n")
        self.control("clock", run=True)
        self.assertRegex(line(), r"^[+-]\d+\.\d{3}\n$")
        self.assertAlmostEqual(time.time() + float(line()), self.control("clock")["now"], delta=1)
        self.control("clock", stop=True)
        self.control("clock", set="2026-12-24T18:00:00Z")
        self.assertEqual(line(), "=1798135200.000\n")

    def test_time_can_run_faster(self):
        self.control("clock", run=True)
        began, at = time.monotonic(), self.control("clock", pace=100)["now"]
        time.sleep(0.5)
        self.control("clock", pace=1)
        passed, real = self.control("clock")["now"] - at, time.monotonic() - began
        self.assertAlmostEqual(passed / real, 100, delta=40)
        time.sleep(0.2)
        self.assertLess(self.control("clock")["now"] - at - passed, 1)
        self.control("clock", stop=True)
        self.control("clock", set="2026-12-24T18:00:00Z")

    def test_somebody_who_takes_the_question_and_says_nothing(self):
        self.control("trouble", service="tvmaze", how="hang")
        with self.assertRaises(OSError):
            urllib.request.urlopen(self.world.base + "/at/api.tvmaze.com/shows/900001", timeout=0.3)
        self.ask("/world/trouble", method="DELETE")
        self.assertEqual(self.ask("/at/api.tvmaze.com/shows/900001").status, 200)

    def test_trouble_can_wait_and_be_picky(self):
        shows = lambda path="/shows/900001": self.ask("/at/api.tvmaze.com" + path).status
        self.control("trouble", service="tvmaze", how="error", after=2, only="episodes")
        self.assertEqual([shows(), shows("/shows/900001/episodes"), shows("/shows/900001/episodes"), shows("/shows/900001/episodes"), shows()], [200, 200, 200, 500, 200])

    def test_the_video_of_a_post(self):
        post = next(p for p in self.world.posts if p.name.startswith("The.Lighthouse.Accountant") and p.height == 1080)
        p, = self.control("posts/{}?video=1".format(post.id))
        video = base64.b64decode(p["video"])
        self.assertEqual((video, p["moviehash"]), (post.files()[0][1], self.world.hash(post)))
        self.assertNotIn("video", self.control("posts/" + post.id)[0])

    def test_many_plays_at_once(self):
        self.control("watched", who="imke", unit="slow-thunder", at="2026-10-01T20:00:00Z", times=3, every="2h")
        self.assertEqual([p["at"] for p in self.control("watched")], ["2026-10-01T20:00:00Z", "2026-10-01T22:00:00Z", "2026-10-02T00:00:00Z"])
        self.world.plex.library.past.clear()

    def test_every_kind_of_trouble(self):
        version = lambda: self.ask("/sabnzbd/api?mode=queue&output=json&apikey=pretend-sabnzbd-key")
        self.control("trouble", service="sabnzbd", how="error")
        self.assertEqual(version().status, 500)
        self.control("trouble", service="sabnzbd", how="refuse")
        self.assertEqual((version().status, version().text), (403, "API Key Incorrect"))
        self.control("trouble", service="sabnzbd", how="busy", seconds=30)
        self.assertEqual((version().status, version().headers["Retry-After"]), (429, "30"))
        self.control("trouble", service="sabnzbd", how="away")
        with self.assertRaises((ConnectionError, http.client.HTTPException, OSError)):
            version()
        self.control("trouble", service="sabnzbd", how="slow", seconds=0.3)
        began = time.monotonic()
        self.assertEqual(version().status, 200)
        self.assertGreater(time.monotonic() - began, 0.3)
        self.control("trouble", service="sabnzbd", how="fine")
        self.assertEqual(self.control("trouble"), {})

    def test_refusing_a_key_looks_like_each_service(self):
        self.control("trouble", service="all", how="refuse")
        for path, status in (("/newznab/api?t=search&apikey=pretend-newznab-key", 200), ("/plex/library/sections?X-Plex-Token=pretend-plex-token", 401), ("/at/api.themoviedb.org/3/configuration?api_key=pretend-tmdb-key", 401),
                             ("/jellyfin/System/Info?api_key=pretend-jellyfin-key", 401)):
            with self.subTest(path):
                self.assertEqual(self.ask(path).status, status)
        self.assertIn('code="100"', self.ask("/newznab/api?t=search&apikey=pretend-newznab-key").text)

    def test_trouble_can_pass_by_itself(self):
        self.control("trouble", service="tvmaze", how="error", times=2)
        self.assertEqual([self.ask("/tvmaze/shows/900001").status for _ in range(3)], [500, 500, 200])

    def test_everything_asked_is_remembered(self):
        self.ask("/world/requests", method="DELETE")
        self.ask("/hook/abc?x=1", b'{"hello": true}', Content_Type="application/json", X_Test="yes")
        self.ask("/at/somewhere.example/path")
        self.ask("/jellyfin/No/Such/Thing?ApiKey=pretend-jellyfin-key")
        asked = self.control("requests")
        self.assertEqual([(a["service"], a["path"], a["status"]) for a in asked], [("hook", "/abc", 200), ("stranger", "/path", 502), ("jellyfin", "/No/Such/Thing", 404)])
        self.assertEqual((asked[0]["query"], asked[0]["body"], asked[0]["headers"]["X-Test"], asked[1]["host"]), ({"x": "1"}, '{"hello": true}', "yes", "somewhere.example"))
        self.assertEqual(len(self.control("requests?unknown=1")), 2)
        self.assertEqual(len(self.control("requests?since={}".format(asked[1]["n"]))), 1)

    def test_a_chunked_body_is_understood(self):
        c = http.client.HTTPConnection("127.0.0.1", self.server.server_address[1])
        c.request("POST", "/hook/chunked", iter([b"one ", b"two"]), encode_chunked=True, headers={"Transfer-Encoding": "chunked"})
        self.assertEqual(c.getresponse().read(), b"ok\n")
        c.close()
        self.assertEqual(self.control("requests?path=chunked")[0]["body"], "one two")

    def test_it_never_writes_outside_its_own_folder(self):
        for path, ask in (("shelve", {"folder": os.path.dirname(self.home), "titles": ["copperwing"]}), ("library", {"films": "/"}), ("shelve", {"folder": self.home + "/../x", "titles": ["copperwing"]})):
            a = self.ask("/world/" + path, ask)
            self.assertEqual(a.status, 400)
            self.assertIn("is not inside", a.json["error"])

    def test_mistakes_are_explained(self):
        self.assertIn("nobody is called zoe", self.ask("/world/watching", {"who": "zoe", "unit": "copperwing"}).json["error"])
        self.assertIn("no unit", self.ask("/world/watching", {"who": "imke", "unit": "tidewater-office"}).json["error"])
        self.assertIn("a post can be dead", self.ask("/world/posts", {"title": "copperwing", "trouble": "sad"}).json["error"])
        self.assertIn("which posts?", self.ask("/world/posts", {"trouble": "dead"}).json["error"])
        self.assertEqual(self.ask("/world/nothing").status, 404)

    def test_a_post_of_your_own(self):
        made = self.control("posts/new", name="Copperwing.2025.PROPER.1080p.WEB.H264-TEST", title="copperwing", bytes=123456789, files=[{"name": "setup.exe", "text": "no film here"}])
        found = self.ask("/newznab/api?t=search&apikey=pretend-newznab-key&q=copperwing+proper").text
        self.assertIn('length="123456789"', found)
        self.assertEqual([n for n, _ in self.world.post(made["id"]).files()], ["setup.exe"])

    def test_the_world_is_as_big_as_promised(self):
        c = self.world.catalogue
        self.assertEqual((len(c.films), len(c.shows)), (63, 18))
        self.assertGreater(len(self.world.posts), 1000)
        self.assertEqual(len({p.id for p in self.world.posts}), len(self.world.posts))


class AsAProgram(unittest.TestCase):
    def test_it_says_where_it_is_answers_and_leaves_nothing_behind(self):
        world = os.path.join(os.path.dirname(__file__), "..", "..", "tools", "world")
        p = subprocess.Popen([sys.executable, world, "--port", "0", "--lively"], stdout=subprocess.PIPE, text=True)
        try:
            address = p.stdout.readline().split()[1]
            base = address[:-len("/world")]
            ask = lambda *a: subprocess.run([sys.executable, world, "ask"] + list(a), env=dict(os.environ, ARRTERY_WORLD=base), capture_output=True, text=True)
            home = [l for l in ask("").stdout.splitlines() if '"home"' in l][0].split('"')[3]
            self.assertTrue(os.path.isdir(home))
            self.assertIn('"plex-1"', ask("watching").stdout)
            self.assertIn('"dead"', ask("posts", "title=copperwing", "trouble=dead").stdout)
            wrong = ask("clock", "advance=soon")
            self.assertEqual(wrong.returncode, 1)
            self.assertIn("error", wrong.stderr)
        finally:
            p.terminate()
            p.wait(10)
            p.stdout.close()
        self.assertFalse(os.path.exists(home))

    def test_a_server_that_is_only_just_starting_is_one(self):
        """Whoever starts a script has one program after the other under its number, and for a moment none that has a name."""
        with tempfile.TemporaryDirectory() as folder:
            os.symlink("/bin/sleep", os.path.join(folder, "arrtery"))
            slow = subprocess.Popen(["/bin/sh", "-c", 'sleep 0.2; exec "$IT" 20'], env={"IT": os.path.join(folder, "arrtery"), "PATH": "/bin:/usr/bin"})
            other = subprocess.Popen(["/bin/sleep", "20"])
            try:
                self.assertEqual((control.is_ours(slow.pid), control.is_ours(other.pid)), (True, False))
            finally:
                for p in (slow, other):
                    p.kill()
                    p.wait()

    def test_a_killed_one_is_cleared_away_by_the_next(self):
        world = os.path.join(os.path.dirname(__file__), "..", "..", "tools", "world")
        def begin():
            p = subprocess.Popen([sys.executable, world, "--port", "0"], stdout=subprocess.PIPE, text=True)
            self.addCleanup(p.stdout.close)
            self.addCleanup(p.wait, 10)
            self.addCleanup(p.terminate)
            p.stdout.readline()
            return p, [f for f in os.listdir(tempfile.gettempdir()) if f.startswith("arrtery-world-{}-".format(p.pid))]
        first, folder = begin()
        self.assertEqual(len(folder), 1)
        other, others = begin()
        first.kill()
        first.wait(10)
        begin()
        left = os.listdir(tempfile.gettempdir())
        self.assertNotIn(folder[0], left)
        self.assertIn(others[0], left, "one that is still running keeps its own")


if __name__ == "__main__":
    unittest.main()
