"""The whole of setup in a real browser, by touch, against the real server and the pretend world."""
import os
import unittest

from harness import E2E, WEB


@unittest.skipUnless((WEB / "index.html").exists(), "the app is not built: ./dev build")
class FirstRun(E2E):
    def setUp(self):
        super().setUp()
        # As ./dev run does, and whoever packs arrtery for a box with a folder for media.
        self.server.env["ARRTERY_MEDIA"] = os.path.dirname(self.films)
        self.server.restart()

    def test_from_nothing_to_an_evening_on_the_sofa(self):
        """What somebody does who has an old and untidy collection: all of setup, with a restart in the middle of it, a
        first day, the questions only they can answer, and a look around. Every step leaves a picture in out/ui/."""
        made = self.world("mess", films=self.films, tv=self.tv)["made"]
        self.world("library", films=self.films, tv=self.tv, scan=True)
        for service in ("tmdb", "tvmaze"):
            self.world("trouble", service=service, how="slow", seconds=1)
        self.play("first-half")
        self.server.restart()
        self.play("second-half")
        robin = self.api
        robin("POST", "/api/session", {"name": "Robin", "password": "a sentence nobody knows"})
        self.assertEqual(robin("GET", "/api/state")["setup"], "done")
        self.assertLessEqual({"media_server", "source", "grabber", "subtitles"}, {c["role"] for c in robin("GET", "/api/connections")["connections"]})
        self.assertEqual(robin("GET", "/api/languages")["subtitles"], ["en", "nl"])
        self.play("third-part")
        known = robin("GET", "/api/recognition")
        self.assertEqual((known["busy"], known["unclear"], known["more"]), (False, [], 0))
        # Everything but what somebody said to leave alone.
        self.assertEqual((known["known"], known["of"]), (len(made) - 5, len(made) - 5))
        self.assertEqual(robin("GET", "/api/quality")["tv"]["size"], "small")
        self.assertTrue(any(t["title"] == "Harbour Nine" and t["year"] == 2017 for t in robin("GET", "/api/titles?words=harbour")["titles"]))
        self.no_strangers()
        self.assertEqual([line for line in self.server.tail(400).splitlines() if "problem: " in line], [])


if __name__ == "__main__":
    unittest.main()
