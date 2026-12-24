"""The torrent sites and the programs that fetch from them. Shapes as in the Torznab specification, qBittorrent's wiki and Transmission's rpc-spec.md."""
import base64
import hashlib
import os
import shutil
import unittest
import urllib.parse
import xml.etree.ElementTree as ET

from case import WorldCase

from world.swarm import bdecode, bencode       # noqa: E402  (case.py knows where the world is)

KEY = "pretend-torznab-key"
NS = "{http://torznab.com/schemas/2015/feed}"


class Sites(WorldCase):
    def find(self, site="1", status=200, **q):
        a = self.ask(self.query("/torznab/{}/api".format(site), **dict({"apikey": KEY}, **q)))
        self.assertEqual(a.status, status)
        return ET.fromstring(a.body)

    def items(self, site="1", **q):
        return [(i.findtext("title"), i, {x.get("name"): x.get("value") for x in i.iter(NS + "attr")}) for i in self.find(site, **q).iter("item")]

    def follow(self, item):
        return self.ask(item.findtext("link")[len(self.world.base):])

    def test_each_site_says_what_it_can_do(self):
        one, two = (ET.fromstring(self.ask("/torznab/{}/api?t=caps".format(s)).body) for s in "12")
        self.assertIn("tvdbid", one.find("searching/tv-search").get("supportedParams"))
        self.assertNotIn("tvdbid", two.find("searching/tv-search").get("supportedParams"))
        self.assertEqual(self.find(status=401, t="search", apikey="no").get("code"), "100")
        self.assertIn("html", self.ask("/torznab/api?t=caps").text)

    def test_a_torrent_is_genuine_and_the_same_wherever_it_is_named(self):
        name = "Copperwing.2025.720p.WEB-DL.DDP5.1.H.264-KITE"
        _, item, attrs = next(i for i in self.items(t="search", q="copperwing 720p") if i[0] == name)
        self.assertGreater(int(attrs["seeders"]), 3)
        self.assertEqual((attrs["minimumratio"], attrs["minimumseedtime"], attrs["size"]), ("1.0", "259200", item.findtext("size")))
        a = self.follow(item)
        self.assertEqual(a.headers["Content-Type"], "application/x-bittorrent")
        whole = bdecode(a.body)
        self.assertEqual((whole[b"info"][b"name"], whole[b"info"][b"length"], whole[b"info"][b"private"]), ((name + ".mkv").encode(), int(attrs["size"]), 1))
        self.assertEqual(bencode(whole), a.body)
        both = {(i.findtext("jackettindexer"), x["infohash"]) for t, i, x in self.items("all", t="search", q="copperwing 720p") if t == name}
        self.assertEqual({s for s, _ in both}, {"Tide Pool", "Open Quay"})
        self.assertIn(("Tide Pool", hashlib.sha1(bencode(whole[b"info"])).hexdigest()), both)

    def test_a_public_site_leads_to_a_magnet_link(self):
        t, item, attrs = self.items("2", t="search", q="copperwing 720p")[0]
        self.assertNotIn("magneturl", attrs)
        a = self.follow(item)
        self.assertEqual(a.status, 302)
        self.assertTrue(a.headers["Location"].startswith("magnet:?xt=urn:btih:"))
        self.assertEqual({x["magneturl"][:20] for _, i, x in self.items("all", t="search", q="copperwing") if "magneturl" in x}, {"magnet:?xt=urn:btih:"})

    def test_a_season_has_its_files_and_one_of_both_kinds_has_both_ways_of_saying_so(self):
        name, item, _ = next(i for i in self.items(t="search", q="kettle s02 bluray") if ".S02." in i[0])
        info = bdecode(self.follow(item).body)[b"info"]
        self.assertEqual(info[b"meta version"], 2)
        videos = [f for f in info[b"files"] if f[b"path"][-1].endswith(b".mkv")]
        self.assertEqual(len(videos), len([k for k in info[b"file tree"] if k.endswith(b".mkv")]))
        self.assertTrue(any(f.get(b"attr") == b"p" for f in info[b"files"]))

    def test_what_is_taken_down_is_gone_and_what_is_counted_runs_out(self):
        _, item, _ = self.items(t="search", q="copperwing 720p")[0]
        link = item.findtext("link")[len(self.world.base):]
        self.assertEqual(self.ask(link.replace("link=", "link=x")).status, 404)
        self.assertEqual(self.ask(link.replace(KEY, "no")).status, 401)
        self.control("limits", service="torznab", searches=1, grabs=0)
        try:
            self.assertEqual(self.ask(link).status, 429)
            self.assertEqual(self.find(t="search").tag, "rss")
            self.assertEqual(self.find(t="search").get("code"), "500")
        finally:
            self.control("limits", service="torznab", searches=None, grabs=None)


