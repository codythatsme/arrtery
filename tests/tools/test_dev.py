"""./dev itself, in a small repository of its own: what is fine, what is not, what was not run, and Ctrl-C."""
import os
import pathlib
import shutil
import signal
import subprocess
import tempfile
import time
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent


class Dev(unittest.TestCase):
    def setUp(self):
        self.root = pathlib.Path(tempfile.mkdtemp(prefix="arrtery-dev-")).resolve()
        self.addCleanup(shutil.rmtree, self.root)
        (self.root / "tools").mkdir()
        for f in ("dev", "tools/unit.py", "tools/slot.py", "tools/fetch.py", "tools/pins.py"):
            shutil.copy(ROOT / f, self.root / f)
        self.write("tests/tools/test_x.py", "import unittest\nclass X(unittest.TestCase):\n    def test_good(self): pass\n")

    def write(self, path, text):
        (self.root / path).parent.mkdir(parents=True, exist_ok=True)
        (self.root / path).write_text(text)

    def dev(self, *args):
        p = subprocess.run([str(self.root / "dev")] + list(args), capture_output=True, text=True, timeout=60)
        return p.returncode, p.stdout + p.stderr

    def test_what_is_fine_takes_one_line(self):
        code, said = self.dev("test", "tools")
        self.assertEqual(code, 0, said)
        self.assertRegex(said, r"(?m)^ok    tools-test +\d+s  1 tests$")
        self.assertIn("all is well", said)

    def test_a_failure_shows_why_and_is_not_forgotten(self):
        self.write("tests/tools/test_y.py", "import unittest\nclass Y(unittest.TestCase):\n    def test_bad(self): self.fail('the kettle is empty')\n")
        code, said = self.dev("test", "tools")
        self.assertEqual(code, 1)
        self.assertIn("FAIL  tools-test", said)
        self.assertIn("the kettle is empty", said)
        self.assertIn("the kettle is empty", (self.root / "out" / "logs" / "tools-test.log").read_text())

    def test_what_is_skipped_says_so(self):
        self.write("tests/tools/test_x.py", "import unittest\nclass X(unittest.TestCase):\n    @unittest.skip('it is Sunday')\n    def test_later(self): pass\n")
        self.assertIn("1 SKIPPED: it is Sunday", self.dev("test", "tools")[1])
        self.assertRegex(self.dev("test", "tools")[1], r"(?m)^skip  tools-test")
        self.assertIn("there is no server/app yet", self.dev("build")[1])
        self.assertEqual(self.dev("build")[0], 1)
        self.assertEqual(self.dev("ui")[1].split("\n")[0].split(), "skip ui there is no ui/ yet".split())

    def test_a_folder_without_tests_is_a_failure(self):
        os.remove(self.root / "tests/tools/test_x.py")
        self.assertEqual(self.dev("test", "tools")[0], 1)

    def test_rules_that_do_not_run_are_a_failure(self):
        self.write("tools/rules.py", "import nothing_like_it\n")
        code, said = self.dev("check")
        self.assertEqual(code, 1)
        self.assertIn("FAIL  rules", said)

    def test_mistyped_commands(self):
        self.assertEqual(self.dev("tset")[0], 2)
        self.assertIn("./dev verify", self.dev()[1])

    def test_ctrl_c_ends_everything_it_started(self):
        self.write("tests/tools/test_x.py", "import subprocess, unittest\nclass X(unittest.TestCase):\n    def test_long(self): subprocess.run(['sleep', '61.25'])\n")
        p = subprocess.Popen([str(self.root / "dev"), "test", "tools"], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, start_new_session=True)
        sleeping = lambda: subprocess.run(["pgrep", "-f", "sleep 61.25"], capture_output=True, text=True).stdout.split()
        end = time.monotonic() + 15
        while not sleeping() and time.monotonic() < end:
            time.sleep(0.05)
        self.assertTrue(sleeping())
        os.killpg(p.pid, signal.SIGINT)
        out, _ = p.communicate(timeout=10)
        self.assertEqual((p.returncode, out), (130, "stopped\n"))
        time.sleep(0.3)
        self.assertEqual(sleeping(), [])


class Slot(unittest.TestCase):
    def test_no_more_than_the_slots_run_at_once_and_alone_means_alone(self):
        with tempfile.TemporaryDirectory(prefix="arrtery-slot-") as t:
            shutil.copy(ROOT / "tools" / "slot.py", t)
            home = pathlib.Path(t) / "home"
            (pathlib.Path(t) / "tools").mkdir()
            shutil.copy(ROOT / "tools" / "slot.py", pathlib.Path(t) / "tools")
            note = 'echo + >>"$0"; sleep 0.3; echo - >>"$0"'
            for flags, most in (([], 2), (["--alone"], 1)):
                log = pathlib.Path(t) / "log{}".format(most)
                env = dict(os.environ, HOME=str(home), ARRTERY_SLOTS="2")
                env.pop("ARRTERY_IN_SLOT", None)
                running = [subprocess.Popen(["python3", str(pathlib.Path(t) / "tools" / "slot.py")] + flags + ["sh", "-c", note, str(log)], env=env) for _ in range(5)]
                for p in running:
                    self.assertEqual(p.wait(20), 0)
                now = high = 0
                for mark in log.read_text().split():
                    now += 1 if mark == "+" else -1
                    high = max(high, now)
                self.assertEqual((high, now), (most, 0))


if __name__ == "__main__":
    unittest.main()
