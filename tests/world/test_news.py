"""The news servers: RFC 3977 and 4643, articles that hold together, and everything that goes wrong with them."""
import hashlib
import io
import re
import socket
import ssl
import struct
import threading
import time
import unittest
import xml.etree.ElementTree as ET
import zipfile
import zlib

from case import WorldCase

NZB = "{http://www.newzbin.com/DTD/2003/nzb}"


class Reader:
    """Just enough of a client to look at what comes."""
    def __init__(self, about, paper=None, sign_in=True, password=None):
        self.line = socket.create_connection((about["address"], about["tls_port"] if paper else about["port"]), timeout=10)
        if paper:
            self.line = ssl.create_default_context(cafile=paper).wrap_socket(self.line, server_hostname="localhost")
        self.heard = b""
        self.greeting = self.hear()
        if sign_in:
            self.said = self.ask("AUTHINFO USER " + about["name"]), self.ask("AUTHINFO PASS " + (password or about["password"]))

    def send(self, *lines):
        self.line.sendall("".join(x + "\r\n" for x in lines).encode())

    def until(self, mark):
        while mark not in self.heard:
            more = self.line.recv(1 << 20)
            if not more:
                raise EOFError
            self.heard += more
        out, _, self.heard = self.heard.partition(mark)
        return out

    def hear(self):
        return self.until(b"\r\n").decode()

    def ask(self, line):
        self.send(line)
        return self.hear()

    def block(self):
        """What comes after the first line, with its dots put right."""
        if self.heard.startswith(b".\r\n"):
            self.heard = self.heard[3:]
            return b""
        return (b"\r\n" + self.until(b"\r\n.\r\n")).replace(b"\r\n..", b"\r\n.")[2:]

    def body(self, ident):
        said = self.ask("BODY <{}>".format(ident))
        return self.block() if said.startswith("222") else said

    def close(self):
        self.line.close()


def opened(article):
    """(name, size of the file, where this begins, the bytes, whether the checksum agrees) of one yEnc article."""
    lines = article.split(b"\r\n")
    begin, part, end = (dict(re.findall(r"(\w+)=(\S+)", x.decode())) for x in (lines[0], lines[1], lines[-1]))
    assert all(len(x) in (128, 129) for x in lines[2:-2]), "every line but the last is full"
    raw = re.sub(rb"=(.)", lambda m: bytes([(m.group(1)[0] - 64) % 256]), b"".join(lines[2:-1]), flags=re.S)
    data = raw.translate(bytes((i - 42) % 256 for i in range(256)))
    assert len(data) == int(end["size"]) == int(part["end"]) - int(part["begin"]) + 1
    return lines[0].split(b" name=")[1].decode(), int(begin["size"]), int(part["begin"]) - 1, data, zlib.crc32(data) == int(end["pcrc32"], 16)


