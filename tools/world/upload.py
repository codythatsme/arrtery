"""A post as it lies on a news server: files, each cut into articles, and the list of them that an indexer hands out.

What is inside is about 200 KB for each video, whatever the post says it comes to: the list and the indexers say the large
number, and the articles are as small as what is in them. A development build of arrtery takes such a video for the real one,
because it says who made it. A post that is `whole` is really as large as it says: its noise is made while it is sent, a piece
at a time.

People have habits here as well: some post RAR 5 in volumes, some RAR 4 with its old names, some 7z cut in pieces, and some
the video as it is. MOSSY hides every name: neither the list nor an article says what anything is called.
"""
import collections
import hashlib
import random
import re
import threading
import zlib

from . import boxes, video

ARTICLE = 716_800               # what most programs put into one article
PIECES = 24                     # into so many a small post is cut, so that there is something to lack
ESCAPED = bytes((i + 42) % 256 for i in range(256))
LINE = re.compile(rb"(?s).{127}(?:=.|.)|.+")
ID = re.compile(r"<([0-9a-f]{20})\.(\d+)\.(\d+)@world\.example>")
HABITS = {"LANTRN": "rar4", "MOSSY": "rar-shut", "CRUMB": "7z", "[Tansu]": "plain"}


class Noise:
    """Bytes that nobody can make smaller, as many as somebody wants, and never all of them at once."""
    BLOCK = 1 << 20

    def __init__(self, seed, size):
        self.block, self.size = hashlib.shake_256(str(seed).encode()).digest(self.BLOCK), size

    def __len__(self):
        return self.size

    def read(self, a, b):
        out = []
        while a < min(b, self.size):
            n, at = divmod(a, self.BLOCK)
            # Each megabyte begins somewhere else in it, so that no two are alike.
            turn = (at + n * 7919) % self.BLOCK
            some = min(b, self.size) - a
            some = min(some, self.BLOCK - at, self.BLOCK - turn)
            out.append(self.block[turn:turn + some])
            a += some
        return b"".join(out)


class Rope:
    """Pieces one after the other, read as if they were one."""
    def __init__(self, pieces):
        self.pieces = [p for p in pieces if len(p)]
        self.size = sum(len(p) for p in self.pieces)

    def __len__(self):
        return self.size

    def read(self, a, b):
        out, at = [], 0
        for p in self.pieces:
            if a < at + len(p) and b > at:
                x, y = max(0, a - at), min(len(p), b - at)
                out.append(p.read(x, y) if hasattr(p, "read") else p[x:y])
            at += len(p)
        return b"".join(out)

    def crc(self):
        crc = 0
        for a in range(0, self.size, 4 << 20):
            crc = zlib.crc32(self.read(a, a + (4 << 20)), crc)
        return crc


