"""The harness, proved on a stand-in for the server. If these fail, do not trust the others."""
import io
import os
import pathlib
import subprocess
import sys
import time
import unittest

import harness
from harness import E2E, KEPT, Client, call, with_real

STAND_IN = str(pathlib.Path(__file__).with_name("stand_in.py"))


class OnAStandIn(E2E):
    def setUp(self):
        self._real, harness.BIN = harness.BIN, STAND_IN
        self.addCleanup(setattr, harness, "BIN", self._real)
        super().setUp()

    def test_signing_in_and_out(self):
        self.assertEqual(self.api("GET", "/api/state")["setup"], "owner")
        self.api("GET", "/api/clock", status=401)
        self.owner()
        self.assertTrue(self.api("GET", "/api/state")["signed_in"])
        other = Client(self.server)
        self.assertFalse(other("GET", "/api/state")["signed_in"])
        other("POST", "/api/session", {"name": "rowan", "password": "guess"}, status=401)
        other("POST", "/api/session", {"name": "rowan", "password": "correct horse battery"})
        self.assertTrue(other("GET", "/api/state")["signed_in"])
        other("DELETE", "/api/session")
        self.assertFalse(other("GET", "/api/state")["signed_in"])

    def test_a_change_without_the_header_is_refused(self):
        a = self.api.ask("POST", "/api/setup/owner", {"name": "x", "password": "y"}, headers={"X-Arrtery": None})
        self.assertEqual((a.status, a.json["error"]["code"]), (403, "no_header"))

    def test_an_unexpected_answer_fails_in_the_servers_own_words(self):
        with self.assertRaisesRegex(AssertionError, "GET /api/clock answered 401.*Please sign in"):
            self.api("GET", "/api/clock")

    def test_the_server_lives_in_the_mock_servers_time(self):
        self.owner()
        self.mock("clock", set="2030-01-01T00:00:00Z")
        self.assertAlmostEqual(self.api("GET", "/api/clock")["now"], 1893456000, delta=5)
        self.mock("clock", stop=True)
        self.mock("clock", set="2031-01-01T00:00:00Z")
        self.assertEqual(self.api("GET", "/api/clock")["now"], 1924992000)

    def test_what_was_put_into_an_example_stays_as_it_is(self):
        """A question is called by twenty digits, and one time in three hundred they have the number of an episode in them."""
        real = {"e38-f5120": "e3-f1884121559755799050", "1215": "1", "/units/1215/": "/units/7/"}
        self.assertEqual(with_real("/api/questions/e38-f5120", real), "/api/questions/e3-f1884121559755799050")
        self.assertEqual(with_real('/units/1215/ {"units": [1215]}', real), '/units/7/ {"units": [1]}')

    def test_a_restart_keeps_the_folder_and_the_port(self):
        self.owner()
        first = self.server.running.pid
        self.server.restart()
        self.server.restart(gently=True)
        self.assertNotEqual(first, self.server.running.pid)
        self.assertTrue(self.api("GET", "/api/state")["signed_in"])

    def test_dying_at_a_chosen_request(self):
        for when, heard in (("before", False), ("after", True), ("sent", True)):
            with self.subTest(when):
                asked = len(self.mock.asked("sabnzbd"))
                self.server.die_when("sabnzbd", "mode=queue", when, skip=1)
                self.server.wait_dead()
                last = self.mock.asked("sabnzbd")[-1]
                self.assertEqual(last["status"], 200 if heard else 0)
                self.assertGreaterEqual(len(self.mock.asked("sabnzbd")), asked + 1)
                self.server.restart()

    def test_only_arrtery_can_be_caught(self):
        with self.assertRaisesRegex(AssertionError, "is not arrtery"):
            self.mock("snare", pid=1, service="sabnzbd")

    def test_a_crash_is_noticed(self):
        self.owner()
        with self.assertRaises((OSError, harness.http.client.HTTPException)):
            self.api("GET", "/api/crash")
        self.server.wait_dead(5)
        self.assertFalse(self.server.alive())

    def test_events(self):
        self.owner()
        self.assertEqual(list(self.api.events()), [("changed", {"what": ["downloads", "title:{}".format(n)]}) for n in range(3)])

    def test_waiting(self):
        began, n = time.monotonic(), iter(range(100))
        self.assertEqual(self.eventually(lambda: [None, 0, 7][min(next(n), 2)], every=0.01), 7)
        self.assertLess(time.monotonic() - began, 2)
        with self.assertRaisesRegex(AssertionError, "not within 0.05 seconds: tea. Last seen: 0"):
            self.eventually(lambda: 0, wait=0.05, every=0.01, what="tea")
        with self.assertRaisesRegex(AssertionError, "Last seen: KeyError"):     # an error on the way is not the end
            self.eventually(lambda: {}["tea"], wait=0.05, every=0.01)
        self.never(lambda: False, wait=0.05)
        with self.assertRaises(AssertionError):
            self.never(lambda: True, wait=0.05)

    def test_strangers_are_noticed(self):
        self.no_strangers()
        call(self.mock.port, "GET", "/at/tracker.example/hello")
        with self.assertRaisesRegex(AssertionError, "tracker.example/hello"):
            self.no_strangers()


