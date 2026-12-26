"""install.sh, against folders made here. It never sees this machine's real home, and nothing is started."""
import hashlib
import http.server
import io
import os
import pathlib
import re
import shutil
import socketserver
import subprocess
import sys
import tarfile
import tempfile
import threading
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import fetch    # noqa: E402
import pack     # noqa: E402

KINDS = {("Darwin", "arm64"): "macos-arm64", ("Linux", "x86_64"): "linux-x86_64", ("Linux", "aarch64"): "linux-arm64"}


@unittest.skipIf(hasattr(os, "geteuid") and os.geteuid() == 0, "as root it installs into /opt, and this is somebody's machine")
class Install(unittest.TestCase):
    def setUp(self):
        self.top = pathlib.Path(tempfile.mkdtemp(prefix="arrtery-install-")).resolve()
        self.addCleanup(shutil.rmtree, self.top, ignore_errors=True)
        self.home, self.out, self.fakes = self.top / "my home", self.top / "out", self.top / "fakes"
        for d in (self.home, self.out, self.fakes):
            d.mkdir()
        self.base, self.link = self.home / ".local/share/arrtery", self.home / ".local/bin/arrtery"
        self.machine("Linux", "x86_64")

    def fake(self, name, text):
        (self.fakes / name).write_text("#!/bin/sh\n" + text)
        (self.fakes / name).chmod(0o755)

    def machine(self, system, processor, ldd="ldd (GNU libc) 2.41", bits="64", macos="15.2"):
        self.fake("uname", 'case ${{1:-}} in -m) echo {} ;; *) echo {} ;; esac\n'.format(processor, system))
        self.fake("ldd", "echo '{}'\n".format(ldd))
        self.fake("getconf", "echo {}\n".format(bits))
        self.fake("sw_vers", "echo {}\n".format(macos))
        self.fake("sysctl", "echo 0\n")
        self.kind = KINDS.get((system, processor), "none")

    def archive(self, version, program=None, folder=None):
        """As tools/pack.py makes it, with a program that only knows its version."""
        folder = folder or "arrtery-{}-{}".format(version, self.kind)
        there = self.out / "arrtery-{}.tar.gz".format(self.kind)
        with tarfile.open(there, "w:gz") as tar:
            body = (program or "#!/bin/sh\necho arrtery {}\n".format(version)).encode()
            info = tarfile.TarInfo(folder + "/arrtery")
            info.size, info.mode = len(body), 0o755
            tar.addfile(info, io.BytesIO(body))
        there.with_name(there.name + ".sha256").write_text("{}  {}\n".format(hashlib.sha256(there.read_bytes()).hexdigest(), there.name))
        return there

    def run_it(self, *args, ends=0, start=None):
        env = {"HOME": str(self.home), "PATH": "{}:/usr/bin:/bin".format(self.fakes), "TMPDIR": str(self.top)}
        r = subprocess.run(["/bin/sh"] + (start or [str(ROOT / "install.sh")]) + list(args), env=env, capture_output=True, text=True, timeout=30)
        self.assertEqual(r.returncode, ends, r.stdout + r.stderr)
        return r.stdout + r.stderr

    def install(self, **more):
        return self.run_it("--from", str(self.out), **more)

    def versions(self):
        return sorted(p.name for p in self.base.iterdir()) if self.base.exists() else []

    def test_help_only_says_something(self):
        self.fake("arrtery", "touch '{}/was-run'\n".format(self.top))
        self.assertIn("`arrtery service remove`", self.run_it("--help"))
        self.assertFalse((self.top / "was-run").exists())
        self.assertFalse(self.base.exists())

    def test_a_first_time_and_then_newer_ones(self):
        self.archive("0.1.0")
        said = self.install()
        self.assertIn("arrtery 0.1.0", said)
        self.assertIn("{} service install".format(self.link), said)
        self.assertEqual(subprocess.run([str(self.link)], capture_output=True, text=True).stdout, "arrtery 0.1.0\n")
        self.archive("0.2.0")
        said = self.install()
        self.assertIn("stop it and start it again", said)
        self.assertNotIn("restart arrtery", said)
        # The one before may be running, and has its pages in its folder.
        self.assertEqual(self.versions(), ["arrtery-0.1.0-linux-x86_64", "arrtery-0.2.0-linux-x86_64"])
        self.archive("0.3.0")
        self.install()
        self.assertEqual(subprocess.run([str(self.link)], capture_output=True, text=True).stdout, "arrtery 0.3.0\n")
        self.assertEqual(self.versions(), ["arrtery-0.2.0-linux-x86_64", "arrtery-0.3.0-linux-x86_64"])
        self.assertEqual([p.name for p in self.link.parent.iterdir()], ["arrtery"])

    def test_the_service_is_what_has_to_be_started_again(self):
        self.machine("Darwin", "arm64")
        self.archive("0.1.0")
        self.install()
        unit = self.home / "Library/LaunchAgents/arrtery.plist"
        unit.parent.mkdir(parents=True)
        unit.write_text("<string>{}</string>".format(self.link))
        self.archive("0.2.0")
        self.assertRegex(self.install(), r"launchctl kickstart -k gui/\d+/arrtery")

    def test_the_same_version_once_more_is_still_one(self):
        for v in ("0.1.0", "0.2.0", "0.2.0"):
            self.archive(v)
            self.install()
        self.assertEqual(self.versions(), ["arrtery-0.1.0-linux-x86_64", "arrtery-0.2.0-linux-x86_64"])
        self.assertEqual(subprocess.run([str(self.link)], capture_output=True, text=True).stdout, "arrtery 0.2.0\n")

    def test_an_archive_that_is_not_whole_changes_nothing(self):
        self.archive("0.1.0")
        self.install()
        there = self.archive("0.2.0")
        there.write_bytes(there.read_bytes()[:-20])
        self.assertIn("not the one it should be", self.install(ends=1))
        there.unlink()
        self.assertIn("could not be fetched", self.install(ends=1))
        self.assertEqual(self.versions(), ["arrtery-0.1.0-linux-x86_64"])
        self.assertEqual(subprocess.run([str(self.link)], capture_output=True, text=True).stdout, "arrtery 0.1.0\n")

    def test_half_a_script_does_nothing(self):
        text = (ROOT / "install.sh").read_text()
        half = self.top / "half.sh"
        for part in (0.3, 0.6, 0.95):
            half.write_text(text[:int(len(text) * part)])
            env = {"HOME": str(self.home), "PATH": "{}:/usr/bin:/bin".format(self.fakes)}
            subprocess.run(["/bin/sh", str(half), "--from", str(self.out)], env=env, capture_output=True, timeout=30)
            self.assertEqual(list(self.home.iterdir()), [])

    def test_machines_it_is_not_made_for(self):
        for how, why in ((("Linux", "armv7l"), "armv7l"), (("Linux", "aarch64", "ldd (GNU libc) 2.36", "32"), "32"), (("Linux", "x86_64", "musl libc (x86_64)"), "Docker image"),
                         (("Darwin", "x86_64"), "Intel"), (("Darwin", "arm64", "", "64", "14.6"), "macOS 15"), (("FreeBSD", "amd64"), "FreeBSD")):
            with self.subTest(how):
                self.machine(*how)
                self.assertIn(why, self.install(ends=1))
                self.assertEqual(self.versions(), [])

    def test_a_mac_and_a_small_board(self):
        for how in (("Darwin", "arm64"), ("Linux", "aarch64")):
            self.machine(*how)
            self.archive("0.1.0")
            self.assertIn("arrtery-0.1.0-" + self.kind, self.install())

    def test_what_does_not_run_is_not_installed(self):
        self.archive("0.1.0", program="#!/bin/sh\necho 'error while loading shared libraries: libcurl.so.4: cannot open shared object file' >&2\nexit 127\n")
        self.assertIn("apt install libcurl4", self.install(ends=1))
        self.archive("0.1.0", folder="something-else")
        self.assertIn("something else in the archive", self.install(ends=1))
        self.assertEqual(self.versions(), [])

    def test_a_program_of_somebody_elses_stays(self):
        self.link.parent.mkdir(parents=True)
        self.link.write_text("mine")
        self.archive("0.1.0")
        self.assertIn("not something this script made", self.install(ends=1))
        self.assertEqual(self.link.read_text(), "mine")

    def test_taking_it_away_leaves_what_it_knew(self):
        self.archive("0.1.0")
        self.install()
        (self.home / ".arrtery").mkdir()
        self.assertIn("is still in ~/.arrtery", self.run_it("--remove"))
        self.assertFalse(self.base.exists() or self.link.is_symlink())
        self.assertTrue((self.home / ".arrtery").is_dir())

    def test_what_starts_it_goes_first(self):
        self.archive("0.1.0")
        self.install()
        unit = self.home / "Library/LaunchAgents/arrtery.plist"
        unit.parent.mkdir(parents=True)
        unit.write_text("<string>{}</string>".format(self.link))
        said = self.run_it("--remove", ends=1)
        self.assertIn("{} service remove".format(self.link), said)
        self.assertTrue(self.link.exists() and unit.exists())
        # Somebody else's is none of ours.
        unit.write_text("<string>/opt/other/arrtery</string>")
        self.assertIn("The program is gone", self.run_it("--remove"))

    def test_from_an_address_and_through_a_pipe(self):
        self.archive("0.1.0")
        out = str(self.out)

        class Quiet(http.server.SimpleHTTPRequestHandler):
            def __init__(self, *a):
                super().__init__(*a, directory=out)

            def log_message(self, *a):
                pass
        server = socketserver.ThreadingTCPServer(("127.0.0.1", 0), Quiet)
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        env = {"HOME": str(self.home), "PATH": "{}:/usr/bin:/bin".format(self.fakes), "TMPDIR": str(self.top)}
        r = subprocess.run(["/bin/sh", "-s", "--", "--from", "http://127.0.0.1:{}".format(server.server_address[1])], input=(ROOT / "install.sh").read_text(), env=env, capture_output=True, text=True, timeout=30)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        self.assertEqual(self.versions(), ["arrtery-0.1.0-linux-x86_64"])

    def test_it_names_what_the_packer_makes_and_where_arrtery_is_made(self):
        text = (ROOT / "install.sh").read_text()
        self.assertIn("\nrepo={}\n".format(pack.repo()), text)
        # Wherever people are sent, it is there.
        for name in subprocess.run(["git", "grep", "-lE", r"(github(usercontent)?\.com|ghcr\.io)/[a-z]+/arrtery\b"], cwd=ROOT, capture_output=True, text=True).stdout.split():
            if not name.startswith(("tests/", "tools/mock/")):
                self.assertEqual(set(re.findall(r"(?:github(?:usercontent)?\.com|ghcr\.io)/([\w-]+/arrtery)\b", (ROOT / name).read_text())), {pack.repo()}, name)
        for kind in pack.PROCESSORS:
            self.assertIn("echo " + kind, text)