class File:
    """One file of a post, as the articles call it."""
    def __init__(self, name, data, grain, repair=False):
        self.name, self.data, self.grain, self.repair = name, data if isinstance(data, Rope) else Rope([data]), grain, repair
        self.parts = max(1, -(-len(self.data) // grain))

    def span(self, part):
        return (part - 1) * self.grain, min(part * self.grain, len(self.data))


class Upload:
    def __init__(self, post):
        self.post, self.claims = post, {}
        hidden, content = post.group == "MOSSY", self.inside(post)
        total = sum(len(d) for _, d in content)
        password = post.password or ("nobody knows" if post.trouble == "locked" else "")
        kind = post.box or ("plain" if post.whole and not password else HABITS.get(post.group, "rar"))
        if kind == "plain" and password:
            kind = "rar"
        base = hashlib.md5((post.id + "hidden").encode()).hexdigest() if hidden else post.name
        if kind == "plain":
            files = [(n.rsplit("/", 1)[-1], d) for n, d in content]
        else:
            files = boxes.BOXES[kind]([(n, d.read(0, len(d)) if isinstance(d, Rope) else d) for n, d in content], base, password, max(5000, total // 11))
        # Nobody posts these beside a video that lies there as it is. Of something large there are fewer, because counting them
        # out takes a second for sixty megabytes.
        mend = [] if kind == "plain" else boxes.repair(files, base, 3 if post.whole else 9)
        if hidden:
            files, mend = ([(hashlib.md5((base + n).encode()).hexdigest(), d) for n, d in some] for some in (files, mend))
        grain = ARTICLE if post.whole else max(2000, -(-sum(len(d) for _, d in files) // PIECES))
        self.files = [File(n, d, grain) for n, d in files] + [File(n, d, grain, True) for n, d in mend]
        self.articles = [(i, n) for i, f in enumerate(self.files, 1) for n in range(1, f.parts + 1)]
        self.order = {a: i for i, a in enumerate(self.articles)}
        self.needed = sum(f.parts for f in self.files if not f.repair)
        self.hidden = hidden
        self.share(post.bytes, [a for a in self.articles if hidden or not self.files[a[0] - 1].repair])

    @staticmethod
    def inside(post):
        if not post.whole:
            return post.files()
        name, head = next((n, d) for n, d in post.files() if n.endswith(".mkv"))
        rest = max(0, post.bytes - len(head) - 9)
        return [(name, Rope([head, b"\xec" + (1 << 56 | rest).to_bytes(8, "big"), Noise(post.id, rest)]))]

    def share(self, bytes, counted):
        """What the list says each article comes to: together what the post says."""
        size = lambda a: (lambda x, y: y - x)(*self.files[a[0] - 1].span(a[1]))
        all = max(1, sum(size(a) for a in counted))
        self.claims = {a: size(a) * bytes // all for a in self.articles}
        self.claims[counted[-1]] += bytes - sum(self.claims[a] for a in counted)
        self.size = sum(size(a) for a in self.articles)

    def subject(self, i, f):
        count, end = len(self.files), "yEnc (1/{})".format(f.parts)
        if self.post.group == "KITE":
            return '"{}" {} {}'.format(f.name, end, len(f.data))
        if self.hidden:
            return "{} [{}/{}] - {}".format(f.name[:16], i, count, end)
        return '[{:02d}/{:02d}] - "{}" {}'.format(i, count, f.name, end)

    def nzb(self):
        """The message ids are what makes two posts the same post, whoever lists them."""
        esc = lambda s: s.replace("&", "&amp;").replace("<", "&lt;").replace('"', "&quot;")
        p = self.post
        meta = '  <meta type="title">{}</meta>\n'.format(esc(p.name))
        if p.password and p.trouble != "locked" and p.tells == "nzb":      # a locked one is locked because nobody says how to open it
            meta += '  <meta type="password">{}</meta>\n'.format(esc(p.password))
        out = []
        for i, f in enumerate(self.files, 1):
            segments = "".join('      <segment bytes="{}" number="{}">{}.{:02d}.{}@world.example</segment>\n'.format(self.claims[i, n], n, p.id, i, n) for n in range(1, f.parts + 1))
            out.append('  <file poster="nobody &lt;nobody@example.com&gt;" date="{}" subject="{}">\n    <groups>\n      <group>alt.binaries.example</group>\n'
                       '    </groups>\n    <segments>\n{}    </segments>\n  </file>\n'.format(int(p.posted), esc(self.subject(i, f)), segments))
        return ('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE nzb PUBLIC "-//newzBin//DTD NZB 1.1//EN" "http://www.newzbin.com/DTD/nzb/nzb-1.1.dtd">\n'
                '<nzb xmlns="http://www.newzbin.com/DTD/2003/nzb">\n <head>\n{} </head>\n{}</nzb>\n'.format(meta, "".join(out))).encode()

    def body(self, i, n, spoil=""):
        """One article, yEnc as http://www.yenc.org/yenc-draft.1.3.txt has it, dots doubled as NNTP wants them. `spoil`: some of
        its bytes are not what was posted. "right": and its checksum is of those, so that only repairing shows it. "wrong": the
        checksum is of what was posted."""
        f = self.files[i - 1]
        a, b = f.span(n)
        data = f.data.read(a, b)
        crc = zlib.crc32(data)
        if spoil:
            at = random.Random("{}.{}".format(i, n)).randrange(max(1, len(data) - 40))
            data = data[:at] + bytes(x ^ 0x5A for x in data[at:at + 40]) + data[at + 40:]
            if spoil == "right":
                crc = zlib.crc32(data)
        text = data.translate(ESCAPED).replace(b"=", b"=}").replace(b"\0", b"=@").replace(b"\n", b"=J").replace(b"\r", b"=M")
        text = b"\r\n".join(LINE.findall(text)).replace(b"\r\n.", b"\r\n..")
        head = "=ybegin part={} total={} line=128 size={} name={}\r\n=ypart begin={} end={}\r\n".format(n, f.parts, len(f.data), f.name, a + 1, b)
        return b"".join([head.encode(), b"." if text[:1] == b"." else b"", text, "\r\n=yend size={} part={} pcrc32={:08x}\r\n".format(b - a, n, crc).encode()])


class Uploads:
    """The last few that somebody asked for: making one takes some milliseconds, and it is asked for in pieces."""
    MOST = 24

    def __init__(self):
        self.kept, self.lock = collections.OrderedDict(), threading.Lock()

    def of(self, post):
        key = (post.id, post.trouble, post.password, post.tells, post.bytes, post.whole, post.box)
        with self.lock:
            had = self.kept.get(key)
            if had is None:
                had = self.kept[key] = Upload(post)
                if len(self.kept) > self.MOST:
                    self.kept.popitem(last=False)
            self.kept.move_to_end(key)
            return had


UPLOADS = Uploads()
