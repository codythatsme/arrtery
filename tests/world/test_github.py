"""The list of releases, as https://docs.github.com/en/rest/releases/releases#get-the-latest-release has it."""
import unittest

from case import WorldCase

LATEST = "/at/api.github.com/repos/someone/arrtery/releases/latest"


class Github(WorldCase):
    def tearDown(self):
        self.ask("/world/releases", method="DELETE")

    def test_the_latest_is_neither_a_draft_nor_a_try_out(self):
        self.assertEqual(self.ask(LATEST, User_Agent="x").status, 404)
        for version, kind in (("0.2.0", ""), ("0.3.0", "prerelease"), ("0.4.0", "draft")):
            self.control("releases", version=version, kind=kind)
        a = self.ask(LATEST, User_Agent="x").json
        self.assertEqual((a["tag_name"], a["html_url"], a["draft"], a["prerelease"]), ("v0.2.0", "https://github.com/someone/arrtery/releases/tag/v0.2.0", False, False))
        self.assertEqual([r["tag_name"] for r in self.ask(LATEST.rsplit("/", 1)[0], User_Agent="x").json], ["v0.3.0", "v0.2.0"])

    def test_it_wants_to_know_who_asks(self):
        self.assertEqual(self.ask(LATEST, User_Agent="").status, 403)


del WorldCase


if __name__ == "__main__":
    unittest.main()
