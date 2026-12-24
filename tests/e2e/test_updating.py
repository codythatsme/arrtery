"""Another version of arrtery: whether there is a newer one, and what becomes of the database."""
import os
import pathlib
import shutil
import sqlite3
import subprocess
import unittest

from harness import BIN, E2E

GITHUB = "/repos/codythatsme/arrtery/releases/latest"


class Newer(E2E):
    def updates(self):
        return self.api("GET", "/api/updates")

    def test_nobody_is_asked_before_the_owner_wants_it(self):
        self.world("releases", version="99.0.0")
        self.owner()
        self.assertEqual((self.updates()["tell"], self.updates()["newest"], self.updates()["looked"]), (False, None, None))
        self.world("clock", advance="3d")
        self.eventually(lambda: self.api("GET", "/api/backups")["last"])        # the same loop came by
        self.assertEqual(self.world.asked("github"), [])

    def test_once_a_day_and_only_what_is_newer(self):
        self.owner()
        self.world("releases", version="99.1.0", kind="prerelease")
        self.assertTrue(self.api("PUT", "/api/updates", {"tell": True})["tell"])
        self.eventually(lambda: self.updates()["looked"])
        self.assertIsNone(self.updates()["newest"])
        self.world("releases", version="99.0.0")
        self.world("clock", advance="25h")
        new = self.eventually(lambda: self.updates()["newest"])
        self.assertEqual((new["version"], new["link"]), ("99.0.0", "https://github.com/codythatsme/arrtery/releases/tag/v99.0.0"))
        self.assertTrue(new["at"])
        asked = self.world.asked("github")
        self.assertEqual([a["path"] for a in asked], [GITHUB] * 2)
        self.no_strangers()
        self.assertEqual(self.api("PUT", "/api/updates", {"tell": False})["newest"], None)
        self.world("clock", advance="3d")
        last = self.api("GET", "/api/backups")["last"]
        self.eventually(lambda: self.api("GET", "/api/backups")["last"] > last - 1)
        self.assertEqual(len(self.world.asked("github")), 2)

    def test_when_github_does_not_answer_nothing_is_lost_and_it_tries_again(self):
        self.owner()
        self.world("trouble", service="github", how="error")
        self.api("PUT", "/api/updates", {"tell": True})
        self.assertIn("GitHub", self.eventually(lambda: self.updates()["snag"])["said"])
        # It is nobody's trouble but GitHub's, so nothing calls for the owner.
        self.assertIsNone(self.api("GET", "/api/health")["backups"]["snag"])
        self.world("trouble", service="github", how="fine")
        self.world("releases", version="99.0.0")
        self.world("clock", advance="5h")
        self.eventually(lambda: self.updates()["newest"])
        self.assertIsNone(self.updates()["snag"])


if __name__ == "__main__":
    unittest.main()
