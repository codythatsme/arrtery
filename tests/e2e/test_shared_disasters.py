"""test_disasters.py with torrents, which stay at the client for as long as they are shared. A torrent client gets a minute to
read its list after it was started, so whoever loses that list is waited for here."""
import os
import time
import unittest

from test_disasters import TheClient


class TheSharingClient(TheClient):
    """The same with torrents, which stay at the client for as long as they are shared."""
    service = "qbittorrent"
    believed = 90           # it may be reading its list still, and gets a minute for that
    sites, grabbers = ("torznab",), ("qbittorrent",)

    def setUp(self):
        super().setUp()
        self.complete = os.path.join(self.world.home, "torrents", "qbittorrent")
        # That minute is a real one. With ten minutes passing in it, what is not listed yet would count as stuck before it counts as
        # gone, and another copy would be on its way.
        self.world("clock", pace=3)

    def client(self, **change):
        return self.world("qbittorrent", **change)

    def waiting(self):
        return [t for t in self.torrents() if not t["done"]]

    def finished(self):
        return [t for t in self.torrents() if t["done"]]

    def test_its_disk_is_full_and_somebody_else_pauses_it(self):
        self.client(seconds=20)
        a = self.ask("copperwing")
        self.at_the_client(1)
        self.client(full=True)
        self.assertIn("full", self.eventually(lambda: "full" in self.said(a).lower() and self.said(a), wait=20).lower())
        self.world("clock", advance="2d")
        time.sleep(1)
        self.client(full=False)
        self.well()


del TheClient
if __name__ == "__main__":
    unittest.main()
