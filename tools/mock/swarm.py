"""Torrents: what is in one, who has it, and what a program does that fetches and shares them.

A .torrent is a genuine one, with the names and sizes of what is in the post and hashes that nobody can check: nothing here is
ever really sent. Its info hash is right. Two trackers list the same post, and as in life they are two torrents:

    tide    private. Its own torrent, with rules about sharing
    quay    public. Magnet links and nothing else

The two programs, in qbittorrent.py and transmission.py, share what is in `Client`: how files arrive, how long sharing
takes, what a full disk does. What each calls it and how it is asked is their own.
"""
import hashlib
import os
import shutil

from . import video

MB = 1048576
SITES = ("tide", "quay")
PASSKEY = "0a1b2c3d4e5f60718293a4b5c6d7e8f9"  # check: invented


def bencode(x):
    if isinstance(x, int):
        return b"i%de" % x
    if isinstance(x, str):
        x = x.encode()
    if isinstance(x, bytes):
        return b"%d:" % len(x) + x
    if isinstance(x, (list, tuple)):
        return b"l" + b"".join(bencode(i) for i in x) + b"e"
    # The keys are sorted by their bytes. Without that nobody would get the same hash.
    return b"d" + b"".join(bencode(k) + bencode(v) for k, v in sorted((k.encode() if isinstance(k, str) else k, v) for k, v in x.items())) + b"e"


def bdecode(data):
    """What a client reads. Raises ValueError for anything that is not whole."""
    def at(i):
        c = data[i:i + 1]
        if c == b"i":
            end = data.index(b"e", i)
            return int(data[i + 1:end]), end + 1
        if c == b"l":
            out, i = [], i + 1
            while data[i:i + 1] != b"e":
                x, i = at(i)
                out.append(x)
            return out, i + 1
        if c == b"d":
            out, i = {}, i + 1
            while data[i:i + 1] != b"e":
                k, i = at(i)
                out[k], i = at(i)
            return out, i + 1
        colon = data.index(b":", i)
        n = int(data[i:colon])
        if n < 0 or colon + 1 + n > len(data):
            raise ValueError("cut short")
        return data[colon + 1:colon + 1 + n], colon + 1 + n
    try:
        out, end = at(0)
    except (IndexError, RecursionError) as e:
        raise ValueError(str(e))
    if end != len(data) or not isinstance(out, dict):
        raise ValueError("not a torrent")
    return out