class LeavesNothing(unittest.TestCase):
    """What happens when a test, or the server, goes wrong."""
    def run_one(self, body, binary=STAND_IN, **more):
        case = type("Inner", (E2E,), dict({"test_it": body, "__module__": "inner"}, **more))
        seen = {}
        real, harness.BIN = harness.BIN, binary
        keep = E2E._keep

        def remember(this):
            seen.update(folder=this.folder, pids=[this.mock.running.pid] + ([this.server.running.pid] if this.server.running else []))
            keep(this)
        E2E._keep = remember
        out = io.StringIO()
        try:
            result = unittest.TextTestRunner(stream=out, buffer=True).run(unittest.defaultTestLoader.loadTestsFromTestCase(case))
        finally:
            harness.BIN, E2E._keep = real, keep
        return result, seen, out.getvalue()

    def gone(self, seen):
        self.assertFalse(os.path.exists(seen["folder"]))
        for pid in seen["pids"]:
            self.assertEqual(subprocess.run(["ps", "-p", str(pid), "-o", "stat="], capture_output=True, text=True).stdout.strip().replace("Z", ""), "")

    def test_a_good_test_leaves_nothing(self):
        result, seen, _ = self.run_one(lambda self: None)
        self.assertTrue(result.wasSuccessful())
        self.gone(seen)

    def test_a_bad_test_leaves_only_the_evidence(self):
        result, seen, _ = self.run_one(lambda self: self.fail("on purpose"))
        self.assertEqual(len(result.failures), 1)
        self.gone(seen)
        there = KEPT / "Inner.test_it"
        self.assertEqual({p.name for p in there.iterdir()}, {"requests.json", "server.log", "mock.log"})
        harness.shutil.rmtree(there)

    def test_a_server_that_does_not_start_says_what_it_said(self):
        folder = harness.tempfile.mkdtemp(prefix="arrtery-harness-")
        self.addCleanup(harness.shutil.rmtree, folder)
        broken = os.path.join(folder, "arrtery-broken")
        with open(broken, "w") as f:
            f.write("#!/bin/sh\necho no room at the inn\nexit 4\n")
        os.chmod(broken, 0o755)
        for _ in range(4):      # it may be gone before or after the mock server is told about it
            result, seen, said = self.run_one(lambda self: None, broken)
            self.assertIn("arrtery ended while starting (4)", said)
        self.assertEqual(len(result.errors + result.failures), 1)
        self.assertIn("arrtery ended while starting (4):\nno room at the inn", said)
        self.gone(seen)
        harness.shutil.rmtree(KEPT / "Inner.test_it")

    def test_tests_that_are_killed_outright_leave_nothing_either(self):
        script = ("import harness, sys, tempfile, time\nharness.BIN = sys.argv[1]\nfolder = tempfile.mkdtemp(prefix='arrtery-e2e-')\nw = harness.MockServer(folder)\n"
                  "s = harness.Server(folder, w).start()\nprint(folder, w.running.pid, s.running.pid, flush=True)\ntime.sleep(60)\n")
        p = subprocess.Popen([sys.executable, "-c", script, STAND_IN], cwd=str(pathlib.Path(__file__).parent), stdout=subprocess.PIPE, text=True)
        folder, *pids = p.stdout.readline().split()
        p.kill()
        p.wait()
        p.stdout.close()
        end = time.monotonic() + 10
        while time.monotonic() < end and os.path.exists(folder):
            time.sleep(0.1)
        time.sleep(0.5)
        self.gone({"folder": folder, "pids": pids})

    def test_without_a_server_a_test_is_skipped_out_loud(self):
        result, _, _ = self.run_one(lambda self: None, "/nowhere/arrtery")
        self.assertEqual([why for _, why in result.skipped], ["the server is not built"])


class BeingGoodToTheMachine(unittest.TestCase):
    """The machine that runs the tests may be somebody's server."""
    def test_a_program_that_takes_too_long_takes_its_children_along(self):
        code = "import subprocess, sys, time; p = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(60)']); print(p.pid, flush=True); time.sleep(60)"
        with self.assertRaises(AssertionError) as e:
            harness.to_the_end([sys.executable, "-c", code], wait=2)
        self.assertIn("nothing within 2 seconds", str(e.exception))
        child = int(str(e.exception).splitlines()[-1])
        for _ in range(50):
            if subprocess.run(["ps", "-o", "stat=", "-p", str(child)], capture_output=True, text=True).stdout.strip()[:1] in ("", "Z"):
                return
            time.sleep(0.1)
        self.fail("{} is still running".format(child))

    def test_a_program_that_fails_says_what_it_said(self):
        with self.assertRaises(AssertionError) as e:
            harness.to_the_end([sys.executable, "-c", "import sys; print('the reason'); sys.exit(3)"], wait=20)
        self.assertIn("the reason", str(e.exception))
        harness.to_the_end([sys.executable, "-c", ""], wait=20)

    def test_a_test_that_connects_without_end_is_stopped(self):
        was, harness.calls = harness.calls, harness.MOST_CALLS
        self.addCleanup(setattr, harness, "calls", was)
        with self.assertRaises(RuntimeError):
            call(harness.free_port(), "GET", "/")


if __name__ == "__main__":
    unittest.main()
