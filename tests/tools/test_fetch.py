"""What ./dev setup says about a Linux that lacks something. Nothing is fetched here."""
import os
import pathlib
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent.parent / "tools"))
import fetch    # noqa: E402
import pins     # noqa: E402


class Linux(unittest.TestCase):
    def setUp(self):
        self.folder = tempfile.TemporaryDirectory(prefix="arrtery-fetch-")
        self.addCleanup(self.folder.cleanup)

    def release(self, text):
        path = pathlib.Path(self.folder.name) / "os-release"
        path.write_text(text)
        return str(path)

    def test_the_names_follow_the_age_of_the_system(self):
        for text, new in (('ID=ubuntu\nVERSION_ID="24.04"\n', True), ('ID=ubuntu\nVERSION_ID="22.04"\n', False), ('ID=debian\nVERSION_ID="12"\n', False), ('ID=debian\nVERSION_ID="13"\n', True),
                          ('ID=linuxmint\nID_LIKE=ubuntu\nVERSION_ID="22"\n', False), ("ID=debian\n", True)):
            with self.subTest(text):
                self.assertEqual("libasound2t64" in fetch.apt_names(self.release(text)), new)
                self.assertEqual("libasound2" in fetch.apt_names(self.release(text)), not new)

    def test_what_is_missing_is_one_line_to_copy(self):
        there = [p for p in pins.APT if p not in ("libnss3", "libgbm1")]
        fake = pathlib.Path(self.folder.name) / "dpkg-query"
        fake.write_text("#!/bin/sh\n" + "".join("echo '{} install ok installed'\n".format(p) for p in there) + "echo 'libgbm1 deinstall ok config-files'\nexit 1\n")
        fake.chmod(0o755)
        with mock.patch.dict(os.environ, PATH=self.folder.name + os.pathsep + os.environ["PATH"]):
            self.assertEqual(fetch.apt_missing(pins.APT), ["libnss3", "libgbm1"])
            with mock.patch.object(fetch, "MACHINE", "linux-x86_64"), mock.patch.object(fetch, "apt_names", lambda: pins.APT), self.assertRaises(SystemExit) as e:
                fetch.system()
        self.assertIn("sudo apt-get install libnss3 libgbm1", str(e.exception))


if __name__ == "__main__":
    unittest.main()
