"""An evening with the app: asking for something, following it, answering what it asks, and seeing it arrive. In a real
browser, against the real server and the pretend world."""
import unittest

from harness import WEB
from test_fetching import Fetching


@unittest.skipUnless((WEB / "index.html").exists(), "the app is not built: ./dev build")
class Evening(Fetching):
    seconds = 4

    def stray(self, title):
        """Somebody puts a post into the client by themselves."""
        post = self.world("posts", title=title, look=1080)[0]
        sab, site = self.world.key("sabnzbd"), self.world.key("newznab")
        self.world.get("{}/api?mode=addurl&apikey={}&output=json&name={}".format(sab["address"], sab["key"], self.world.nzb(site, post["id"])))
        return post["name"]

    def test_from_asking_to_watching(self):
        self.api("POST", "/api/setup/step", {"at": "done"})
        self.world("posts", title="slow-thunder", trouble="locked", password="tide 42")
        self.play("evening")
        film = next(t for t in self.api("GET", "/api/titles")["titles"] if t["title"] == "Slow Thunder")
        self.assertEqual(film["status"], "here")
        self.no_strangers()


del Fetching
if __name__ == "__main__":
    unittest.main()
