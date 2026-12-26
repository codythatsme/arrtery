"""arrtery as a service of systemd: what the unit says, and that arrtery can do its work inside of it."""
import getpass
import os
import re
import signal
import tempfile
import unittest

from case import FOLDER, ROOT, Machine, run, soon

from harness import E2E, call
from test_updates_installed import NEW, AsInstalled

UNIT = "/etc/systemd/system/arrtery.service"
PORT = 4747


def answers():
    return call(PORT, "GET", "/api/state", wait=5).json


class Service(Machine):
    def setUp(self):
        self.program = str(FOLDER / "arrtery")
        self.home = os.path.realpath(self.enterContext(tempfile.TemporaryDirectory(prefix="arrtery-service-")))
        self.addCleanup(run, "sudo", self.program, "service", "remove", "--yes", ends=None)

    def install(self, *more):
        return run("sudo", self.program, "service", "install", "--yes", "--home", self.home + "/home", *more)

    def test_it_comes_back_whatever_happens_and_goes_when_told(self):
        """Without an owner it asks nobody anything, so the real one can run here."""
        self.assertIn("sudo", run(self.program, "service", "install", "--yes", "--home", self.home + "/home", ends=1))
        self.assertIn("Done. Open http://localhost:4747", self.install())
        # What it says of other units is their makers' to mend.
        said = run("systemd-analyze", "verify", "--man=no", "--recursive-errors=no", UNIT)
        self.assertEqual([line for line in said.splitlines() if "arrtery" in line], [])
        self.assertEqual(soon(answers, what="arrtery to answer")["setup"], "owner")
        pid = int(run("systemctl", "show", "-p", "MainPID", "--value", "arrtery"))
        with open("/proc/{}/status".format(pid)) as f:
            status = f.read()
        self.assertEqual(int(re.search(r"(?m)^Uid:\s*(\d+)", status).group(1)), os.getuid())       # whoever used sudo
        self.assertEqual(re.search(r"(?m)^CapEff:\s*(\w+)", status).group(1).strip("0"), "")
        self.assertEqual(re.search(r"(?m)^NoNewPrivs:\s*(\d)", status).group(1), "1")
        self.assertIn("\nRunning\n", run(self.program, "service", "status"))
        run("sudo", "kill", "-{}".format(signal.SIGKILL.value), pid)
        soon(lambda: int(run("systemctl", "show", "-p", "MainPID", "--value", "arrtery")) not in (0, pid) and answers(), what="it to come back")
        self.assertRegex(run("systemctl", "show", "-p", "UnitFileState", "--value", "arrtery"), "enabled")
        run("sudo", "systemctl", "stop", "arrtery")
        self.assertIn("arrtery stopped", run("sudo", "journalctl", "-u", "arrtery", "-n", "20", "--no-pager"))
        run("sudo", self.program, "service", "remove", "--yes")
        self.assertFalse(os.path.exists(UNIT))
        self.assertTrue(os.path.exists(self.home + "/home/arrtery.db"))
        self.assertIn("Not installed", run(self.program, "service", "status", ends=1))

    def test_what_it_may_do_is_little(self):
        self.install()
        said = run("systemd-analyze", "security", "--no-pager", "arrtery.service", ends=None)
        score = float(re.search(r"Overall exposure level for arrtery.service: ([\d.]+)", said).group(1))
        print("systemd calls its exposure {}".format(score))
        self.assertLess(score, 4)

    def test_a_low_port(self):
        self.install("--port", "81")
        self.assertEqual(soon(lambda: call(81, "GET", "/api/state", wait=5).json, what="an answer on port 81")["setup"], "owner")