class Torrent:
    """One post at one tracker."""
    def __init__(self, mock, post, site):
        self.post, self.site = post, site
        sizes = post.sizes()
        inside = [(n, data, max(sizes.get(n, 0), len(data))) for n, data in post.files()]
        if post.trouble == "locked":
            inside = [(post.name + ".rar", b"Rar!\x1a\x07\x00", post.bytes)]
        self.single = len(inside) == 1
        # The folder is not in the names below when there is one file.
        self.files = [("" if self.single else post.name + "/") + n for n, _, _ in inside]
        self.data = [d for _, d, _ in inside]
        self.sizes = [s for _, _, s in inside]
        self.size = sum(self.sizes)
        piece = 4 * MB
        while self.size // piece > 4000:
            piece *= 2
        noise = lambda what, n: hashlib.shake_256((what + post.id + site).encode()).digest(n)
        info = {"name": self.files[0] if self.single else post.name, "piece length": piece, "pieces": noise("pieces", 20 * (self.size // piece + 1))}
        if site == "tide":
            info["private"] = 1
        both = post.group == "LANTRN"           # of the newer kind as well, as more and more are
        if self.single:
            info["length"] = self.size
        else:
            info["files"] = []
            for i, (n, _, s) in enumerate(inside):
                info["files"].append({"length": s, "path": n.split("/")})
                gap = -s % piece
                if both and gap and i + 1 < len(inside):
                    info["files"].append({"attr": "p", "length": gap, "path": [".pad", str(gap)]})
        if both:
            tree = {}
            for n, _, s in inside:
                folder = tree
                for part in n.split("/")[:-1]:
                    folder = folder.setdefault(part, {})
                folder[n.split("/")[-1]] = {"": {"length": s, "pieces root": noise(n, 32)}}
            info.update({"meta version": 2, "file tree": tree})
        raw = bencode(info)
        self.v1, self.v2 = hashlib.sha1(raw).hexdigest(), hashlib.sha256(raw).hexdigest() if both else ""
        self.body = bencode({"announce": "{}/torznab/announce/{}".format(mock.base, PASSKEY if site == "tide" else "open"), "created by": "arrtery mock server", "info": info})
        self.magnet = "magnet:?xt=urn:btih:{}&dn={}&tr=http%3A%2F%2Fquay.example%2Fannounce".format(self.v1, post.name.replace(" ", "+").replace("&", "%26"))

    def seeds(self):
        """Who has all of it. What a site says of that may be a day old, so it says something else."""
        return 0 if self.post.trouble == "dead" else self.post.seeds


class Swarm:
    """Every torrent there is, by its hash. They are made when somebody looks."""
    def __init__(self, mock):
        self.mock, self.made, self.by_hash = mock, {}, {}

    def of(self, post, site):
        key = (post.id, site, post.trouble, post.bytes)
        if key not in self.made:
            t = self.made[key] = Torrent(self.mock, post, site)
            self.by_hash[t.v1] = t
        return self.made[key]

    def find(self, v1):
        return self.by_hash.get(v1.lower())


class Share:
    """One torrent in a client. `torrent` is None while a magnet link has found nobody who knows what is in it."""
    def __init__(self, v1, torrent, folder, now):
        self.v1, self.torrent, self.folder, self.added, self.number = v1, torrent, folder, now, 0
        self.name = torrent.post.name if torrent else v1
        self.tags, self.category, self.stopped = [], "", False
        self.wanted, self.have = [], []
        if torrent:
            self.know(torrent)
        self.asked = 0.0                # seconds it has asked around for what is in it
        self.seconds = 0.0              # shared for so long
        self.uploaded, self.downloaded = 0.0, 0.0
        self.done_at = None
        self.ratio_limit = self.time_limit = None       # its own, in the client's own words
        self.both = False
        self.trouble = ""               # why it stands still: the client's own words
        self.lost = False               # its files are not where they were
        self.checking = 0.0             # seconds of looking at every byte that are left
        self.moving, self.final = 0.0, folder           # where its files go when all of it is there, and how long that still takes

    def know(self, torrent):
        self.torrent, self.name = torrent, torrent.post.name
        self.wanted, self.have = [True] * len(torrent.files), [0.0] * len(torrent.files)

    def left(self):
        return sum(s - h for s, h, w in zip(self.torrent.sizes, self.have, self.wanted) if w) if self.torrent else 1

    def done(self):
        return self.torrent is not None and self.left() < 1

    def ratio(self):
        got = sum(self.have)
        return self.uploaded / got if got else 0.0

    def path(self, i):
        return os.path.join(self.folder, self.torrent.files[i])


class Client:
    """What both have in common. Everything moves by the mock server's clock."""
    def __init__(self, mock, name):
        self.mock, self.name = mock, name
        self.shares = []                        # the last to be added first
        self.given = {}                         # how often it was handed each of them, also what it has forgotten since
        self.seconds = 20.0                     # how long a torrent takes to download, whatever its size
        self.days = 5.0                         # and how long until as much was given back
        self.full = False
        self.starting = False                   # it was started anew, and has not read its list to the end
        self.at = mock.now()
        self.folder = os.path.join(mock.home, "torrents", name)
        self.folder_as = None                   # what it calls that folder, when it runs in a container
        self.changed = 1
        os.makedirs(self.folder, exist_ok=True)

    def find(self, v1):
        return next((s for s in self.shares if s.v1 == v1.lower()), None)

    def listed(self):
        """What it says it has."""
        return self.shares[1:] if self.starting else self.shares

    # The simulation ---------------------------------------------------------------------------------------

    def tick(self):
        now = self.mock.now()
        passed, self.at = max(0.0, now - self.at), now
        if passed <= 0:
            return
        for s in list(self.shares):
            self.move(s, passed)
        for s in list(self.shares):
            if s.done() and not s.stopped and self.is_over(s):
                self.over(s)

    def clock_set(self, by):
        self.at += by

    def queued(self, s):
        """Whether it has to wait for others. Neither does unless its owner says how many go at once."""
        return False

    def move(self, s, left):
        while left > 0 and not s.stopped and not s.trouble and not s.lost:
            if s.checking > 0:
                step = min(left, s.checking)
                s.checking, left = s.checking - step, left - step
                continue
            if s.moving > 0:
                step = min(left, s.moving)
                s.moving, left = s.moving - step, left - step
                if s.moving <= 0:
                    self.bring(s)
                continue
            if s.torrent is None:
                # Whoever has some of it says what is in it, after a moment.
                known = self.mock.swarm.find(s.v1)
                if not known or not known.seeds():
                    return
                step = min(left, 2.0 - s.asked)
                s.asked, left = s.asked + step, left - step
                if s.asked >= 2.0:
                    s.know(known)
                    self.changed += 1
                continue
            if s.done():
                if s.done_at is None:
                    s.done_at = self.at - left
                    self.changed += 1
                    self.finished(s)
                    continue
                # Sharing never ends in the middle of a step, because nobody looks more often than that.
                s.seconds += left
                s.uploaded += sum(s.have) * left / (self.days * 86400)
                return
            if self.queued(s) or not s.torrent.seeds():
                return
            i = next(i for i, w in enumerate(s.wanted) if w and s.torrent.sizes[i] - s.have[i] >= 1)
            if self.full:
                self.disk_full(s)
                return
            speed = max(1.0, s.torrent.size / (self.seconds * (30 if s.torrent.post.trouble == "slow" else 1)))
            need = s.torrent.sizes[i] - s.have[i]
            if not os.path.exists(s.path(i)):
                # It has its name from the first byte on, and its full length: whoever looks only at that takes rubbish.
                self.write(s, i, False)
            step = min(left, need / speed)
            s.have[i] += step * speed
            s.downloaded += step * speed
            left -= step
            if s.torrent.sizes[i] - s.have[i] < 1:
                s.have[i] = float(s.torrent.sizes[i])
                self.write(s, i, True)
                self.changed += 1

    def write(self, s, i, whole):
        at = s.path(i)
        os.makedirs(os.path.dirname(at), exist_ok=True)
        with open(at, "wb") as f:
            f.write(s.torrent.data[i] if whole else b"")
            if not whole:
                f.truncate(s.torrent.sizes[i])
        if whole:
            video.grow(at, s.torrent.sizes[i])

    def finished(self, s):
        """All of it is here. One that was fetched somewhere else moves to where it belongs, and that takes a moment."""
        if s.folder != s.final:
            s.moving = 4.0

    def bring(self, s):
        for i in range(len(s.torrent.files)):
            if os.path.exists(s.path(i)):
                to = os.path.join(s.final, s.torrent.files[i])
                os.makedirs(os.path.dirname(to), exist_ok=True)
                os.replace(s.path(i), to)
        shutil.rmtree(s.folder, ignore_errors=True)
        s.folder = s.final
        self.changed += 1

    def disk_full(self, s):
        s.trouble = "No space left on device"

    def limits(self, s):
        """(ratio, seconds, whether both have to be reached). None: that is no limit."""
        return None, None, False

    def is_over(self, s):
        ratio, seconds, both = self.limits(s)
        r, t = ratio is not None and s.ratio() >= ratio, seconds is not None and s.seconds >= seconds
        return (r and t) if both else (r or t)

    def over(self, s):
        s.stopped = True
        self.changed += 1

    def remove(self, s, files):
        if s in self.shares:
            self.shares.remove(s)
        self.changed += 1
        if files and s.torrent:
            for i in range(len(s.torrent.files)):
                if os.path.exists(s.path(i)):
                    os.remove(s.path(i))
            # The folders inside of the torrent go with it. The one it was put into does not: that is how both do it.
            top = os.path.join(s.folder, s.torrent.files[0].split("/")[0])
            if not s.torrent.single and os.path.isdir(top) and not any(f for _, _, f in os.walk(top)):
                shutil.rmtree(top)

    def add(self, body, magnet, folder):
        """(the share, whether it is new), or None for what is no torrent."""
        if magnet:
            v1 = next((p[len("xt=urn:btih:"):].lower() for p in magnet.partition("?")[2].split("&") if p.lower().startswith("xt=urn:btih:")), "")
            if len(v1) != 40:
                return None
            known = None
        else:
            try:
                info = bdecode(body)[b"info"]
                v1 = hashlib.sha1(bencode(info)).hexdigest()
            except (ValueError, KeyError, TypeError):
                return None
            known = self.mock.swarm.find(v1)
        name = known.post.name if known else v1
        self.given[name] = self.given.get(name, 0) + 1
        old = self.find(v1)
        if old:
            return old, False
        s = Share(v1, known, folder, self.mock.now())
        s.unknown = {} if known or magnet else info     # somebody's own, which nobody else has
        self.shares.insert(0, s)
        self.changed += 1
        os.makedirs(folder, exist_ok=True)
        return s, True

    # Containers -----------------------------------------------------------------------------------------------

    def theirs(self, path):
        return self.folder_as.rstrip("/") + path[len(self.folder):] if self.folder_as and (path + "/").startswith(self.folder + "/") else path

    def ours(self, path):
        """Never outside of this mock server, whatever somebody asks for."""
        if self.folder_as and (path + "/").startswith(self.folder_as.rstrip("/") + "/"):
            path = self.folder + path[len(self.folder_as.rstrip("/")):]
        return self.mock.inside(path)

    # For whoever runs the mock server --------------------------------------------------------------------------------

    def set(self, change):
        for k in ("seconds", "days"):
            if k in change:
                setattr(self, k, float(change[k]))
        if "full" in change:
            self.full = str(change["full"]).lower() in ("1", "true")
        if "starting" in change:
            self.starting = str(change["starting"]).lower() in ("1", "true")
        if "folder_as" in change:
            self.folder_as = change["folder_as"] or None
        if str(change.get("forget", "")).lower() in ("1", "true"):
            self.shares = []
        for s in self.shares:
            if change.get("lose") and change["lose"].lower() in s.name.lower():
                # Its files are gone, or on a disk that is.
                s.lost = True
                for i in range(len(s.torrent.files)):
                    if os.path.exists(s.path(i)):
                        os.remove(s.path(i))
            if change.get("stop") and change["stop"].lower() in s.name.lower():
                s.stopped = True
            if change.get("check") and change["check"].lower() in s.name.lower():
                s.checking = 6.0
        self.changed += 1

    def about(self):
        return {"full": self.full, "seconds": self.seconds, "days": self.days, "folder": self.folder, "folder_as": self.folder_as, "given": self.given, "torrents": [
            {"hash": s.v1, "name": s.name, "tags": s.tags, "category": s.category, "folder": s.folder, "stopped": s.stopped, "done": s.done(), "ratio": round(s.ratio(), 3), "shared": int(s.seconds),
             "files": [{"name": n, "bytes": size, "have": int(h), "wanted": w, "whole": size - h < 1} for n, size, h, w in zip(s.torrent.files, s.torrent.sizes, s.have, s.wanted)] if s.torrent else []}
            for s in self.shares]}
