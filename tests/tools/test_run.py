"""./dev run: starts both, starts the server again when it falls over, and stops everything."""
import json
import os
import pathlib
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tests" / "e2e"))
from harness import free_port       # noqa: E402


class Run(unittest.TestCase):
    def setUp(self):
        # A copy, so that somebody's own .dev/ is left alone.
        self.root = pathlib.Path(tempfile.mkdtemp(prefix="arrtery-run-")).resolve()
        self.addCleanup(shutil.rmtree, self.root)
        shutil.copytree(ROOT / "tools", self.root / "tools", ignore=shutil.ignore_patterns("__pycache__"))
        self.port, self.world = free_port(), free_port()

    def run_it(self, **env):
        p = subprocess.Popen([sys.executable, str(self.root / "tools" / "run.py")], env=dict(os.environ, ARRTERY_PORT=str(self.port), ARRTERY_WORLD_PORT=str(self.world), **env), stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, start_new_session=True)
        self.addCleanup(p.stdout.close)
        self.addCleanup(lambda: p.poll() is None and p.kill())
        return p

    def get(self, port, path, wait=15):
        end = time.monotonic() + wait
        while True:
            try:
                with urllib.request.urlopen("http://127.0.0.1:{}{}".format(port, path), timeout=5) as r:
                    return json.load(r)
            except OSError:
                if time.monotonic() > end:
                    raise
                time.sleep(0.05)

    def pids(self):
        out = subprocess.run(["ps", "-axo", "pid,command"], capture_output=True, text=True).stdout
        return {("world" if "tools/world" in l else "server"): int(l.split()[0]) for l in out.splitlines() if str(self.root) in l and ("tools/world" in l or "stand_in" in l) and "run.py" not in l}

    def test_from_start_to_stop(self):
        shutil.copy(ROOT / "tests" / "e2e" / "stand_in.py", self.root / "stand_in.py")
        p = self.run_it(ARRTERY_BIN=str(self.root / "stand_in.py"))
        self.assertEqual(self.get(self.port, "/api/state")["setup"], "owner")
        self.assertEqual(len(self.get(self.world, "/world/watching")), 3)
        # As `./dev world` does, which has to find it there as well.
        told = subprocess.run([sys.executable, str(self.root / "tools" / "world"), "ask", "clock"], env=dict(os.environ, ARRTERY_WORLD_PORT=str(self.world)), capture_output=True, text=True, timeout=30)
        self.assertIn("now", json.loads(told.stdout or "{}"), told.stderr)
        first = self.pids()["server"]
        os.kill(first, signal.SIGKILL)
        time.sleep(0.5)
        self.get(self.port, "/api/state")
        self.assertNotEqual(self.pids()["server"], first)
        os.killpg(p.pid, signal.SIGINT)
        out, _ = p.communicate(timeout=15)
        self.assertEqual(p.returncode, 0, out)
        for said in ("http://localhost:{}".format(self.port), "arrtery ended (-9)", "stopped"):
            self.assertIn(said, out)
        self.assertEqual(self.pids(), {})

    def test_without_a_server_the_world_runs_alone(self):
        p = self.run_it()
        said = ""
        while "Ctrl-C stops everything" not in said:
            line = p.stdout.readline()
            self.assertTrue(line, said)
            said += line
        self.assertIn("Only the world is running", said)
        self.get(self.world, "/world/clock")
        os.killpg(p.pid, signal.SIGINT)
        self.assertEqual(p.communicate(timeout=15)[0], "stopped\n")

    def test_stopping_at_once(self):
        p = self.run_it()
        self.get(self.world, "/world/clock")
        os.killpg(p.pid, signal.SIGINT)
        out, _ = p.communicate(timeout=15)
        self.assertEqual((p.returncode, self.pids()), (0, {}), out)

    def test_a_taken_port_is_said(self):
        import socket
        with socket.socket() as s:
            s.bind(("127.0.0.1", self.port))
            s.listen()
            p = self.run_it()
            self.assertIn("port {} is taken".format(self.port), p.communicate(timeout=15)[0])
            self.assertEqual(p.returncode, 1)


if __name__ == "__main__":
    unittest.main()