class Agreeing(unittest.TestCase):
    """The installer, the packer and the program itself name the same places and files."""

    def test_an_update_from_the_app_goes_where_the_installer_puts_things(self):
        program, script = (ROOT / "server/app/installation.blood").read_text(), (ROOT / "install.sh").read_text()
        self.assertEqual(set(re.search(r"const KINDS: \[str; \d\] = \[(.*?)\]", program).group(1).replace('"', "").split(", ")), set(pack.PROCESSORS))
        for place in (".local/bin/arrtery", "/usr/local/bin/arrtery", ".arrtery.new"):
            self.assertIn(place, program)
            self.assertIn(place, script)
        for base in re.findall(r"base=(\S+)", script):
            self.assertTrue(base.endswith("/arrtery"), base)

    def test_a_release_has_the_files_that_an_update_wants(self):
        updating, release = (ROOT / "server/app/updating.blood").read_text(), (ROOT / ".github/workflows/release.yml").read_text()
        self.assertIn('"$from/SHA256SUMS"', updating)
        self.assertIn("cat ./*.sha256 | tee SHA256SUMS\n", release)
        self.assertRegex(release, r"gh release create .* SHA256SUMS\n")


class Packed(unittest.TestCase):
    """The packer, with a small program in place of ours."""
    def setUp(self):
        self.top = pathlib.Path(tempfile.mkdtemp(prefix="arrtery-pack-")).resolve()
        self.addCleanup(shutil.rmtree, self.top, ignore_errors=True)
        self.web = self.top / "web"
        (self.web / "js").mkdir(parents=True)
        (self.web / "licences.txt").write_text("everybody's")
        (self.web / "js" / "a.js").write_text("1")
        self.program = self.top / "program"
        # It says what build.json beside it says, as the real one does.
        self.program.write_text('#!/bin/sh\necho "arrtery {}"\ncat "$(dirname "$0")/build.json"\n'.format(pack.version()))
        self.program.chmod(0o755)

    def make(self, out):
        subprocess.run([sys.executable, str(ROOT / "tools/pack.py"), "--out", str(self.top / out), "--program", str(self.program), "--web", str(self.web)], check=True, capture_output=True)
        return self.top / out / "arrtery-{}.tar.gz".format(fetch.MACHINE)

    def test_all_of_it_is_there_and_says_nothing_of_whoever_packed_it(self):
        archive = self.make("a")
        with tarfile.open(archive) as tar:
            all = {m.name.partition("/")[2]: m for m in tar.getmembers()}
        self.assertEqual(set(all) - {""}, {"arrtery", "build.json", "LICENSE", "LICENCES.txt", "README.txt", "web", "web/licences.txt", "web/js", "web/js/a.js"})
        self.assertEqual({(m.uid, m.gid, m.uname, m.gname) for m in all.values()}, {(0, 0, "", "")})
        self.assertEqual(all["arrtery"].mode, 0o755)
        self.assertEqual(all["build.json"].mode, 0o644)
        self.assertEqual(archive.with_name(archive.name + ".sha256").read_text(), "{}  {}\n".format(hashlib.sha256(archive.read_bytes()).hexdigest(), archive.name))

    def test_twice_the_same_is_the_same(self):
        self.assertEqual(self.make("a").read_bytes(), self.make("b").read_bytes())


if __name__ == "__main__":
    unittest.main()
