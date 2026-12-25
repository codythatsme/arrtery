"""Everything inside arrtery is named with its terms, and nothing goes in that nobody has looked at."""
import os
import pathlib
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..", "tools"))
import licences     # noqa: E402


def meta(folder, *crates):
    """What Cargo says of an app with these crates: (name, licence, kind of dependency, kind of target)."""
    packages = [{"id": "app", "name": "arrtery-app", "version": "0", "license": "MIT", "source": None, "manifest_path": "/x/Cargo.toml", "targets": [{"kind": ["lib"]}]}]
    deps = []
    for name, licence, kind, target in crates:
        there = pathlib.Path(folder, name)
        there.mkdir(exist_ok=True)
        packages.append({"id": name, "name": name, "version": "1.0", "license": licence, "source": "registry+x", "manifest_path": str(there / "Cargo.toml"), "targets": [{"kind": [target]}]})
        deps.append({"pkg": name, "dep_kinds": [{"kind": kind}]})
    return {"packages": packages, "resolve": {"nodes": [{"id": "app", "deps": deps}] + [{"id": c[0], "deps": []} for c in crates]}}


class Licences(unittest.TestCase):
    def setUp(self):
        t = tempfile.TemporaryDirectory()
        self.addCleanup(t.cleanup)
        self.folder = t.name

    def test_only_what_ends_up_in_the_app(self):
        m = meta(self.folder, ("in", "MIT", None, "lib"), ("builds", "GPL-3.0", "build", "lib"), ("macro", "GPL-3.0", None, "proc-macro"))
        pathlib.Path(self.folder, "in", "LICENSE-MIT").write_text("Do as you like.")
        self.assertEqual(licences.crates(m), [("in 1.0", "MIT", ["Do as you like."])])

    def test_what_nobody_has_looked_at_does_not_go_in(self):
        m = meta(self.folder, ("odd", "MIT OR SomethingElse-1.0", None, "lib"))
        pathlib.Path(self.folder, "odd", "LICENSE").write_text("x")
        with self.assertRaisesRegex(licences.Unclear, "odd 1.0"):
            licences.crates(m)

    def test_nor_does_one_without_its_text(self):
        with self.assertRaisesRegex(licences.Unclear, "brings no text"):
            licences.crates(meta(self.folder, ("bare", "MIT", None, "lib")))

    def test_one_text_for_all_it_belongs_to(self):
        self.assertEqual(list(licences.gathered([("a 1", "MIT", ["x", "y"]), ("b 1", "MIT", ["x"])])), [("x", ["a 1 (MIT)", "b 1 (MIT)"]), ("y", ["a 1 (MIT)"])])

    def test_the_real_ones(self):
        with mock.patch.dict(os.environ):
            text = licences.text()
        for name in ("SQLite 3.", "libcurl", "Blood " + licences.pins.BLOOD, "Bricolage Grotesque", "rune 0.0.1 (MIT)", "wasm-bindgen 0.2", "SIL OPEN FONT LICENSE", "UNICODE LICENSE V3", "libarchive distribution", "Marko Kreen", "Copyright (c) 2026 Anomaly"):
            self.assertIn(name.lower(), text.lower())
        self.assertNotIn(str(pathlib.Path.home()), text)
        # Whoever ported something keeps the notice that stood above it, in what people get and in the source.
        for file, notices in (("five", ["Copyright (c) 2018 Grzegorz Antoniak (http://antoniak.org)"]), ("four", ["Copyright (c) 2003-2007 Tim Kientzle", "Copyright (c) 2011 Andres Mejia"])):
            head = (licences.UNPACK / (file + ".blood")).read_text(encoding="utf-8")
            for notice in notices:
                self.assertIn(notice, text)
                self.assertIn(notice, head)


if __name__ == "__main__":
    unittest.main()
