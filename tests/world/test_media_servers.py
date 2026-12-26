import os
import shutil
import unittest
import urllib.parse
import xml.etree.ElementTree as ET

from case import WorldCase

TOKEN = "pretend-plex-token"


class MediaServer(WorldCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.films, cls.tv = os.path.join(cls.home, "media", "films"), os.path.join(cls.home, "media", "tv")

    def setUp(self):
        shutil.rmtree(os.path.join(self.home, "media"), ignore_errors=True)
        self.control("shelve", folder=self.films, titles=["slow-thunder", "harbour-nine-2017", "harbour-nine-2025", "two-moons"])
        self.control("shelve", folder=self.tv, titles=["kettle-and-co", "beekeepers-route-9", "glass-parish-2021"])
        self.control("library", films=self.films, tv=self.tv)

    def tearDown(self):
        self.ask("/world/watching", method="DELETE")
        self.world.plex.library.past.clear()
        self.world.jellyfin.library.past.clear()


class Plex(MediaServer):
    def plex(self, path, /, method=None, token=TOKEN, **q):
        a = self.ask("/plex" + path + ("?" + urllib.parse.urlencode(q) if q else ""), method=method, Accept="application/json", X_Plex_Token=token)
        self.assertEqual(a.status, 200, a.text)
        return a.json["MediaContainer"] if a.body else None

    def test_it_is_xml_unless_asked_for_json(self):
        a = self.ask("/plex/identity")
        self.assertEqual(ET.fromstring(a.body).get("machineIdentifier"), "pretend-plex-machine")
        self.assertEqual(self.plex("/identity")["claimed"], True)
        self.control("watching", who="imke", unit="slow-thunder")
        xml = ET.fromstring(self.ask("/plex/status/sessions?X-Plex-Token=" + TOKEN).body)
        self.assertEqual([c.tag for c in xml], ["Video"])
        self.assertEqual({c.tag for c in xml[0]}, {"Media", "User", "Player", "Session"})
        shows = ET.fromstring(self.ask("/plex/library/sections/2/all?X-Plex-Token=" + TOKEN).body)
        self.assertEqual({c.tag for c in shows}, {"Directory"})

    def test_a_wrong_token_is_401_and_a_guest_may_not_see_who_is_watching(self):
        self.assertEqual(self.ask("/plex/library/sections?X-Plex-Token=no").status, 401)
        self.assertEqual(self.ask("/plex/library/sections").status, 401)
        guest = self.world.plextv.token(self.world.person("imke"))
        self.assertEqual(self.ask("/plex/status/sessions?X-Plex-Token=" + guest).status, 403)

    def test_nobody_watching_has_no_list_at_all(self):
        self.assertEqual(self.plex("/status/sessions"), {"size": 0})

    def test_a_session(self):
        self.control("watching", who="teodor", unit="kettle-and-co/s02e03", at=600, player="Phone", away=True, delivery="convert", sound="convert", kbps=3000)
        self.later(60)
        s = self.plex("/status/sessions")["Metadata"][0]
        self.assertEqual((s["type"], s["grandparentTitle"], s["parentIndex"], s["index"], s["viewOffset"]), ("episode", "Kettle & Co.", 2, 3, 660_000))
        self.assertEqual((s["User"]["title"], s["Player"]["title"], s["Player"]["state"], s["Player"]["local"], s["Session"]), ("teodorv", "Phone", "playing", False, {"id": s["Session"]["id"], "bandwidth": 3000, "location": "wan"}))
        self.assertIsInstance(s["User"]["id"], str)
        self.assertEqual(s["TranscodeSession"]["videoDecision"], "transcode")
        self.assertEqual(s["Media"][0]["Part"][0]["decision"], "transcode")
        self.assertTrue(s["Media"][0]["Part"][0]["file"].endswith("Kettle & Co. - S02E03 - {}.mkv".format(s["title"])))
        self.assertNotIn("Guid", s)     # a session never says; the item does

    def test_pausing_holds_the_place_and_watching_to_the_end_is_remembered(self):
        watching = self.control("watching", who="rowan", unit="slow-thunder", at=1000)["id"]
        self.control("watching/" + watching, paused=True)
        self.later(500)
        s = self.plex("/status/sessions")["Metadata"][0]
        self.assertEqual((s["viewOffset"], s["Player"]["state"], s["User"]["id"]), (1_000_000, "paused", "1"))     # the owner is account 1
        self.control("watching/" + watching, paused=False)
        self.later(126 * 60)
        self.assertEqual(self.plex("/status/sessions")["size"], 0)
        h = self.plex("/status/sessions/history/all")["Metadata"]
        self.assertEqual([(x["title"], x["accountID"], x["type"]) for x in h], [("Slow Thunder", 1, "movie")])

    def test_stopping_early_is_not_a_play(self):
        self.control("watching", who="rowan", unit="slow-thunder", at=1000)
        self.ask("/world/watching", method="DELETE")
        self.assertEqual(self.plex("/status/sessions/history/all")["size"], 0)

    def test_history_since_and_by_pages(self):
        for day in range(1, 8):
            self.control("watched", who="imke", unit="kettle-and-co/s01e0{}".format(day), at="2026-12-0{}T20:00:00Z".format(day))
        since = 1796500800      # 2026-12-05T20:00:00Z
        a = self.ask("/plex/status/sessions/history/all?sort=viewedAt:asc&viewedAt%3E={}".format(since), Accept="application/json", X_Plex_Token=TOKEN).json["MediaContainer"]
        self.assertEqual([x["index"] for x in a["Metadata"]], [5, 6, 7])
        page = self.plex("/status/sessions/history/all", **{"X-Plex-Container-Start": 2, "X-Plex-Container-Size": 2, "sort": "viewedAt:desc"})
        self.assertEqual((page["totalSize"], page["offset"], [x["index"] for x in page["Metadata"]]), (7, 2, [5, 4]))

    def test_libraries_and_outside_ids(self):
        sections = self.plex("/library/sections")["Directory"]
        self.assertEqual([(s["key"], s["type"], s["Location"][0]["path"]) for s in sections], [("1", "movie", self.films), ("2", "show", self.tv)])
        films = self.plex("/library/sections/1/all")["Metadata"]
        self.assertEqual({(f["title"], f["year"]) for f in films}, {("Slow Thunder", 2013), ("Harbour Nine", 2017), ("Harbour Nine", 2025), ("Two Moons over Kessel", 2022)})
        one = next(f for f in films if f["year"] == 2025)
        self.assertNotIn("Guid", one)
        self.assertEqual(self.plex(one["key"])["Metadata"][0]["Guid"][:2], [{"id": "imdb://tt99000010"}, {"id": "tmdb://9000010"}])
        show = next(s for s in self.plex("/library/sections/2/all")["Metadata"] if s["title"].startswith("Beekeepers"))
        self.assertEqual([s["title"] for s in self.plex(show["key"])["Metadata"]], ["Specials", "Season 1"])
        self.assertEqual(show["leafCount"], 10)

    def test_a_new_file_shows_up_only_after_that_folder_is_scanned(self):
        folder = os.path.join(self.films, "Copperwing (2025)")
        self.control("shelve", folder=self.films, titles=["copperwing"])
        titles = lambda: [f["title"] for f in self.plex("/library/sections/1/all")["Metadata"]]
        self.later(3600)
        self.assertNotIn("Copperwing", titles())
        self.plex("/library/sections/1/refresh", path="/somewhere/else")
        self.later(5)
        self.assertNotIn("Copperwing", titles())
        self.plex("/library/sections/1/refresh", path=folder)
        self.assertNotIn("Copperwing", titles())        # it answers before it has looked
        self.later(2)
        self.assertIn("Copperwing", titles())
        for f in os.listdir(folder):
            os.remove(os.path.join(folder, f))
        self.plex("/library/sections/1/refresh", method="POST", path=folder)
        self.later(2)
        self.assertNotIn("Copperwing", titles())

    def test_the_name_of_a_file_is_not_a_folder_to_look_into(self):
        path = os.path.join(self.films, "Slow Thunder (2013)", "Slow Thunder (2013) 1080p.mkv")
        self.plex("/library/sections/1/refresh", method="POST", path=path)
        self.later(3)
        self.assertIn("Slow Thunder", [f["title"] for f in self.plex("/library/sections/1/all")["Metadata"]])

    def test_a_library_can_be_asked_for_the_newest_and_by_name(self):
        """"Media Queries" on https://developer.plex.tv/pms/: text is "contains", and what belongs to the show has "show." before it."""
        self.later(3600)
        self.control("shelve", folder=self.films, titles=["copperwing"])
        self.control("library", scan=True)
        titles = lambda **q: [f["title"] for f in self.plex("/library/sections/1/all", type=1, **q).get("Metadata", [])]
        self.assertEqual(titles(sort="updatedAt:desc")[0], "Copperwing")
        self.assertEqual(titles(title="thunder"), ["Slow Thunder"])
        self.assertEqual(titles(title="nothing like it"), [])
        one = self.plex("/library/sections/2/all", type=4, **{"show.title": "kettle", "season.index": 2, "episode.index": 3})["Metadata"]
        self.assertEqual([(e["parentIndex"], e["index"]) for e in one], [(2, 3)])

    def test_a_list_has_the_numbers_of_others_only_for_who_asks(self):
        ids = lambda **q: [f.get("Guid") for f in self.plex("/library/sections/1/all", type=1, **q)["Metadata"]]
        self.assertEqual(set(map(bool, ids())), {False})
        self.assertIn([{"id": "imdb://tt99000010"}, {"id": "tmdb://9000010"}, {"id": "tvdb://8900010"}], ids(includeGuids=1))

    def test_its_owner_can_say_what_something_is(self):
        """The folder is called like another show, and somebody has put that right."""
        self.control("files", folder=self.tv, title="riksby", **{"as": "The Ward/Season {s}/{e:02d}.mkv"})
        self.control("library", scan=True, takes={os.path.join(self.tv, "The Ward"): "riksby"})
        shows = {e["grandparentTitle"] for e in self.plex("/library/sections/2/all", type=4)["Metadata"] if "/The Ward/" in e["Media"][0]["Part"][0]["file"]}
        self.assertEqual(shows, {"Riksby"})

    def test_the_credits_are_only_told_to_who_asks(self):
        key = self.plex("/library/sections/1/all")["Metadata"][0]["key"]
        self.assertNotIn("Marker", self.plex(key)["Metadata"][0])
        film = self.plex(key, includeMarkers=1)["Metadata"][0]
        self.assertEqual([(m["type"], m["final"], m["startTimeOffset"]) for m in film["Marker"]], [("credits", True, film["duration"] * 19 // 20)])

    def test_numbers_change_when_the_library_is_made_again(self):
        number = lambda: next(f for f in self.plex("/library/sections/1/all")["Metadata"] if f["title"] == "Slow Thunder")["ratingKey"]
        self.control("watched", who="imke", unit="slow-thunder", at="2026-12-20T20:00:00Z")
        before = number()
        self.control("library", renumber=True)
        self.assertNotEqual(before, number())
        self.assertEqual(self.ask("/plex/library/metadata/{}?X-Plex-Token={}".format(before, TOKEN)).status, 404)
        self.assertEqual(self.plex("/status/sessions/history/all")["Metadata"][0]["ratingKey"], number())

    def test_a_server_in_a_container_calls_the_folder_something_else(self):
        self.control("library", films=self.films, films_as="/data/films", server="plex")
        self.assertEqual(self.plex("/library/sections")["Directory"][0]["Location"][0]["path"], "/data/films")
        self.control("shelve", folder=self.films, titles=["button-museum"])
        self.plex("/library/sections/1/refresh", path="/data/films/Midnight at the Button Museum (2025)")
        self.later(2)
        files = [f["Media"][0]["Part"][0]["file"] for f in self.plex("/library/sections/1/all")["Metadata"]]
        self.assertIn("/data/films/Midnight at the Button Museum (2025)/Midnight at the Button Museum (2025) 1080p.mkv", files)

    def test_one_on_windows_writes_every_path_its_own_way(self):
        self.control("library", films=self.films, films_as="D:\\Films", server="plex")
        self.assertEqual(self.plex("/library/sections")["Directory"][0]["Location"][0]["path"], "D:\\Films")
        self.control("shelve", folder=self.films, titles=["button-museum"])
        self.plex("/library/sections/1/refresh", path="D:\\Films\\Midnight at the Button Museum (2025)")
        self.later(2)
        files = [f["Media"][0]["Part"][0]["file"] for f in self.plex("/library/sections/1/all")["Metadata"]]
        self.assertIn("D:\\Films\\Midnight at the Button Museum (2025)\\Midnight at the Button Museum (2025) 1080p.mkv", files)

    def test_it_may_have_a_name_of_its_own_for_a_title(self):
        self.addCleanup(self.control, "library", calls={"slow-thunder": None, "kettle-and-co": None})
        self.control("library", calls={"slow-thunder": "Thunder, Slowly", "kettle-and-co": "Kettle"})
        self.assertIn("Thunder, Slowly", [f["title"] for f in self.plex("/library/sections/1/all")["Metadata"]])
        self.assertIn("Kettle", {e["grandparentTitle"] for e in self.plex("/library/sections/2/all", type=4)["Metadata"]})


class PlexTv(MediaServer):
    def tv_(self, host, path, data=None, method=None, token=TOKEN, **headers):
        if token:
            headers["X_Plex_Token"] = token
        return self.ask("/at/{}{}".format(host, path), data, method, Accept="application/json", **headers)

    def test_signing_in_with_a_pin(self):
        self.assertEqual(self.tv_("plex.tv", "/api/v2/pins?strong=true", b"", token=None).status, 400)
        a = self.tv_("plex.tv", "/api/v2/pins?strong=true", b"", token=None, X_Plex_Client_Identifier="test", X_Plex_Product="arrtery")
        self.assertEqual((a.status, a.json["authToken"], len(a.json["code"]), a.json["product"]), (201, None, 25, "arrtery"))
        look = lambda: self.tv_("plex.tv", "/api/v2/pins/{}".format(a.json["id"]), token=None, X_Plex_Client_Identifier="test")
        self.assertIsNone(look().json["authToken"])
        self.assertEqual(self.control("signin", service="plex", who="rowan", code=a.json["code"]), {"let_in": 1})
        token = look().json["authToken"]
        self.assertEqual(self.tv_("plex.tv", "/api/v2/user", token=token).json["username"], "rowanhale")
        self.later(1801)
        self.assertEqual(look().status, 404)
        self.assertEqual(self.tv_("plex.tv", "/api/v2/user", token="old").status, 401)

    def test_the_sign_in_page_names_everybody(self):
        page = self.ask("/at/app.plex.tv/auth").text
        self.assertIn('data-who="imke"', page)

    def test_servers_with_an_address_that_does_not_answer_first(self):
        server = self.tv_("plex.tv", "/api/v2/resources?includeHttps=1").json[0]
        self.assertEqual((server["provides"], server["owned"], server["clientIdentifier"]), ("server", True, "pretend-plex-machine"))
        self.assertEqual([c["uri"] for c in server["connections"]], ["http://192.0.2.10:32400", self.world.base + "/plex"])

    def test_people(self):
        self.assertEqual(len(self.tv_("plex.tv", "/api/v2/friends").json), 4)
        users = ET.fromstring(self.tv_("plex.tv", "/api/users").body)       # XML whatever you ask for
        self.assertEqual({u.get("username") for u in users.iter("User")}, {"imke.osei", "teodorv", "sunnivapell", "mireledask"})

    def test_ones_own_watchlist_in_pages_without_ids(self):
        for t in ("copperwing", "paper-comets", "ice-factory"):
            self.control("watchlist", who="rowan", title=t)
        url = "/library/sections/watchlist/all?X-Plex-Container-Start={}&X-Plex-Container-Size={}"
        a = self.tv_("discover.provider.plex.tv", url.format(0, 2)).json["MediaContainer"]
        self.assertEqual((a["totalSize"], a["size"], [m["title"] for m in a["Metadata"]]), (3, 2, ["Children of the Ice Factory", "Paper Comets"]))
        self.assertNotIn("Guid", a["Metadata"][0])
        self.assertEqual(self.tv_("discover.provider.plex.tv", url.format(0, 50)).status, 400)
        self.assertNotIn("Metadata", self.tv_("discover.provider.plex.tv", url.format(10, 20)).json["MediaContainer"])
        whole = self.tv_("discover.provider.plex.tv", "/library/metadata/" + a["Metadata"][1]["ratingKey"]).json["MediaContainer"]["Metadata"][0]
        self.assertIn({"id": "tvdb://8900004"}, whole["Guid"])

    def test_a_title_nobody_has_put_numbers_to_yet(self):
        first = lambda path: self.tv_("discover.provider.plex.tv", path).json["MediaContainer"]["Metadata"][0]
        self.control("watchlist", who="rowan", title="copperwing", nameless=True)
        key = first("/library/sections/watchlist/all")["ratingKey"]
        self.assertNotIn("Guid", first("/library/metadata/" + key))
        self.control("watchlist", who="rowan", title="copperwing", nameless=False)
        self.assertIn("Guid", first("/library/metadata/" + key))

    def test_friends_watchlists(self):
        for who, t in (("imke", "harbour-nine-2025"), ("imke", "moth-department"), ("teodor", "o")):
            self.control("watchlist", who=who, title=t)
        q = lambda query, **v: self.tv_("community.plex.tv", "/api", {"query": query, "variables": v}).json["data"]
        friends = {f["user"]["username"]: f["user"]["id"] for f in q("query GetAllFriends { allFriendsV2 { user { id username } } }")["allFriendsV2"]}
        found = q("query GetWatchlistHub ($uuid: ID!) { user(id: $uuid) { watchlist { nodes { id title type } } } }", uuid=friends["imke.osei"], first=1)["user"]["watchlist"]
        self.assertEqual(([(n["title"], n["type"]) for n in found["nodes"]], found["pageInfo"]["hasNextPage"]), ([("The Moth Department", "SHOW")], True))
        more = q("query { user { watchlist } }", uuid=friends["imke.osei"], first=1, after=found["pageInfo"]["endCursor"])["user"]["watchlist"]
        self.assertEqual([n["title"] for n in more["nodes"]], ["Harbour Nine"])

    def test_feeds(self):
        self.control("watchlist", who="mirele", title="whale-post-office")
        self.control("watchlist", who="mirele", title="grandmother-moon")
        feed = self.ask("/at/rss.plex.tv/pretend-feed-friends?format=json").json
        first, second = feed["items"][:2]
        self.assertEqual((first["title"], first["category"]), ("Grandmother Versus the Moon (2024)", "movie"))
        self.assertIn("tmdb://9000013", first["guids"])
        self.assertFalse([g for g in second["guids"] if g.startswith("tmdb")])      # not every item has every id
        xml = ET.fromstring(self.ask("/at/rss.plex.tv/pretend-feed-friends").body)
        self.assertEqual(xml.findtext("channel/item/guid"), "imdb://tt99000013")
        self.assertEqual(self.ask("/at/rss.plex.tv/somebody-else").status, 404)


class Jellyfin(MediaServer):
    def jelly(self, path, data=None, method=None, key="pretend-jellyfin-key"):
        return self.ask("/jellyfin" + path, data, method, Authorization='MediaBrowser Token="{}"'.format(key))

    def test_the_key_goes_in_two_places_and_no_longer_in_the_others(self):
        self.assertEqual(self.ask("/jellyfin/System/Info/Public").json["ProductName"], "Jellyfin Server")
        self.assertEqual(self.ask("/jellyfin/System/Info").status, 401)
        self.assertEqual(self.jelly("/System/Info").status, 200)
        self.assertEqual(self.ask("/jellyfin/System/Info?ApiKey=pretend-jellyfin-key").status, 200)
        old = [lambda: self.ask("/jellyfin/System/Info", X_Emby_Token="pretend-jellyfin-key"), lambda: self.ask("/jellyfin/System/Info", X_MediaBrowser_Token="pretend-jellyfin-key"),
               lambda: self.ask("/jellyfin/System/Info?api_key=pretend-jellyfin-key"), lambda: self.ask("/jellyfin/System/Info", X_Emby_Authorization='MediaBrowser Token="pretend-jellyfin-key"')]
        self.assertEqual([ask().status for ask in old], [401] * 4)
        self.control("library", old_keys=1)
        try:
            self.assertEqual([ask().status for ask in old], [200] * 4)
        finally:
            self.control("library", old_keys=0)

    def test_signing_in(self):
        who = 'MediaBrowser Client="arrtery", Device="test", DeviceId="1", Version="0"'
        ask = lambda pw: self.ask("/jellyfin/Users/AuthenticateByName", {"Username": "rowanhale", "Pw": pw}, Authorization=who)
        self.assertEqual(ask("wrong").status, 401)
        token = ask("pretend-password").json["AccessToken"]
        self.assertEqual(self.jelly("/Users/Me", key=token).json["Name"], "rowanhale")
        q = self.ask("/jellyfin/QuickConnect/Initiate", b"").json
        look = lambda: self.ask("/jellyfin/QuickConnect/Connect?secret=" + q["Secret"]).json["Authenticated"]
        self.assertFalse(look())
        self.control("signin", service="jellyfin", who="imke", code=q["Code"])
        self.assertTrue(look())
        self.assertEqual(self.ask("/jellyfin/Users/AuthenticateWithQuickConnect", {"Secret": q["Secret"]}).json["User"]["Name"], "imke.osei")

    def test_sessions_include_people_who_are_not_watching(self):
        self.control("watching", server="jellyfin", who="sunniva", unit="kettle-and-co/s01e02", at=90, delivery="convert")
        all_ = self.jelly("/Sessions").json
        self.assertEqual(len(all_), 2)
        s, = [s for s in all_ if "NowPlayingItem" in s]
        self.assertEqual((s["UserName"], s["PlayState"]["PositionTicks"], s["PlayState"]["PlayMethod"]), ("sunnivapell", 900_000_000, "Transcode"))
        item = s["NowPlayingItem"]
        self.assertEqual((item["Type"], item["SeriesName"], item["ParentIndexNumber"], item["IndexNumber"], item["RunTimeTicks"]), ("Episode", "Kettle & Co.", 1, 2, 28 * 60 * 10_000_000))
        self.assertRegex(s["LastActivityDate"], r"^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{7}Z$")

    def test_items_say_no_more_than_asked(self):
        plain = self.jelly("/Items?recursive=true&includeItemTypes=Movie").json
        self.assertEqual(plain["TotalRecordCount"], 4)
        self.assertNotIn("Path", plain["Items"][0])
        full = self.jelly("/Items?recursive=true&includeItemTypes=Movie&fields=Path,ProviderIds&limit=1").json
        self.assertEqual((len(full["Items"]), full["TotalRecordCount"]), (1, 4))
        self.assertTrue(full["Items"][0]["Path"].startswith(self.films))
        self.assertIn("Tmdb", full["Items"][0]["ProviderIds"])
        self.assertEqual({i["Type"] for i in self.jelly("/Items").json["Items"]}, {"CollectionFolder"})

    def test_items_of_one_show_the_newest_and_where_the_credits_begin(self):
        """`parentId`, `parentIndexNumber`, `indexNumber`, `sortBy` and /MediaSegments are in the OpenAPI document."""
        show, = [i for i in self.jelly("/Items?recursive=true&includeItemTypes=Series&searchTerm=kettle").json["Items"]]
        one = self.jelly("/Items?recursive=true&includeItemTypes=Episode&parentIndexNumber=2&indexNumber=3&parentId=" + show["Id"]).json["Items"]
        self.assertEqual([(e["SeriesName"], e["ParentIndexNumber"], e["IndexNumber"]) for e in one], [("Kettle & Co.", 2, 3)])
        outro, = self.jelly("/MediaSegments/{}?includeSegmentTypes=Outro".format(one[0]["Id"])).json["Items"]
        self.assertEqual((outro["Type"], outro["StartTicks"]), ("Outro", one[0]["RunTimeTicks"] * 19 // 20))
        self.later(3600)
        self.control("shelve", folder=self.films, titles=["copperwing"])
        self.control("library", scan=True)
        self.assertEqual(self.jelly("/Items?recursive=true&includeItemTypes=Movie&sortBy=DateCreated&sortOrder=Descending&limit=1").json["Items"][0]["Name"], "Copperwing")

    def test_a_session_says_what_is_heard_and_read(self):
        self.control("watching", server="jellyfin", who="imke", unit="slow-thunder", captions="nl")
        s, = [s for s in self.jelly("/Sessions").json if "NowPlayingItem" in s]
        self.assertEqual(s["NowPlayingItem"]["MediaStreams"][s["PlayState"]["SubtitleStreamIndex"]]["Language"], "dut")

    def test_being_told_about_a_file(self):
        self.control("shelve", folder=self.films, titles=["marrow-and-tin"])
        path = os.path.join(self.films, "Marrow & Tin (2023)", "Marrow & Tin (2023) 1080p.mkv")
        self.assertEqual(self.jelly("/Library/Media/Updated", {"Updates": [{"Path": path, "UpdateType": "Created"}]}).status, 204)
        names = lambda: [i["Name"] for i in self.jelly("/Items?recursive=true&includeItemTypes=Movie").json["Items"]]
        self.assertNotIn("Marrow & Tin", names())
        self.later(3)
        self.assertIn("Marrow & Tin", names())

    def test_what_somebody_has_watched(self):
        self.control("watched", server="jellyfin", who="imke", unit="slow-thunder", at="2026-12-20T20:00:00Z")
        imke = next(u for u in self.jelly("/Users").json if u["Name"] == "imke.osei")
        seen = self.jelly("/Items?recursive=true&filters=IsPlayed&userId=" + imke["Id"]).json["Items"]
        self.assertEqual([(i["Name"], i["UserData"]["PlayCount"], i["UserData"]["LastPlayedDate"]) for i in seen], [("Slow Thunder", 1, "2026-12-20T20:00:00.0000000Z")])


del MediaServer, WorldCase


if __name__ == "__main__":
    unittest.main()