class Fetching(WorldCase):
    """What a test of either program needs."""
    def torrent(self, words, site="tide", **change):
        post = self.world.post(self.control("posts?" + urllib.parse.urlencode({"words": words}))[0]["id"])
        for k, v in change.items():
            setattr(post, k, v)
        return self.world.swarm.of(post, site)


class Qbittorrent(Fetching):
    def setUp(self):
        self.control("qbittorrent", version="5.2.0", seconds=20, full=False, open=False, forget=1, queueing_enabled=False, max_ratio_act=0, max_ratio_enabled=False, temp_path_enabled=False)
        shutil.rmtree(os.path.join(self.home, "torrents", "qbittorrent"), ignore_errors=True)
        self.control("posts", all=1, trouble="fine")
        self.cookie = ""
        self.api("auth/login", username="admin", password="pretend-qbittorrent-password")

    def api(self, name, status=None, get=False, headers=None, **q):
        data = None if get else urllib.parse.urlencode(q).encode()
        path = "/qbittorrent/api/v2/" + name + ("?" + urllib.parse.urlencode(q) if get and q else "")
        a = self.ask(path, data, Cookie=self.cookie, **dict({} if get else {"Content_Type": "application/x-www-form-urlencoded"}, **(headers or {})))
        if a.headers.get("Set-Cookie"):
            self.cookie = a.headers["Set-Cookie"].split(";")[0]
        if status:
            self.assertEqual(a.status, status, a.text)
        return a

    def add(self, torrent, status=200, folder="one", **fields):
        fields = dict({"savepath": os.path.join(self.home, "torrents", "qbittorrent", folder)}, **fields)
        body = b"".join('--edge\r\nContent-Disposition: form-data; name="{}"\r\n\r\n{}\r\n'.format(k, v).encode() for k, v in fields.items())
        if torrent:
            body += b'--edge\r\nContent-Disposition: form-data; name="torrents"; filename="x.torrent"\r\nContent-Type: application/x-bittorrent\r\n\r\n' + torrent + b"\r\n"
        a = self.ask("/qbittorrent/api/v2/torrents/add", body + b"--edge--\r\n", Content_Type="multipart/form-data; boundary=edge", Cookie=self.cookie)
        self.assertEqual(a.status, status, a.text)
        return a

    def one(self, t):
        return next((x for x in self.api("torrents/info", get=True).json if x["hash"] == t.v1), None)

    def test_signing_in_is_as_old_as_the_program(self):
        self.assertRegex(self.cookie, r"^QBT_SID_8080=.")
        self.api("app/webapiVersion", 200, get=True)
        self.cookie = ""
        self.api("app/webapiVersion", 403, get=True)
        self.api("auth/login", 401, username="admin", password="no")
        self.api("app/version", 200, get=True, headers={"Authorization": "Bearer qbt_PretendPretendPretendPreten0"})
        self.api("app/version", 401, get=True, headers={"Referer": "http://elsewhere.example/"})
        self.control("qbittorrent", version="4.6.7")
        a = self.api("auth/login", 200, username="admin", password="no")
        self.assertEqual((a.text, a.headers.get("Set-Cookie")), ("Fails.", None))
        self.assertEqual(self.api("auth/login", 200, username="admin", password="pretend-qbittorrent-password").text, "Ok.")
        self.assertRegex(self.cookie, "^SID=.")
        for _ in range(5):
            self.api("auth/login", 200, username="admin", password="no")
        self.api("auth/login", 403, username="admin", password="pretend-qbittorrent-password")
        self.later(3700)
        self.api("auth/login", 200, username="admin", password="pretend-qbittorrent-password")

    def test_a_torrent_is_fetched_shared_and_stopped_at_its_limit(self):
        t = self.torrent("copperwing 720p")
        self.assertEqual(self.add(t.body, tags="[a-1],x", category="arrtery", ratioLimit=1.0, seedingTimeLimit=-1).json["added_torrent_ids"], [t.v1])
        self.assertEqual(self.add(t.body, 409).json["failure_count"], 1)
        at = os.path.join(self.home, "torrents", "qbittorrent", "one", t.files[0])
        self.later(10)
        x = self.one(t)
        self.assertEqual((x["state"], x["tags"], x["category"], x["total_size"]), ("downloading", "[a-1], x", "arrtery", t.size))
        self.assertAlmostEqual(x["progress"], 0.5, 1)
        self.assertEqual(os.path.getsize(at), t.size)       # as long as it will be, with nothing in it
        with open(at, "rb") as f:
            self.assertEqual(f.read(4), b"\0\0\0\0")
        self.later(20)
        x = self.one(t)
        self.assertIn(x["state"], ("uploading", "stalledUP"))
        self.assertEqual((x["amount_left"], x["seeding_time"]), (0, 10))
        with open(at, "rb") as f:
            self.assertEqual(f.read(4), b"\x1a\x45\xdf\xa3")
        self.later(5 * 86400)
        self.assertEqual(self.one(t)["state"], "stoppedUP")
        self.assertGreaterEqual(self.one(t)["ratio"], 1)
        self.api("torrents/delete", 204, hashes=t.v1, deleteFiles="true")
        self.assertEqual((self.one(t), os.path.exists(at), os.path.isdir(os.path.dirname(at))), (None, False, True))

    def test_the_second_answer_has_only_what_is_new(self):
        t = self.torrent("copperwing 720p")
        first = self.api("sync/maindata", get=True, rid=0).json
        self.assertTrue(first["full_update"])
        self.add(t.body)
        second = self.api("sync/maindata", get=True, rid=first["rid"]).json
        self.assertNotIn("full_update", second)
        self.assertEqual(second["torrents"][t.v1]["state"], "downloading")
        self.later(5)
        third = self.api("sync/maindata", get=True, rid=second["rid"]).json
        self.assertNotIn("name", third["torrents"][t.v1])
        self.assertLess(third["torrents"][t.v1]["amount_left"], t.size)
        self.api("torrents/delete", hashes=t.v1, deleteFiles="true")
        self.assertEqual(self.api("sync/maindata", get=True, rid=third["rid"]).json["torrents_removed"], [t.v1])
        self.assertTrue(self.api("sync/maindata", get=True, rid=3).json["full_update"])

    def test_a_magnet_link_finds_out_what_is_in_it_when_somebody_has_it(self):
        t, dead = self.torrent("copperwing 720p", "quay"), self.torrent("slow thunder 720p", "quay", trouble="dead")
        self.add(b"", urls=t.magnet, folder="two")
        self.add(b"", urls=dead.magnet, folder="three")
        x = self.one(t)
        self.assertEqual((x["state"], x["total_size"], self.api("torrents/files", get=True, hash=t.v1).json), ("metaDL", -1, []))
        self.api("torrents/filePrio", 409, hash=t.v1, id=0, priority=0)
        self.later(4)
        self.assertEqual([self.one(x)["state"] for x in (t, dead)], ["downloading", "metaDL"])
        self.assertEqual(self.api("torrents/files", get=True, hash=t.v1).json[0]["name"], t.files[0])

    def test_files_nobody_wants_are_not_fetched(self):
        t = self.torrent("kettle s02.720p")
        self.add(t.body, stopped="true")
        self.api("torrents/filePrio", 204, hash=t.v1, id="0|1", priority=0)
        self.api("torrents/start", 204, hashes=t.v1)
        self.later(60)
        self.assertEqual([f["progress"] for f in self.api("torrents/files", get=True, hash=t.v1).json][:3], [0, 0, 1])
        self.assertIn(self.one(t)["state"], ("uploading", "stalledUP"))
        self.assertLess(self.one(t)["size"], self.one(t)["total_size"])

    def test_trouble_with_the_disk_and_with_others(self):
        t, dead, lost = self.torrent("copperwing 720p"), self.torrent("slow thunder 720p", trouble="dead"), self.torrent("nine quiet engines 720p")
        self.control("qbittorrent", full=1)
        self.add(t.body)
        self.add(dead.body, folder="two")
        self.later(5)
        self.assertEqual([self.one(x)["state"] for x in (t, dead)], ["error", "stalledDL"])
        self.control("qbittorrent", full=0)
        self.later(5)
        self.assertEqual(self.one(t)["state"], "error")
        self.api("torrents/start", hashes=t.v1)
        self.assertEqual(self.one(t)["state"], "downloading")
        self.add(lost.body, folder="three")
        self.later(30)
        self.control("qbittorrent", lose="nine")
        self.assertEqual(self.one(lost)["state"], "missingFiles")

    def test_older_ones_have_other_words(self):
        self.control("qbittorrent", version="4.2.5")
        self.api("auth/login", username="admin", password="pretend-qbittorrent-password")
        t = self.torrent("copperwing 720p")
        self.assertEqual(self.add(t.body, tags="a", paused="true").text, "Ok.")
        x = self.one(t)
        self.assertEqual((x["state"], x["tags"]), ("pausedDL", ""))
        self.assertNotIn("seeding_time", x)
        self.api("torrents/start", 404, hashes=t.v1)
        self.api("torrents/resume", 200, hashes=t.v1)
        self.assertEqual(self.add(t.body).text, "Fails.")

    def test_a_folder_for_what_is_not_finished_and_a_line(self):
        self.control("qbittorrent", temp_path_enabled=True, queueing_enabled=True, max_active_downloads=1)
        a, b = self.torrent("copperwing 720p"), self.torrent("nine quiet engines 720p")
        self.add(a.body)
        self.add(b.body, folder="two")
        self.assertEqual([self.one(x)["state"] for x in (a, b)], ["downloading", "queuedDL"])
        self.assertTrue(self.one(a)["download_path"])
        self.later(21)
        self.assertEqual(self.one(a)["state"], "moving")
        self.later(5)
        self.assertEqual((self.one(a)["state"] in ("uploading", "stalledUP"), self.one(a)["download_path"], self.one(b)["state"]), (True, "", "downloading"))
        self.assertTrue(os.path.exists(os.path.join(self.home, "torrents", "qbittorrent", "one", a.files[0])))


