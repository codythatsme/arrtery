"""docs/extensions.md, followed to the letter in a copy of arrtery: its files, its lines, its test, and then a doorbell that
is connected and rings in the pretend world."""
import os
import pathlib
import re
import subprocess
import sys
import unittest

import harness
from harness import ROOT, E2E

PAGE = (ROOT / "docs" / "extensions.md").read_text()


class ExtensionPage(E2E):
    starts = False

    def setUp(self):
        self.addCleanup(setattr, harness, "BIN", harness.BIN)
        super().setUp()
        self.copy = pathlib.Path(self.folder) / "copy"
        self.copy.mkdir()
        as_clone = ["cp", "-Rc"] if sys.platform == "darwin" else ["cp", "-R", "--reflink=auto"]
        for name in ("server", "tools", "docs", "workspace.blood", "package.lock", "dev", ".blood"):
            # Somebody may be building beside this, and what Blood keeps for itself comes and goes. Without some of it, it only
            # takes longer.
            subprocess.run(as_clone + [str(ROOT / name), str(self.copy / name)], check=name != ".blood", stderr=subprocess.DEVNULL if name == ".blood" else None)

    def do(self, *argv):
        env = dict(os.environ, PATH="{}/.blood/bin:{}".format(pathlib.Path.home(), os.environ["PATH"]), BLOOD_CALLS="off", NO_COLOR="1")
        env.pop("ARRTERY_IN_SLOT", None)
        r = subprocess.run(argv, cwd=self.copy, env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, timeout=600)
        self.assertEqual(r.returncode, 0, "{}\n{}".format(" ".join(argv), r.stdout[-4000:]))
        return r.stdout

    def test_whoever_follows_it_has_a_doorbell_that_rings(self):
        files = re.findall(r"(?m)^`(server/extensions/doorbell/[\w.]+)`:\n\n```blood\n(.*?)^```", PAGE, re.S)
        self.assertEqual(len(files), 3)
        for path, body in files:
            (self.copy / path).parent.mkdir(exist_ok=True)
            (self.copy / path).write_text(body)
        lines = re.findall(r"```diff\n (.*?)\n\+(.*?)\n```", PAGE)
        self.assertEqual(len(lines), 4)
        for file, (there, new) in zip(["server/app/extensions.blood"] * 3 + ["server/app/package.blood"], lines):
            text = (self.copy / file).read_text()
            self.assertEqual(text.count(there.strip()), 1, "{} has no such line any more: {}".format(file, there))
            (self.copy / file).write_text(text.replace(there.strip(), there.strip() + "\n" + new))
        self.do(sys.executable, "tools/rules.py", "packages", "words", "cuts")
        self.assertRegex(self.do("./dev", "slot", "blood", "test", "doorbell"), r"passed=[1-9]\d* failed=0")
        (self.copy / "out").mkdir()
        self.do("./dev", "slot", "blood", "build", "app.dev.main", "--dev", "-o", "out/arrtery")
        harness.BIN = str(self.copy / "out" / "arrtery")
        self.server.start()
        self.owner()
        form = {p["name"]: p["settings"] for p in self.api("GET", "/api/parts")["parts"]}["Doorbell"]
        # What is not needed is folded away, and arrtery puts something of its own there.
        self.assertEqual([s["key"] for s in form if s["needed"]], ["address", "key"])
        bell = {"part": "doorbell", "settings": {"address": self.world.address + "/hook/doorbell", "key": "x"}}
        tried = self.api("POST", "/api/connections/try", bell)
        self.assertTrue(tried["ok"], tried)
        self.assertEqual([(r["path"], r["body"]) for r in self.world.asked("hook")], [("/doorbell/say", "arrtery can reach you")])


if __name__ == "__main__":
    unittest.main()
