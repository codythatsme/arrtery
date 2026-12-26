"""The image: small, never root unless somebody insists, and all that it knows in one folder."""
import http.client
import json
import os
import pathlib
import re
import subprocess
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
        self.assertIn("arrtery stopped", run("docker", "logs", self.name))

    def test_from_the_first_start_to_the_second(self):
        self.start("-e", "PUID=1234", "-e", "PGID=2345", "-e", "TZ=Asia/Tokyo", "-e", "UMASK=027")
        uid, gid, groups = self.runs_as()
        self.assertEqual((set(uid), set(gid), groups), ({"1234"}, {"2345"}, []))
        self.ask("POST", "/api/setup/owner", OWNER)
        self.assertEqual(self.ask("GET", "/api/browse")["path"], "/media")
        # The program is a part of the image, so there is no button for it.
        updates = self.ask("GET", "/api/updates")
        self.assertIn("docker compose pull", updates["how"])
        self.assertFalse(updates["can_update"])
        self.assertEqual(self.ask("POST", "/api/updates", {"version": "99.0.0"}, status=409)["error"]["code"], "not_here")
        run("sudo", "chown", "-R", "1234:2345", self.media)
        folders = self.ask("PUT", "/api/folders", {"tv": "/media/tv", "films": "/media/films"})
        self.assertTrue(folders["films"]["writable"])
        self.assertTrue(self.whose(self.config + "/arrtery.db").startswith("1234:2345 600"))
        soon(lambda: self.whose(self.media + "/films/.arrtery-folder").startswith("1234:2345"), what="our file in the folder")
        # A command beside it is the same user, so nothing is left that the server cannot read.
        self.assertIn("Backup written: ", run("docker", "exec", self.name, "arrtery", "backup"))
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
        self.ask("POST", "/api/session", {"name": "rowan", "password": re.search(r"New password: (\S+)", said).group(1)})

    def test_it_is_small_and_says_what_it_is(self):
        size = int(run("docker", "image", "inspect", "-f", "{{.Size}}", IMAGE))
        print("the image is {:.0f} MB".format(size / 1e6))
        self.assertLess(size, 260e6)
        self.assertRegex(run("docker", "run", "--rm", IMAGE, "version"), r"^arrtery \d+\.\d+\.\d+\n")
        self.assertIn("PUID and PGID are numbers", run("docker", "run", "--rm", "-e", "PUID=rowan", IMAGE, "version", ends=1))

    def test_the_example_is_one_that_docker_understands(self):
        example = lambda *more: as_json(run("docker", "compose", "-f", ROOT / "docker" / "compose.yaml", *more, "config", "--format", "json"))
        self.assertEqual(set(example()["services"]), {"arrtery", "jellyfin"}, "arrtery fetches by itself")
        out = example("--profile", "sabnzbd")
        self.assertEqual(set(out["services"]), {"arrtery", "jellyfin", "sabnzbd"})
        media = {n: [v["target"] for v in s["volumes"] if v["source"] == "/srv/media"] for n, s in out["services"].items()}
        self.assertEqual(media, {n: ["/media"] for n in media})

    def test_the_example_starts_when_it_is_followed_to_the_letter(self):
        """What its first lines say, on a machine that has none of the folders and whose own user is another one."""
        here, media = os.path.join(self.top, "example"), os.path.join(self.top, "srv")
        os.makedirs(here)
        text = (ROOT / "docker" / "compose.yaml").read_text()
        # And what it says to do for SABnzbd, which is further down.
        first = re.findall(r"(?m)^(?:  )?#   (sudo .+)$", text)
        self.assertEqual([line.split()[1] for line in first], ["mkdir", "chown"] * 2)
        # Ours is the one that was just built. Nothing gets out, and so no port has to be free here either.
        text = text.replace("ghcr.io/codythatsme/arrtery:latest", IMAGE).replace("/srv/media", media)
        text = re.sub(r'    ports:\n(      - .*\n)+', "", text) + "\nnetworks:\n  default:\n    internal: true\n"
        pathlib.Path(here, "compose.yaml").write_text(text)
        for line in first:
            run("sh", "-c", line.replace("/srv/media", media), cwd=here)
        compose = ["docker", "compose", "-p", "arrtery-example", "-f", os.path.join(here, "compose.yaml"), "--profile", "sabnzbd"]
        self.addCleanup(run, *compose, "down", "-v", ends=None)
        for left in (2, 1, 0):      # they come from two registries, and either has a bad minute now and then
            try:
                run(*compose, "pull", "jellyfin", "sabnzbd", wait=900)
                break
            except (AssertionError, subprocess.TimeoutExpired):
                if not left:
                    raise
        run(*compose, "up", "-d")

        def answers(name, port, path):
            address = run("docker", "inspect", "-f", "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}", name).strip()
            self.assertTrue(address, name + " is not running")
            c = http.client.HTTPConnection(address, port, timeout=20)
            try:
                c.request("GET", path)
                r = c.getresponse()
                return r.status < 400 and (r.read().decode(errors="replace") or "nothing, politely")
            except http.client.HTTPException as e:
                raise OSError(repr(e))
            finally:
                c.close()
        for name, port, path in (("arrtery", 4747, "/api/state"), ("jellyfin", 8096, "/health"), ("sabnzbd", 8080, "/")):
            try:
                said = soon(lambda: answers(name, port, path), wait=180, what="an answer from " + name)
            except AssertionError as e:
                raise AssertionError("{}\n{}".format(e, run("docker", "logs", "--tail", "60", name, ends=None)))
            if name == "arrtery":
                self.assertEqual(as_json(said)["setup"], "owner")
        # Whoever fetches, whoever files and whoever plays look at the same folder, and the first two may write there.
        run("docker", "exec", "-u", "1000:1000", "sabnzbd", "touch", "/media/downloads/copperwing.mkv")
        run("docker", "exec", "-u", "1000:1000", "arrtery", "mv", "/media/downloads/copperwing.mkv", "/media/films/copperwing.mkv")
        self.assertEqual(run("docker", "exec", "jellyfin", "ls", "/media/films").split(), ["copperwing.mkv"])
        self.assertTrue(run("sudo", "ls", os.path.join(here, "jellyfin", "config")).split(), "Jellyfin wrote nothing down")


del Machine


if __name__ == "__main__":
    unittest.main()
