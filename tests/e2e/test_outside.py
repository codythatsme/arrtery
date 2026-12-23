"""The way of everything arrtery will do with somebody outside: a task asks, the answer is written down, open pages hear.

A development build has two addresses for this: see server/app/bench.blood.
"""
import os
import pathlib
import shutil
import subprocess
import sys
import threading
import time
import unittest

from harness import E2E, call

SHOW = "https://api.tvmaze.com/singlesearch/shows?q=tidewater"


class Outside(E2E):
    def ask(self, url):
        self.api("POST", "/dev/ask", {"url": url})
        return self.eventually(lambda: (lambda a: a if a and a["url"] == url else None)(self.api("GET", "/dev/asked")), what="the answer")

    def test_an_answer_is_written_down_and_open_pages_hear_of_it(self):
        events, heard = self.api.events(wait=15), []
        threading.Thread(target=lambda: heard.append(next(events)), daemon=True).start()
        # Nothing says when the line is open, so ask until something comes through it.
        self.eventually(lambda: self.ask(SHOW) and heard, what="an event")
        self.assertEqual(heard, [("changed", {"what": ["dev"]})])
        a = self.api("GET", "/dev/asked")
        self.assertEqual((a["status"], a["said"]), (200, ""))
        self.assertTrue(self.world.asked("tvmaze"))
        self.no_strangers()

    def test_somebody_who_does_not_answer_is_a_snag_in_words(self):
        self.world("trouble", service="tvmaze", how="away")
        a = self.ask(SHOW)
        self.assertEqual(a["status"], 0)
        self.assertTrue(a["said"])

    def test_a_development_build_stays_on_this_machine(self):
        a = self.ask("http://192.0.2.10/")
        self.assertEqual(a["status"], 0)
        self.assertIn("this machine", a["said"])

    def test_being_killed_forgets_nothing(self):
        before = self.ask(SHOW)
        self.server.restart()
        self.assertEqual(self.api("GET", "/dev/asked"), before)

    def test_the_world_decides_what_time_it_is(self):
        self.world("clock", set="2027-03-01T12:00:00Z")
        self.world("clock", stop=1)
        at = self.ask(SHOW)["at"]
        self.assertLess(abs(at - 1803902400), 60)

    def test_rubbish_is_a_400_and_not_the_end(self):
        for body in (b"{", b"[]", b'{"url": 7}', b"\xff\xfe", b"", b"[" * 100000):
            with self.subTest(body[:9]):
                a = call(self.server.port, "POST", "/dev/ask", body, {"X-Arrtery": "1", "Content-Type": "application/json"})
                self.assertEqual(a.status, 400, a)
        self.assertTrue(self.server.alive())

    def test_it_stops_while_somebody_keeps_it_waiting(self):
        self.world("trouble", service="tvmaze", how="slow", seconds=60)
        self.api("POST", "/dev/ask", {"url": SHOW})
        self.eventually(lambda: self.world.asked("tvmaze"), what="the question to be on its way")
        began = time.monotonic()
        self.server.stop()
        self.assertLess(time.monotonic() - began, 8)
        self.assertEqual(self.server.running.process.returncode, 0)


class NamesTakeForEver(E2E):
    """The internet is down, or the router's name server is: looking up a name takes longer than anybody waits."""
    starts = False

    def setUp(self):
        super().setUp()
        lib = os.path.join(self.folder, "slow_names.so")
        # The server is built with clang, so there is one.
        subprocess.run([shutil.which("clang") or "cc", "-shared", "-fPIC", "-D_GNU_SOURCE", "-o", lib, str(pathlib.Path(__file__).with_name("slow_names.c")), *([] if sys.platform == "darwin" else ["-ldl"])], check=True)
        self.server.env["DYLD_INSERT_LIBRARIES" if sys.platform == "darwin" else "LD_PRELOAD"] = lib
        self.server.start()

    def test_it_stops_all_the_same(self):
        self.api("POST", "/dev/ask", {"url": "http://slow-name.example/"})
        time.sleep(0.5)
        began = time.monotonic()
        self.server.stop()
        self.assertLess(time.monotonic() - began, 8)

    def test_a_question_ends_when_it_should(self):
        began = time.monotonic()
        self.api("POST", "/dev/ask", {"url": "http://slow-name.example/", "wait_ms": 1000})
        a = self.eventually(lambda: self.api("GET", "/dev/asked"), wait=30)
        self.assertLess(time.monotonic() - began, 6)
        self.assertEqual((a["status"], a["said"]), (0, "slow-name.example took longer than a second."))


class BehindAProxy(E2E):
    """What the environment says of a proxy is for others. It would hide from arrtery who it is really talking to."""
    starts = False

    def test_no_proxy_is_used(self):
        for name in ("http_proxy", "https_proxy", "all_proxy", "HTTPS_PROXY", "ALL_PROXY"):
            self.server.env[name] = "http://127.0.0.1:9"
        self.server.env.pop("no_proxy", None)
        self.server.start()
        self.api("POST", "/dev/ask", {"url": SHOW})
        self.assertEqual(self.eventually(lambda: self.api("GET", "/dev/asked"))["status"], 200)


if __name__ == "__main__":
    unittest.main()