class Inside(E2E, Machine):
    """An evening inside the unit: a film is found, fetched, filed and backed up, with nothing refused that arrtery needs.
    It is the development build, in the mock server, under the unit that people get."""
    starts = False

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        if not (ROOT / "out" / "arrtery").exists():
            raise unittest.SkipTest("the server is not built")

    def test_a_film_comes(self):
        program = str(ROOT / "out" / "arrtery")
        self.addCleanup(run, "sudo", "rm", "-rf", "/etc/systemd/system/arrtery.service.d")
        self.addCleanup(run, "sudo", program, "service", "remove", "--yes", ends=None)
        extra = "[Service]\n" + "".join('Environment="{}={}"\n'.format(k, self.server.env[k]) for k in ("ARRTERY_MOCK", "ARRTERY_CLOCK_FILE"))
        run("sudo", "mkdir", "-p", "/etc/systemd/system/arrtery.service.d")
        run("sudo", "tee", "/etc/systemd/system/arrtery.service.d/mock.conf", input=extra)
        # The folder it is in is private to whoever runs the tests, and that is whom it runs as.
        run("sudo", program, "service", "install", "--yes", "--user", getpass.getuser(), "--home", self.server.home, "--port", self.server.port)
        soon(lambda: call(self.server.port, "GET", "/api/state", wait=5).json, what="an answer")
        self.owner()
        os.chmod(self.films, 0o2775)            # a folder that is shared by a group, as on many a server
        self.api("PUT", "/api/folders", {"tv": self.tv, "films": self.films})
        for part in ("newznab", "sabnzbd"):
            k = self.mock.key(part)
            self.api("POST", "/api/connections", {"part": part, "settings": {"address": k["address"], "key": k["key"]}})
        self.mock("sab", seconds=1)
        film = self.mock("titles/copperwing")
        id = self.api("POST", "/api/titles", {"kind": "film", "ids": [{"key": "tmdb", "value": str(film["tmdb"])}], "monitor": "all"})["id"]
        title = self.eventually(lambda: (t := self.api("GET", "/api/titles/{}".format(id)))["status"] == "here" and t, wait=90, what="the film")
        self.assertTrue(os.path.exists(title["unit"]["file"]["path"]))
        self.assertTrue(os.stat(os.path.dirname(title["unit"]["file"]["path"])).st_mode & 0o2070 == 0o2070)
        self.api("POST", "/api/backups", {})
        log = run("sudo", "journalctl", "-u", "arrtery", "-n", "200", "--no-pager")
        self.assertNotRegex(log, r"(?i)not permitted|bad system call|SIGSYS")


class Updated(AsInstalled, E2E, Machine):
    """The button in Settings, under the unit that people get."""
    starts = False

    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        if not (ROOT / "out" / "arrtery").exists():
            raise unittest.SkipTest("the server is not built")

    def test_the_service_goes_on_as_the_next_version(self):
        self.addCleanup(run, "sudo", "rm", "-rf", UNIT + ".d")
        self.addCleanup(run, "sudo", self.link, "service", "remove", "--yes", ends=None)
        extra = "[Service]\n" + "".join('Environment="{}={}"\n'.format(k, self.server.env[k]) for k in ("ARRTERY_MOCK", "ARRTERY_CLOCK_FILE", "HOME"))
        run("sudo", "mkdir", "-p", UNIT + ".d")
        run("sudo", "tee", UNIT + ".d/mock.conf", input=extra)
        run("sudo", "env", "HOME=" + self.server.env["HOME"], self.link, "service", "install", "--yes", "--user", getpass.getuser(), "--home", self.server.home, "--port", self.server.port)
        soon(lambda: call(self.server.port, "GET", "/api/state", wait=5).json, what="an answer")
        self.owner()
        shown = lambda name: run("systemctl", "show", "-p", name, "--value", "arrtery").strip()
        pid = shown("MainPID")
        self.release()
        self.is_offered()
        self.update()
        self.becomes(NEW)
        self.lasts()
        self.assertEqual((shown("MainPID"), shown("NRestarts"), shown("ActiveState")), (pid, "0", "active"))
        # And whoever starts it from now on gets the new one.
        run("sudo", "systemctl", "restart", "arrtery")
        self.becomes(NEW)
        self.assertNotEqual(shown("MainPID"), pid)
        log = run("sudo", "journalctl", "-u", "arrtery", "-n", "200", "--no-pager")
        self.assertNotRegex(log, r"(?i)not permitted|bad system call|SIGSYS")


del Machine, E2E, AsInstalled


if __name__ == "__main__":
    unittest.main()
