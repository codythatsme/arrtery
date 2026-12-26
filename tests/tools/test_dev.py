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

    def dev(self, *args, **env):
        p = subprocess.run([str(self.root / "dev")] + list(args), capture_output=True, text=True, timeout=60, env=dict({k: v for k, v in os.environ.items() if k != "ARRTERY_STRICT"}, **env))
        return p.returncode, p.stdout + p.stderr

    def test_what_is_fine_takes_one_line(self):
        code, said = self.dev("test", "tools")
        self.assertEqual(code, 0, said)
        self.assertRegex(said, r"(?m)^ok    tools-test +\d+s  1 tests$")
        self.assertIn("all passed", said)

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

    def toolchains(self, rust="test result: ok. 5 passed; 0 failed; 0 ignored; 0 measured", blood="ok passed=7 failed=0 skipped=0"):
        """Everything that `verify` runs besides our own Python tests, as a stand-in that is always content."""
        home = self.root / "home"
        for path, text in ((home / ".blood/bin/blood", 'case "$1" in build) while [ "$1" != -o ]; do shift; done; echo "#!/bin/sh" >"$2"; chmod +x "$2" ;; test) echo "{}" ;; esac'.format(blood)), (home / ".cargo/bin/cargo", '[ "$1" = test ] && echo "{}"; exit 0'.format(rust))):
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("#!/bin/sh\n" + text + "\n")
            path.chmod(0o755)
        for f in ("tools/fetch.py", "server/native/vendor/check.py", "server/native/kill/kill.py", "server/app/kill/kill.py", "ui/build.py", "ui/shots.py", "tools/pack.py", "tools/next_release.py"):
            self.write(f, "")
        self.write("tools/rules.py", "import sys\nprint('pins' if '--list' in sys.argv else 'ok   pins')\n")
        for f in ("mock", "e2e"):
            self.write("tests/{0}/test_{0}.py".format(f), "import os, unittest\nclass X(unittest.TestCase):\n    def test_it(self): self.assertNotIn('ARRTERY_BIN', os.environ)\n")
        return dict(HOME=str(home), CARGO_TARGET_DIR=str(home / "target"))

    def test_verify_runs_everything_and_tests_only_what_it_built(self):
        code, said = self.dev("verify", **self.toolchains(), ARRTERY_BIN="/somebody/elses")
        self.assertEqual(code, 0, said)
        self.assertRegex(said, r"(?m)^ok    rust-test +\d+s  5 tests$")
        self.assertRegex(said, r"(?m)^ok    build-server ")
        self.assertRegex(said, r"(?m)^ok    e2e-e2e +\d+s  1 tests$")
        self.assertRegex(said, r"(?m)^ok    pack ")
        self.assertNotIn("skip", said)

    def test_what_fetches_is_tested_with_both_downloaders(self):
        for name in ("fetching", "evening"):
            self.write("tests/e2e/test_{}.py".format(name), "import os, unittest\nclass X(unittest.TestCase):\n    def test_it(self): open('{0}-with-' + os.environ.get('ARRTERY_USENET', 'neither'), 'w').close()\n".format(name))
        code, said = self.dev("verify", **self.toolchains())
        self.assertEqual(code, 0, said)
        self.assertRegex(said, r"(?m)^ok    e2e-fetching ")
        self.assertRegex(said, r"(?m)^ok    own-fetching ")
        self.assertEqual(sorted(p.name for p in self.root.glob("*-with-*")), ["evening-with-neither", "fetching-with-neither", "fetching-with-own"])
        self.assertNotIn("own-evening", said, "that one is for ./dev e2e --own")
        self.assertRegex(self.dev("e2e", "--own", **self.toolchains())[1], r"(?m)^ok    own-evening ")

    def test_verify_lets_nothing_be_skipped_in_silence(self):
        def fails(part, why, **tools):
            code, said = self.dev("verify", **self.toolchains(**tools))
            self.assertEqual(code, 1, said)
            self.assertRegex(said, r"(?m)^FAIL  {} ".format(part))
            self.assertIn(why, said)
            return said
        fails("rust-test", "2 were skipped", rust="test result: ok. 3 passed; 0 failed; 2 ignored; 0 measured")
        fails("blood-test", "1 were skipped", blood="ok passed=7 failed=0 skipped=1")
        later = "import unittest\nclass X(unittest.TestCase):\n    @unittest.skip('later')\n    def test_later(self): pass\n    def test_now(self): pass\n"
        self.write("tests/tools/test_x.py", later)
        fails("tools-test", "test_x.X.test_later was skipped, and tests/not-yet.txt does not name it: later")
        self.write("tests/not-yet.txt", "# some\ntest_x.X.test_later  milestone 1\n")
        code, said = self.dev("verify", **self.toolchains())
        self.assertEqual(code, 0, said)
        self.assertIn("1 SKIPPED: later", said)
        self.write("tests/not-yet.txt", "test_x.X.test_later  milestone 1\ntest_x.X.test_now  milestone 1\ntest_x.X.test_gone  milestone 1\n")
        said = fails("tools-test", "tests/not-yet.txt names test_x.X.test_now, which ran.")
        self.assertIn("test_x.X.test_gone, which is no test.", said)

    def test_verify_wants_every_rule_to_have_something_to_check(self):
        env = self.toolchains()
        self.write("tools/rules.py", "import sys\nprint('contract' if '--list' in sys.argv else 'skip contract: there is no contract/ yet')\n")
        code, said = self.dev("verify", **env)
        self.assertEqual(code, 1, said)
        self.assertRegex(said, r"(?m)^FAIL  rule-contract ")
        self.assertRegex(self.dev("check", **env)[1], r"(?m)^skip  rule-contract")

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
