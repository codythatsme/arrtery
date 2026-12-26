"""The list of releases, as https://docs.github.com/en/rest/releases/releases#get-the-latest-release has it."""
import os
import unittest

from case import MockCase

LATEST = "/at/api.github.com/repos/someone/arrtery/releases/latest"
FILES = "/at/github.com/someone/arrtery/releases/download/"


class Github(MockCase):
    def tearDown(self):
        self.ask("/mock/releases", method="DELETE")

    def test_the_latest_is_neither_a_draft_nor_a_try_out(self):
        self.assertEqual(self.ask(LATEST, User_Agent="x").status, 404)
        for version, kind in (("0.2.0", ""), ("0.3.0", "prerelease"), ("0.4.0", "draft")):
            self.control("releases", version=version, kind=kind)
        a = self.ask(LATEST, User_Agent="x").json
        self.assertEqual((a["tag_name"], a["html_url"], a["draft"], a["prerelease"]), ("v0.2.0", "https://github.com/someone/arrtery/releases/tag/v0.2.0", False, False))
        self.assertEqual([r["tag_name"] for r in self.ask(LATEST.rsplit("/", 1)[0], User_Agent="x").json], ["v0.3.0", "v0.2.0"])

    def test_it_wants_to_know_who_asks(self):
        self.assertEqual(self.ask(LATEST, User_Agent="").status, 403)

    def test_a_file_is_on_another_host_and_comes_in_parts(self):
        there = os.path.join(self.home, "release")
        os.makedirs(there, exist_ok=True)
        with open(os.path.join(there, "SHA256SUMS"), "w") as f:
            f.write("0123456789")
        self.control("releases", version="0.2.0", files=there)
        self.control("releases", version="0.3.0", files=there, kind="draft")
        a = self.ask(FILES + "v0.2.0/SHA256SUMS", User_Agent="x")
        self.assertEqual(a.status, 302)
        self.assertTrue(a.headers["Location"].startswith(self.mock.base + "/at/release-assets.githubusercontent.com/"), a.headers["Location"])
        asset = a.headers["Location"][len(self.mock.base):]
        self.assertEqual(self.ask(asset, User_Agent="x").text, "0123456789")
        part = self.ask(asset, User_Agent="x", Range="bytes=4-7")
        self.assertEqual((part.status, part.text, part.headers["Content-Range"]), (206, "4567", "bytes 4-7/10"))
        part = self.ask(asset, User_Agent="x", Range="bytes=8-99")
        self.assertEqual((part.status, part.text, part.headers["Content-Range"]), (206, "89", "bytes 8-9/10"))
        self.assertEqual(self.ask(asset, User_Agent="x", Range="bytes=10-19").status, 416)
        self.assertEqual(self.ask(asset.split("?")[0], User_Agent="x").status, 404)
        for other in ("v0.2.0/missing", "v0.3.0/SHA256SUMS", "v0.4.0/SHA256SUMS", "v0.2.0/..%2F..%2Fclock"):
            self.assertEqual(self.ask(FILES + other, User_Agent="x").status, 404, other)


del MockCase


if __name__ == "__main__":
    unittest.main()