class News(WorldCase):
    def setUp(self):
        self.control("news", seconds=0, limit=20, allowance=None, cuts=None, body=None, stat=None)
        self.readers = []

    def tearDown(self):
        for r in self.readers:
            r.close()
        self.ask("/world/trouble", method="DELETE")
        self.control("posts", title="copperwing", trouble="fine", password="", tells="nzb")
        self.control("articles", title="copperwing", fine=1)

    def reader(self, server="news", **more):
        r = Reader(self.control("news")[server], **more)
        self.readers.append(r)
        return r

    def post(self, words="copperwing 1080p web-dl harbr", box="zip", **change):
        """Answers the post, and its files as its list has them: [[(message id, bytes)]]. In a zip, because Python can open one."""
        p = self.control("posts?words=" + words.replace(" ", "+"))[0]
        self.control("posts/" + p["id"], box=box, **change)
        return p, self.listed(p)

    def listed(self, p, repair=False):
        """Without what is there to mend it, or only that."""
        nzb = ET.fromstring(self.world.post(p["id"]).nzb())
        up = self.world.post(p["id"]).upload()
        return [[(s.text, int(s.get("bytes"))) for s in f.iter(NZB + "segment")] for f, ours in zip(nzb.iter(NZB + "file"), up.files) if ours.repair == repair]

    def fetched(self, files, reader):
        """{name: bytes} of the whole post."""
        out = {}
        for f in files:
            for ident, _ in f:
                name, size, at, data, good = opened(reader.body(ident))
                self.assertTrue(good, ident)
                out.setdefault(name, bytearray(size))[at:at + len(data)] = data
        return {n: bytes(d) for n, d in out.items()}

    # Speaking --------------------------------------------------------------------------------------------------------

    def test_it_greets_and_says_what_it_can_do(self):
        r = self.reader(sign_in=False)
        self.assertTrue(r.greeting.startswith("200 "))
        self.assertEqual(r.ask("CAPABILITIES")[:3], "101")
        self.assertEqual(r.block().decode().split("\r\n")[:2], ["VERSION 2", "READER"])
        self.assertEqual(r.ask("BODY <a@b>")[:3], "480")
        self.assertEqual(r.ask("DATE"), "111 20261224180000")
        self.assertEqual([r.ask(x)[:3] for x in ("AUTHINFO PASS x", "AUTHINFO USER reader", "AUTHINFO PASS wrong", "AUTHINFO PASS again")], ["482", "381", "481", "482"])
        self.assertEqual([r.ask(x)[:3] for x in ("AUTHINFO USER reader", "AUTHINFO PASS pretend-news-password", "MODE READER", "GROUP alt.binaries.example", "GROUP alt.nothing", "XWHAT", "QUIT")], ["381", "281", "200", "211", "411", "500", "205"])
        self.assertTrue([e for e in self.control("requests?service=news&unknown=1") if e["method"] == "XWHAT"])
        self.assertNotIn("pretend-news-password", str(self.control("requests?service=news")))

    def test_the_same_over_an_encrypted_line(self):
        paper = self.control("news", paper=1)["paper"]
        r = self.reader(paper=paper)
        self.assertEqual(r.said[1][:3], "281")
        _, files = self.post()
        self.assertEqual(opened(r.body(files[0][0][0]))[2], 0)
        with self.assertRaises(ssl.SSLError):
            about = self.control("news")["news"]
            with socket.create_connection((about["address"], about["tls_port"]), timeout=5) as line:
                ssl.create_default_context().wrap_socket(line, server_hostname="localhost")

    def test_many_questions_at_once_are_answered_in_order(self):
        _, files = self.post()
        r = self.reader()
        some = [i for i, _ in files[0]][:6]
        r.send("STAT <{}>".format(some[0]), "BODY <{}>".format(some[0]), "BODY <nobody@world.example>", "HEAD <{}>".format(some[1]), "ARTICLE <{}>".format(some[2]), *["STAT <{}>".format(i) for i in some * 200])
        self.assertEqual(r.hear(), "223 0 <{}>".format(some[0]))
        self.assertEqual(r.hear()[:3], "222")
        self.assertEqual(opened(r.block())[2], 0)
        self.assertEqual(r.hear()[:3], "430")
        self.assertEqual(r.hear()[:3], "221")
        self.assertIn(b"Message-ID: <{}>".replace(b"{}", some[1].encode()), r.block())
        self.assertEqual(r.hear()[:3], "220")
        head, _, body = r.block().partition(b"\r\n\r\n")
        self.assertIn(b"Newsgroups: alt.binaries.example", head)
        self.assertGreater(opened(body)[2], 0)
        self.assertEqual([r.hear()[:3] for _ in range(1200)], ["223"] * 1200)

    # What is in it ------------------------------------------------------------------------------------------------------

    def test_a_post_is_whole_and_holds_what_a_client_would_leave_behind(self):
        p, files = self.post("two moons 1080p web-dl harbr")
        self.assertEqual(sum(b for f in files for _, b in f), p["bytes"], "the list says what the site says")
        got = self.fetched(files, self.reader())
        ours = self.world.post(p["id"])
        box = zipfile.ZipFile(io.BytesIO(next(d for n, d in got.items() if n.endswith(".zip"))))
        self.assertEqual([(n, box.read(n)) for n in box.namelist()], ours.files())
        self.assertEqual(self.control("news")["given"][p["name"]], {"of": 24, "articles": 24, "again": 0, "anew": 0})

    def test_a_few_that_are_fetched_again_are_told_from_all_of_it(self):
        p, files = self.post("slow thunder 1080p web-dl harbr")
        ids = [i for f in files for i, _ in f]
        given = lambda: self.control("news")["given"][p["name"]]
        half = len(ids) // 2
        for some in (ids, ids[:half], ids[half:]):
            r = self.reader()
            for i in some:
                r.body(i)
            r.line.close()
            end = time.monotonic() + 5
            while self.world.newsroom.conversations and time.monotonic() < end:
                time.sleep(0.01)
        self.assertEqual((given()["again"], given()["anew"]), (len(ids), 0), "after two ends")
        r = self.reader()
        for i in ids:
            r.body(i)
        self.assertEqual((given()["again"], given()["anew"]), (2 * len(ids), 1), "from the beginning")

    def test_what_is_there_to_mend_it_fits(self):
        """arrtery's own reader is held against these sets in server/shared/par2. Here: they are about these very files."""
        p, files = self.post("two moons 1080p web-dl harbr")
        mend = self.listed(p, repair=True)
        self.assertEqual(len(mend), 5)
        r = self.reader()
        got, sets = self.fetched(files, r), self.fetched(mend, r)
        (name, data), = got.items()
        self.assertEqual(sorted(sets), sorted(["{}{}".format(name[:-4], e) for e in (".par2", ".vol000+01.par2", ".vol001+02.par2", ".vol003+04.par2", ".vol007+02.par2")]))
        for s in sets.values():
            self.assertIn(hashlib.md5(data).digest() + hashlib.md5(data[:16384]).digest() + struct.pack("<Q", len(data)) + name.encode(), s)
        self.assertIn('.par2"', self.world.post(p["id"]).nzb().decode().replace("&quot;", '"'))

    def test_groups_pack_things_up_in_their_own_way(self):
        """What is in such archives is held against other programs in tests/world/test_archives.py."""
        r = self.reader()
        for words, second, begins in (("two moons 2160p web-dl harbr", ".part02.rar", b"Rar!\x1a\x07\x01\x00"), ("two moons 1080p bluray lantrn", ".r00", b"Rar!\x1a\x07\x00"), ("copperwing x265 crumb", ".7z.002", b"7z\xbc\xaf\x27\x1c")):
            p, files = self.post(words, box="")
            got = self.fetched(files, r)
            self.assertGreater(len(got), 10)
            first, *rest = got
            self.assertTrue(got[first].startswith(begins), words)
            self.assertTrue(rest[0].endswith(second), rest[0])
            self.assertTrue(all(n.startswith(p["name"]) for n in got))
        _, files = self.post("tansu 1080p", box="")
        (name, data), = self.fetched(files, r).items()
        self.assertEqual((name[-4:], data[:4]), (".mkv", b"\x1a\x45\xdf\xa3"))

    def test_a_group_that_hides_every_name(self):
        p, files = self.post("slow thunder 2013 mossy")
        files = files + self.listed(p, repair=True)
        self.assertEqual(sum(b for f in files for _, b in f), p["bytes"], "nobody can tell which are for repairs")
        listed = self.world.post(p["id"]).nzb().decode().split("<file", 1)[1]
        got = self.fetched(files, self.reader())
        for said in [listed] + list(got):
            for word in ("Thunder", ".zip", "par2"):
                self.assertNotIn(word, said)
        self.assertEqual(next(iter(got.values()))[:4], b"PK\x03\x04")

    def test_who_says_the_password(self):
        word = lambda p: re.findall('type="password">([^<]*)', self.world.post(p["id"]).nzb().decode())
        at_site = lambda p: re.findall('name="password" value="([^"]*)"', self.ask(self.query("/newznab/api", t="search", q=p["name"], apikey="pretend-newznab-key")).text)[-1:]
        for change, listed, site in ((dict(password="sesame"), ["sesame"], ["1"]), (dict(password="sesame", tells="site"), [], ["sesame"]), (dict(password="sesame", trouble="locked"), [], ["1"])):
            p, files = self.post(**change)
            self.assertEqual((word(p), at_site(p)), (listed, site))
            box = zipfile.ZipFile(io.BytesIO(next(iter(self.fetched(files, self.reader()).values()))))
            name = box.namelist()[0]
            with self.assertRaises((RuntimeError, NotImplementedError)):
                box.read(name)

    def test_a_large_one_is_made_while_it_is_sent(self):
        self.control("posts/new", name="Copperwing.2025.1080p.WEB.H264-WHOLE", title="copperwing", group="WHOLE", bytes=12_000_000, whole=1)
        p, files = self.post("copperwing whole", box="")
        self.assertEqual((len(files), len(files[0])), (1, 17))
        (name, data), = self.fetched(files, self.reader()).items()
        self.assertEqual((name, len(data)), ("Copperwing.2025.1080p.WEB.H264-WHOLE.mkv", 12_000_000))
        self.assertGreater(len(zlib.compress(data[1_000_000:2_000_000], 1)), 990_000, "it cannot be made smaller")
        self.assertEqual(data[:4], b"\x1a\x45\xdf\xa3")
        # One element after the other up to the very end, as a player would go through it.
        at = data.index(b"\xec", 200_000)
        self.assertEqual(at + 9 + (struct.unpack(">Q", data[at + 1:at + 9])[0] & (1 << 56) - 1), len(data))

    def test_a_large_one_in_an_archive_has_something_to_mend_it_with(self):
        p = self.control("posts/new", name="Copperwing.2025.1080p.WEB.H264-BOXED", title="copperwing", group="BOXED", bytes=9_000_000, whole=1, box="zip")
        (about,) = self.control("posts/{}?nzb=1".format(p["id"]))
        self.assertEqual(about["nzb"], self.world.post(p["id"]).nzb().decode())
        (name, data), = self.fetched(self.listed(p), self.reader()).items()
        with zipfile.ZipFile(io.BytesIO(data)) as box:
            self.assertEqual({n: hashlib.md5(box.read(n)).hexdigest() for n in box.namelist()}, about["inside"])
            self.assertEqual([i.file_size for i in box.infolist()], [9_000_000])
        self.assertEqual(len(self.listed(p, repair=True)), 3)

    def test_one_kind_of_archive_really_packs_what_is_in_it(self):
        for box, as_it_is in (("7z", True), ("7z-packed", False)):
            p, files = self.post(box=box)
            some = self.world.post(p["id"]).files()[0][1][5000:5100]
            self.assertEqual(some in b"".join(self.fetched(files, self.reader()).values()), as_it_is, box)

    # What goes wrong with articles ------------------------------------------------------------------------------------------

    def there(self, files, server="news"):
        r = self.reader(server)
        return [r.ask("STAT <{}>".format(i))[:3] == "223" for f in files for i, _ in f]

    def test_one_that_is_gone_has_its_first_third(self):
        _, files = self.post(trouble="dead")
        for server in ("news", "news2"):
            there = self.there(files, server)
            self.assertEqual((there[:8], any(there[9:])), ([True] * 8, False))

    def test_some_are_missing_at_one_server_and_not_at_the_other(self):
        p, files = self.post()
        self.control("articles/" + p["id"], lacks=5, server="news")
        self.assertEqual((self.there(files).count(False), self.there(files, "news2").count(False)), (5, 0))
        self.control("articles/" + p["id"], fine=1, lacks="25%", row=1)
        there = self.there(files)
        first = there.index(False)
        self.assertEqual((there.count(False), there[first:first + 6], self.there(files, "news2")), (6, [False] * 6, there))

    def test_damage_with_a_checksum_that_says_so_and_one_that_does_not(self):
        p, files = self.post()
        for crc in ("right", "wrong"):
            self.control("articles/" + p["id"], fine=1, spoil=3, crc=crc)
            r = self.reader()
            checks = [opened(r.body(i))[4] for f in files for i, _ in f]
            self.assertEqual(checks.count(False), 0 if crc == "right" else 3)
            self.control("articles/" + p["id"], fine=1, spoil=3, crc=crc, server="news2")
            self.assertTrue(all(opened(r.body(i))[4] for f in files for i, _ in f), "the other one has them as they were")
            self.control("articles/" + p["id"], fine=1)
        # One that cannot be repaired looks well until it is opened.
        _, files = self.post(trouble="damaged")
        box = zipfile.ZipFile(io.BytesIO(next(iter(self.fetched(files, self.reader()).values()))))
        with self.assertRaises(zipfile.BadZipFile):
            box.read(box.namelist()[0])

    def test_it_is_taken_down_while_somebody_fetches_it(self):
        self.control("posts/new", name="Copperwing.2025.1080p.WEB.H264-BRIEF", title="copperwing", group="BRIEF", bytes=5_000_000_000, posted="2026-12-01")
        p, files = self.post("copperwing brief")
        self.control("articles/" + p["id"], gone_after=10)
        r = self.reader()
        got = [r.body(i) for f in files for i, _ in f]
        self.assertEqual([isinstance(x, bytes) for x in got], [True] * 10 + [False] * (len(got) - 10))
        self.assertTrue(got[10].startswith("430"))

    def test_one_is_refused_and_all_others_are_handed_out(self):
        p, files = self.post()
        self.control("articles/" + p["id"], refused="502 temporarily unavailable")
        r = self.reader()
        self.assertEqual(r.body(files[0][0][0]), "502 temporarily unavailable")
        self.assertTrue(all(self.there(files)), "asked whether it has them it says yes")
        _, others = self.post("slow thunder")
        self.assertIsInstance(r.body(others[0][0][0]), bytes)
        self.control("articles/" + p["id"], refused="none")
        self.assertIsInstance(r.body(files[0][0][0]), bytes)

    def test_a_young_one_is_not_everywhere_yet(self):
        self.control("posts/new", name="Copperwing.2025.1080p.WEB.H264-FRESH", title="copperwing", group="FRESH", bytes=5_000_000_000)
        p, files = self.post("copperwing fresh")
        self.control("articles/" + p["id"], young="10m")
        try:
            for minutes, here, other in ((0, 0, 0), (5, 16, 8), (5, 24, 16), (10, 24, 24)):
                self.later(minutes * 60)
                self.assertEqual((self.there(files).count(True), self.there(files, "news2").count(True)), (here, other))
        finally:
            self.control("clock", set="2026-12-24T18:00:00Z")
            for s in self.world.news.values():
                s.latest = 0

    # What goes wrong with servers --------------------------------------------------------------------------------------------

    def test_too_many_connections(self):
        self.control("news", server="news2", limit=2)
        a, b = self.reader("news2"), self.reader("news2")
        c = self.reader("news2")
        self.assertEqual([x.said[1][:3] for x in (a, b, c)], ["281", "281", "502"])
        with self.assertRaises((EOFError, OSError)):
            c.ask("DATE")
        b.close()
        self.eventually(lambda: self.control("news")["news2"]["open"] == 1)
        self.assertEqual(self.reader("news2").said[1][:3], "281")
        self.assertEqual(self.control("news")["news2"]["most_open"], 2)

    def eventually(self, look):
        end = time.monotonic() + 5
        while not look():
            self.assertLess(time.monotonic(), end)
            time.sleep(0.01)

    def test_an_allowance_runs_out_in_the_middle(self):
        self.control("news", server="news2", allowance=30_000)
        _, files = self.post()
        r = self.reader("news2")
        got = []
        with self.assertRaises((EOFError, OSError)):
            for i, _ in files[0]:
                got.append(r.body(i))
        self.assertEqual([isinstance(x, bytes) for x in got], [True] * (len(got) - 1) + [False])
        self.assertEqual((len(got) < len(files[0]), got[-1], self.reader("news2").said[1]), (True, "502 Your block is used up", "502 Your block is used up"))
        self.assertEqual(self.reader("news").said[1][:3], "281")

    def test_it_refuses_the_password_goes_away_breaks_off_or_says_nothing(self):
        _, files = self.post()
        there = self.reader()
        self.control("trouble", service="news", how="refuse")
        self.assertEqual(self.reader().said[1][:3], "481")
        self.assertEqual(there.ask("DATE")[:3], "481")
        self.control("trouble", service="news", how="busy")
        self.assertEqual(self.reader().said[1][:3], "502")
        self.control("trouble", service="news", how="away")
        with self.assertRaises((EOFError, OSError)):
            self.reader()
        self.control("trouble", service="news", how="fine")
        self.control("news", server="news", cuts=2)
        r = self.reader()
        for i, _ in files[0][:2]:
            self.assertIsInstance(r.body(i), bytes)
        with self.assertRaises((EOFError, OSError)):
            r.body(files[0][2][0])
        self.control("news", server="news", cuts=None)
        r = self.reader()
        # Many let everybody in, and then say what is wrong each time they are asked for something.
        self.control("news", server="news", body="502 Download limit reached", stat="500 What?")
        ident = files[0][0][0]
        self.assertEqual((r.ask("BODY <{}>".format(ident)), r.ask("STAT <{}>".format(ident))), ("502 Download limit reached", "500 What?"))
        self.assertEqual(self.reader().said[-1][:3], "281")
        self.control("news", server="news", body="none", stat="none")
        self.assertEqual(r.ask("STAT <{}>".format(ident))[:3], "223")
        self.control("trouble", service="news", how="hang")
        r.line.settimeout(0.3)
        with self.assertRaises(socket.timeout):
            r.ask("DATE")
        self.control("trouble", service="news", how="fine")

    # How fast ------------------------------------------------------------------------------------------------------------

    def test_a_line_is_as_thin_as_somebody_says_and_is_shared(self):
        self.control("news", seconds=24)
        p, files = self.post()
        ids = [i for i, _ in files[0]]
        a, b = self.reader(), self.reader()
        a.send("BODY <{}>".format(ids[0]))
        b.send("BODY <{}>".format(ids[1]))
        time.sleep(0.2)
        # Two at once, each a second long: after one second both are half there, and after two whole.
        self.later(1.2)
        a.line.settimeout(0.3)
        with self.assertRaises(socket.timeout):
            a.until(b"\r\n.\r\n")
        a.line.settimeout(10)
        self.assertGreater(len(a.heard), 3000)
        self.later(1)
        for r in (a, b):
            self.assertTrue(r.until(b"\r\n.\r\n").startswith(b"222"))
        # It gets faster in the middle of something.
        self.control("news", seconds=100_000)
        a.send("BODY <{}>".format(ids[3]))
        time.sleep(0.1)
        self.control("news", seconds=0)
        self.assertTrue(a.until(b"\r\n.\r\n").startswith(b"222"))
        self.control("news", seconds=24)
        # Nobody asks for anything for a while, and then it takes as long as ever.
        self.control("clock", run=True)
        self.control("clock", pace=50)
        time.sleep(0.5)
        self.control("clock", pace=1)
        self.control("clock", stop=True)
        r = self.reader()
        r.send("BODY <{}>".format(ids[2]))
        r.line.settimeout(0.3)
        with self.assertRaises(socket.timeout):
            r.until(b"\r\n.\r\n")
        # An hour that passes at once is long enough for all of it.
        r = self.reader()
        r.send(*["BODY <{}>".format(i) for i in ids])
        time.sleep(0.1)
        self.later(3600)
        for _ in ids:
            self.assertEqual(r.hear()[:3], "222")
            r.block()

    def test_it_is_fast_enough_not_to_be_what_a_test_waits_for(self):
        self.control("posts/new", name="Copperwing.2025.1080p.WEB.H264-FAST", title="copperwing", group="FAST", bytes=60_000_000, whole=1)
        _, files = self.post("copperwing fast")
        ids = [i for i, _ in files[0]]
        took = []

        def fetch(some):
            r = self.reader()
            r.send(*["BODY <{}>".format(i) for i in some])
            for _ in some:
                r.hear()
                took.append(len(r.until(b"\r\n.\r\n")))
        began = time.monotonic()
        all = [threading.Thread(target=fetch, args=(ids[n::4],)) for n in range(4)]
        for t in all:
            t.start()
        for t in all:
            t.join()
        speed = sum(took) / (time.monotonic() - began) / 1e6
        self.assertEqual(len(took), len(ids))
        print("four connections: {:.0f} MB/s".format(speed))
        self.assertGreater(speed, 20)


if __name__ == "__main__":
    unittest.main()
