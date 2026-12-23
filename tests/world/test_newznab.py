import unittest
import xml.etree.ElementTree as ET
from email.utils import parsedate_to_datetime

from case import WorldCase

NS = "{http://www.newznab.com/DTD/2010/feeds/attributes/}"


class Newznab(WorldCase):
    def find(self, site="newznab", **q):
        key = {"newznab": "pretend-newznab-key", "newznab2": "pretend-lantern-key"}[site]
        a = self.ask(self.query("/{}/api".format(site), apikey=key, **q))
        self.assertEqual(a.status, 200)
        return ET.fromstring(a.body)

    def items(self, **q):
        out = []
        for i in self.find(**q).iter("item"):
            attrs = {}
            for x in i.iter(NS + "attr"):
                attrs.setdefault(x.get("name"), []).append(x.get("value"))
            out.append((i.findtext("title"), i, attrs))
        return out

    def test_caps_needs_no_key_and_says_what_can_be_searched(self):
        caps = ET.fromstring(self.ask("/newznab/api?t=caps").body)
        self.assertIn("tvdbid", caps.find("searching/tv-search").get("supportedParams"))
        self.assertEqual(caps.find("limits").get("max"), "100")
        self.assertEqual([c.get("id") for c in caps.find("categories")], ["2000", "5000"])
        other = ET.fromstring(self.ask("/newznab2/api?t=caps").body)
        self.assertNotIn("tvdbid", other.find("searching/tv-search").get("supportedParams"))

    def test_a_wrong_key_is_an_error_inside_a_200(self):
        a = self.ask("/newznab/api?t=search&apikey=nonsense")
        self.assertEqual((a.status, ET.fromstring(a.body).get("code")), (200, "100"))

    def test_an_item_has_everything_a_source_reads(self):
        title, item, attrs = self.items(t="movie", imdbid="tt99000001", cat="2000")[-1]
        self.assertEqual(title, "The.Lighthouse.Accountant.2021.720p.WEB-DL.DDP5.1.H.264-KITE")
        self.assertEqual(attrs["category"], ["2000", "2040"])
        self.assertEqual(attrs["size"][0], item.find("enclosure").get("length"))
        self.assertGreater(int(attrs["size"][0]), 1_000_000_000)
        self.assertEqual(attrs["imdb"], ["99000001"])       # without the tt
        self.assertEqual(item.find("enclosure").get("type"), "application/x-nzb")
        self.assertEqual(parsedate_to_datetime(item.findtext("pubDate")).utcoffset().total_seconds(), 0)
        self.assertIn("apikey=pretend-newznab-key", item.findtext("link"))

    def test_searches_by_id_with_or_without_tt(self):
        self.assertEqual(len(self.items(t="movie", imdbid="99000001")), len(self.items(t="movie", imdbid="tt99000001")))
        found = self.items(t="tvsearch", tvdbid="8900001", season="1", ep="2")
        self.assertTrue(found and all("S01E02" in t for t, _, _ in found))
        packs = [t for t, _, _ in self.items(t="tvsearch", tvdbid="8900002", season="2") if ".S02." in t]
        self.assertEqual(len(packs), 3)

    def test_two_shows_with_one_name_are_mixed_up_by_words_but_not_by_id(self):
        words = {a["tvdbid"][0] for _, _, a in self.items(t="tvsearch", q="the glass parish", season="1", ep="1")}
        self.assertEqual(words, {"8900005", "8900006"})
        names = [t for t, _, _ in self.items(t="tvsearch", q="the glass parish", season="1", ep="1", cat="5040")]
        self.assertEqual(names.count("The.Glass.Parish.S01E01.720p.HDTV.x264-KITE"), 2)

    def test_a_daily_show_is_found_by_year_and_day(self):
        found = self.items(t="tvsearch", q="late with odalys finch", season="2026", ep="12/23")
        self.assertTrue(found and all("2026.12.23" in t for t, _, _ in found))

    def test_nothing_is_there_before_it_has_aired(self):
        look = lambda: self.items(t="tvsearch", tvdbid="8900001", season="3", ep="4")
        self.assertEqual(look(), [])
        self.later(15 * 60 + 44 * 60 + 500)         # it airs in 15 minutes and lasts 44
        try:
            self.assertEqual([t for t, _, _ in look()], ["The.Tidewater.Office.S03E04.720p.HDTV.x264-KITE"])
        finally:
            self.later(-(15 * 60 + 44 * 60 + 500))

    def test_pages_are_newest_first_and_do_not_overlap(self):
        a, b = self.items(t="search", limit="30"), self.items(t="search", limit="30", offset="30")
        dates = [parsedate_to_datetime(i.findtext("pubDate")) for _, i, _ in a + b]
        self.assertEqual(dates, sorted(dates, reverse=True))
        self.assertFalse({i.findtext("guid") for _, i, _ in a} & {i.findtext("guid") for _, i, _ in b})
        self.assertEqual(len(self.items(t="search", limit="5000")), 100)
        self.assertEqual(self.items(t="search", offset="100000"), [])

    def test_both_indexers_list_the_same_post_under_other_guids(self):
        name = "Copperwing.2025.720p.WEB-DL.DDP5.1.H.264-KITE"
        one, two = (next(i for t, i, _ in self.items(site=s, t="search", q="copperwing 720p") if t == name) for s in ("newznab", "newznab2"))
        self.assertNotEqual(one.findtext("guid"), two.findtext("guid"))
        self.assertTrue(two.findtext("pubDate").endswith("+0200"))
        self.assertEqual(parsedate_to_datetime(one.findtext("pubDate")), parsedate_to_datetime(two.findtext("pubDate")))
        path = lambda i: i.findtext("link")[len(self.world.base):]
        self.assertEqual(self.ask(path(one)).body, self.ask(path(two)).body)

    def test_a_post_can_be_fetched_as_an_nzb(self):
        a = self.ask(self.items(t="search", q="copperwing 720p")[0][1].findtext("link")[len(self.world.base):])
        self.assertEqual(a.headers["Content-Type"], "application/x-nzb")
        self.assertIn('filename="Copperwing.2025.720p.', a.headers["Content-Disposition"])
        nzb = ET.fromstring(a.body)
        ids = [s.text for s in nzb.iter("{http://www.newzbin.com/DTD/2003/nzb}segment")]
        self.assertEqual(len(ids), len(set(ids)))
        self.assertTrue(ids[0].endswith("@world.example"))
        self.assertEqual(self.find(t="get", id="0" * 32).get("code"), "300")
        self.assertEqual(self.find(t="get").get("code"), "200")

    def test_limits_run_out(self):
        self.control("limits", service="newznab", searches=1, grabs=0)
        try:
            self.assertEqual(self.find(t="search", q="copperwing").tag, "rss")
            self.assertEqual(self.find(t="search", q="copperwing").get("code"), "500")
            self.assertEqual(self.find(t="get", id="x").get("code"), "501")
        finally:
            self.control("limits", service="newznab", searches=None, grabs=None)

    def test_limits_are_told_as_what_was_used_and_what_is_allowed(self):
        for site, names in (("newznab", ("apicurrent", "apimax", "grabcurrent", "grabmax")), ("newznab2", ("apiCurrent", "apiMax", "grabCurrent", "grabMax"))):
            self.assertIsNone(self.find(site=site, t="search", q="copperwing").find("channel/" + NS + "apilimits"))
            self.control("limits", service=site, searches=5, grabs=3)
            try:
                told = [self.find(site=site, t="search", q="copperwing").find("channel/" + NS + "apilimits").attrib for _ in range(3)]
                self.assertEqual([[t[n] for n in names] for t in told], [["1", "5", "0", "3"], ["2", "5", "0", "3"], ["3", "5", "0", "3"]])
            finally:
                self.control("limits", service=site, searches=None, grabs=None)

    def test_the_second_indexer_knows_no_ids(self):
        self.assertEqual(self.find(site="newznab2", t="movie", imdbid="tt99000001").get("code"), "201")
        self.assertEqual(self.find(t="music").get("code"), "202")


if __name__ == "__main__":
    unittest.main()