class Transmission(Fetching):
    def setUp(self):
        self.control("transmission", version="4.1.0", seconds=20, days=5, full=False, open=False, forget=1, download_queue_size=5, seed_ratio_limited=False, incomplete_dir_enabled=False)
        shutil.rmtree(os.path.join(self.home, "torrents", "transmission"), ignore_errors=True)
        self.control("posts", all=1, trouble="fine")
        self.session = ""

    def rpc(self, method, old=False, status=200, **q):
        body = {"method": method, "arguments": q, "tag": 7} if old else {"jsonrpc": "2.0", "method": method, "params": q, "id": 7}
        sign_in = "Basic " + base64.b64encode(b"transmission:pretend-transmission-password").decode()
        a = self.ask("/transmission/transmission/rpc", body, Authorization=sign_in, X_Transmission_Session_Id=self.session)
        if a.status == 409 and status != 409:
            self.session = a.headers["X-Transmission-Session-Id"]
            return self.rpc(method, old, status, **q)
        self.assertEqual(a.status, status, a.text)
        return a.json if status == 200 else a

    def add(self, t, folder="one", **more):
        return self.rpc("torrent_add", metainfo=base64.b64encode(t.body).decode(), download_dir=os.path.join(self.home, "torrents", "transmission", folder), **more)

    def one(self, t, *fields):
        found = self.rpc("torrent_get", ids=[t.v1], fields=["status", "error", "left_until_done", "labels", "is_finished", "upload_ratio", "seconds_seeding"] + list(fields))["result"]["torrents"]
        return found[0] if found else None

    def test_the_first_question_is_sent_back_with_a_number(self):
        a = self.rpc("session_get", status=409)
        self.assertTrue(a.headers["X-Transmission-Session-Id"])
        self.assertEqual(a.headers["X-Transmission-Rpc-Version"], "6.0.0")
        self.assertEqual(self.ask("/transmission/transmission/rpc", {}).status, 401)
        self.assertEqual(self.rpc("session_get", fields=["rpc_version_semver", "download_dir"]), {"jsonrpc": "2.0", "id": 7, "result": {"rpc_version_semver": "6.0.0", "download_dir": os.path.join(self.home, "torrents", "transmission")}})
        self.assertEqual(self.rpc("no_such_thing")["error"]["code"], -32602)

    def test_the_older_way_has_other_names_for_the_same(self):
        for version in ("4.1.0", "3.00"):
            self.control("transmission", version=version, forget=1)
            t = self.torrent("copperwing 720p")
            a = self.rpc("torrent-add", old=True, metainfo=base64.b64encode(t.body).decode(), labels=["a"], **{"download-dir": os.path.join(self.home, "torrents", "transmission", "one")})
            self.assertEqual((a["result"], a["tag"], a["arguments"]["torrent-added"]["hashString"]), ("success", 7, t.v1))
            x = self.rpc("torrent-get", old=True, ids=[t.v1], fields=["hashString", "leftUntilDone", "labels", "files"])["arguments"]["torrents"][0]
            self.assertEqual((x["leftUntilDone"], x["labels"], x["files"][0]["bytesCompleted"]), (t.size, ["a"] if version == "4.1.0" else [], 0))
            self.assertIn("rpc-version", self.rpc("session-get", old=True)["arguments"])
        self.assertEqual(self.rpc("torrent_get", fields=["id"])["result"], "method name not recognized")

    def test_a_torrent_is_fetched_and_shared_until_somebody_says_stop(self):
        t = self.torrent("copperwing 720p")
        self.add(t, labels=["[a-1]"])
        self.assertIn("torrent_duplicate", self.add(t)["result"])
        self.later(10)
        x = self.one(t)
        self.assertEqual((x["status"], x["labels"]), (4, ["[a-1]"]))
        self.assertAlmostEqual(x["left_until_done"] / t.size, 0.5, 1)
        self.later(10 + 6 * 86400)
        x = self.one(t, "files")
        self.assertEqual((x["status"], x["seconds_seeding"], x["is_finished"], x["files"][0]["bytes_completed"]), (6, 6 * 86400, False, t.size))
        self.rpc("torrent_set", ids=[t.v1], seed_ratio_limit=1.0, seed_ratio_mode=1)
        self.later(1)
        self.assertEqual((self.one(t)["status"], self.one(t)["is_finished"]), (0, True))
        self.rpc("torrent_remove", ids=[t.v1], delete_local_data=True)
        self.assertEqual((self.one(t), os.listdir(os.path.join(self.home, "torrents", "transmission", "one"))), (None, []))

    def test_an_empty_list_of_files_is_all_of_them(self):
        t = self.torrent("kettle s02.720p")
        self.add(t, paused=True)
        self.rpc("torrent_set", ids=[t.v1], files_unwanted=[0, 1])
        self.assertEqual([f["wanted"] for f in self.one(t, "file_stats")["file_stats"]][:3], [False, False, True])
        self.rpc("torrent_set", ids=[t.v1], files_wanted=[])
        self.assertTrue(all(f["wanted"] for f in self.one(t, "file_stats")["file_stats"]))

    def test_trouble_with_the_disk_and_a_line(self):
        a, b, dead = self.torrent("copperwing 720p"), self.torrent("nine quiet engines 720p"), self.torrent("slow thunder 720p", trouble="dead")
        self.control("transmission", download_queue_size=1, full=1)
        self.add(a)
        self.add(b, "two")
        self.assertEqual((self.one(a)["status"], self.one(b)["status"]), (4, 3))
        self.later(3)
        self.assertEqual((self.one(a, "error_string")["error_string"], self.one(a)["error"], self.one(a)["status"]), ("No space left on device (28)", 3, 0))
        self.assertLess(self.rpc("free_space", path=os.path.join(self.home, "torrents", "transmission"))["result"]["size_bytes"], 10 ** 8)
        self.control("transmission", download_queue_size=5, full=0)
        self.rpc("torrent_start", ids=[a.v1])
        self.add(dead, "three")
        self.assertEqual([self.one(t, "peers_sending_to_us")["peers_sending_to_us"] for t in (a, b, dead)], [3, 3, 0])


del Fetching        # it has no tests of its own

if __name__ == "__main__":
    unittest.main()
