"""The image: small, never root unless somebody insists, and all that it knows in one folder."""
import http.client
import json
import os
import re
import tempfile
import unittest

from case import FOLDER, ROOT, Machine, as_json, run, soon

IMAGE, NET = "arrtery-test", "arrtery-test-net"
OWNER = {"name": "rowan", "password": "correct horse battery"}


class Image(Machine):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        run("docker", "build", "-t", IMAGE, "-f", ROOT / "docker" / "Dockerfile", "--build-context", "docker={}".format(ROOT / "docker"), FOLDER, wait=600)
        # Nothing in here gets out: the program is the real one, and with an owner it would ask real sites.
        run("docker", "network", "rm", NET, ends=None)
        run("docker", "network", "create", "--internal", NET)

    @classmethod
    def tearDownClass(cls):
        run("docker", "network", "rm", NET, ends=None)

    def setUp(self):
        self.top = tempfile.mkdtemp(prefix="arrtery-image-")
        self.addCleanup(run, "sudo", "rm", "-rf", self.top)
        self.config, self.media, self.name, self.cookie = os.path.join(self.top, "config"), os.path.join(self.top, "media"), "arrtery-test-1", ""
        for d in ("config", "media", "media/films", "media/tv"):
            os.makedirs(os.path.join(self.top, d))

    def start(self, *flags):
        run("docker", "rm", "-f", self.name, ends=None)
        self.addCleanup(run, "docker", "rm", "-f", self.name, ends=None)
        run("docker", "run", "-d", "--name", self.name, "--network", NET, "-v", self.config + ":/config", "-v", self.media + ":/media", *flags, IMAGE)
        self.address = soon(lambda: run("docker", "inspect", "-f", "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}", self.name).strip(), what="an address")
        soon(lambda: self.ask("GET", "/api/state"), what="an answer:\n" + run("docker", "logs", self.name))

    def ask(self, method, path, body=None, status=200):
        c = http.client.HTTPConnection(self.address, 4747, timeout=20)
        try:
            c.request(method, path, json.dumps(body) if body else None, {"X-Arrtery": "1", "Content-Type": "application/json", "Cookie": self.cookie})
            r = c.getresponse()
            text = r.read().decode()
            self.assertEqual(r.status, status, text)
            if r.headers.get("Set-Cookie"):
                self.cookie = r.headers["Set-Cookie"].split(";")[0]
            return as_json(text)
        finally:
            c.close()

    def whose(self, path):
        """Asked on the machine itself, where only the numbers count."""
        return run("sudo", "stat", "-c", "%u:%g %a", path).strip()

    def runs_as(self):
        """The user and groups of the server, which is the first process in there."""
        said = run("docker", "exec", self.name, "cat", "/proc/1/status")
        return [re.search(r"(?m)^{}:[ \t]*(.*)$".format(k), said).group(1).split() for k in ("Uid", "Gid", "Groups")]

    def stops_well(self):
        run("docker", "stop", "-t", "15", self.name)
        self.assertEqual(run("docker", "inspect", "-f", "{{.State.ExitCode}}", self.name).strip(), "0", run("docker", "logs", self.name))
        self.assertIn("arrtery has stopped", run("docker", "logs", self.name))

    def test_from_the_first_start_to_the_second(self):
        self.start("-e", "PUID=1234", "-e", "PGID=2345", "-e", "TZ=Asia/Tokyo", "-e", "UMASK=027")
        uid, gid, groups = self.runs_as()
        self.assertEqual((set(uid), set(gid), groups), ({"1234"}, {"2345"}, []))
        self.ask("POST", "/api/setup/owner", OWNER)
        self.assertEqual(self.ask("GET", "/api/browse")["path"], "/media")
        self.assertIn("docker compose pull", self.ask("GET", "/api/updates")["how"])
        run("sudo", "chown", "-R", "1234:2345", self.media)
        folders = self.ask("PUT", "/api/folders", {"tv": "/media/tv", "films": "/media/films"})
        self.assertTrue(folders["films"]["writable"])
        self.assertTrue(self.whose(self.config + "/arrtery.db").startswith("1234:2345 600"))
        soon(lambda: self.whose(self.media + "/films/.arrtery-folder").startswith("1234:2345"), what="our file in the folder")
        # A command beside it is the same user, so nothing is left that the server cannot read.
        self.assertIn("Everything arrtery knows is in", run("docker", "exec", self.name, "arrtery", "backup"))
        backups = os.path.join(self.config, "backups")
        for f in run("sudo", "ls", backups).split():
            self.assertTrue(self.whose(os.path.join(backups, f)).startswith("1234:2345"), f)
        self.assertRegex(run("docker", "exec", self.name, "date", "+%Z"), "JST")
        soon(lambda: run("docker", "inspect", "-f", "{{.State.Health.Status}}", self.name).strip() == "healthy", wait=90, what="Docker to call it healthy")
        self.stops_well()
        run("docker", "start", self.name)
        self.address = soon(lambda: run("docker", "inspect", "-f", "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}", self.name).strip())
        soon(lambda: self.ask("GET", "/api/owner")["name"] == "rowan", what="the same owner, still signed in")
        self.assertEqual(self.ask("GET", "/api/folders")["films"]["path"], "/media/films")
        self.stops_well()

    def test_told_nothing_it_is_nobody_special(self):
        self.start()
        uid, gid, groups = self.runs_as()
        self.assertEqual((set(uid), set(gid), groups), ({"1000"}, {"1000"}, []))
        self.assertEqual(self.whose(self.config)[:9], "1000:1000")

    def test_groups_that_were_added_stay_and_roots_does_not(self):
        self.start("--group-add", "4242")
        self.assertEqual(self.runs_as()[2], ["4242"])

    def test_as_a_user_with_nothing_to_write_to_but_its_folder(self):
        run("sudo", "chown", "4321:4321", self.config)
        self.start("--user", "4321:4321", "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges:true")
        self.assertEqual(set(self.runs_as()[0]), {"4321"})
        self.ask("POST", "/api/setup/owner", OWNER)
        self.assertTrue(self.whose(self.config + "/arrtery.db").startswith("4321:4321 600"))
        self.stops_well()

    def test_read_only_with_only_what_the_example_gives_it(self):
        self.start("--read-only", "--cap-drop", "ALL", "--cap-add", "CHOWN", "--cap-add", "DAC_OVERRIDE", "--cap-add", "SETGID", "--cap-add", "SETUID", "--security-opt", "no-new-privileges:true")
        self.assertEqual(set(self.runs_as()[0]), {"1000"})
        self.stops_well()

    def test_a_forgotten_password(self):
        self.start()
        self.ask("POST", "/api/setup/owner", OWNER)
        said = run("docker", "exec", self.name, "arrtery", "owner", "reset")
        self.cookie = ""
        self.ask("POST", "/api/session", {"name": "rowan", "password": re.search(r"password is:\s+(\S+)", said).group(1)})

    def test_it_is_small_and_says_what_it_is(self):
        size = int(run("docker", "image", "inspect", "-f", "{{.Size}}", IMAGE))
        print("the image is {:.0f} MB".format(size / 1e6))
        self.assertLess(size, 260e6)
        self.assertRegex(run("docker", "run", "--rm", IMAGE, "version"), r"^arrtery \d+\.\d+\.\d+\n")
        self.assertIn("PUID and PGID are numbers", run("docker", "run", "--rm", "-e", "PUID=rowan", IMAGE, "version", ends=1))

    def test_the_example_is_one_that_docker_understands(self):
        out = as_json(run("docker", "compose", "-f", ROOT / "docker" / "compose.yaml", "config", "--format", "json"))
        self.assertEqual(set(out["services"]), {"arrtery", "jellyfin", "sabnzbd"})
        media = {n: [v["target"] for v in s["volumes"] if v["source"] == "/srv/media"] for n, s in out["services"].items()}
        self.assertEqual(media, {n: ["/media"] for n in media})


del Machine


if __name__ == "__main__":
    unittest.main()
