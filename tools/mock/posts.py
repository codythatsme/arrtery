"""What has been posted: release names, sizes, ages, and what is really inside each one.

Groups are invented and have habits, because real ones do:
    HARBR   tidy web copies, names every episode
    LANTRN  discs, bigger and later
    KITE    fast; for shows with two countings it uses the other one, without the episode's name
    CRUMB   small x265 copies
    MOSSY   file names inside are scrambled
    [Tansu] anime, counted from the first episode ever, with a checksum in the name
"""
import hashlib
import random
import re

from . import upload, video
from .catalogue import DAY

GB = 1_000_000_000
# GB for an hour of picture.
RATE = {(2160, "BluRay"): 26, (2160, "WEB-DL"): 9.5, (1080, "BluRay"): 8.5, (1080, "WEB-DL"): 3.1, (1080, "WEBRip"): 1.3,
        (720, "WEB-DL"): 1.4, (720, "HDTV"): 1.2, (720, "WEBRip"): 0.6, (480, "HDTV"): 0.5, (480, "CAM"): 0.7}
TONGUE = {"da": "DANISH", "fr": "FRENCH", "ja": "JAPANESE", "de": "GERMAN", "sv": "SWEDISH", "no": "NORWEGIAN", "es": "SPANISH"}
TROUBLES = ("dead", "damaged", "locked", "slow", "fake")


class Post:
    def __init__(self, name, title, units, height, source, group, posted, *, bytes=None, seed="", files=None, password="", pack=None,
                 sites=("newznab", "newznab2", "tide", "quay")):
        self.name, self.title, self.units, self.height, self.source, self.group = name, title, units, height, source, group
        self.posted, self.password, self.pack, self.sites = posted, password, pack, sites
        self.id = hashlib.sha1("|".join((name, title.key, seed)).encode()).hexdigest()[:20]
        luck = random.Random(self.id)
        minutes = sum(u.minutes for u in units) or title.minutes
        self.bytes = bytes or int(RATE[height, source] * GB * minutes / 60 * luck.uniform(0.88, 1.12))
        self.grabs = luck.randint(3, 900)
        self.parts = luck.randint(30, 90)
        self.seeds = random.Random("seeds" + self.id).randint(4, 300)       # who shares it, where it is a torrent
        self.trouble = None         # one of TROUBLES, set by whoever runs the mock server
        self.tells = "nzb"          # who says the password: the list itself, or only the "site"
        self.box = ""               # the kind of archive, when not that of its group. "plain": none
        self.whole = False          # it is really as large as it says
        self.harm = Harm()          # what is wrong with single articles
        self._files = files

    def files(self):
        """[(name, bytes)]: what is left when it has been unpacked."""
        if self._files is not None:
            return [(n, b if isinstance(b, bytes) else b.encode()) for n, b in self._files]
        if self.trouble == "fake":
            return [(self.name + ".mkv", video.matroska(self.id, 1.5, self.height, title="visit example.com")),
                    ("READ ME FIRST.txt", b"To watch this film, open the player.\n")]
        out = []
        sound = [self.title.language]
        if self.title.language != "en" and self.height == 2160:
            sound.append("en")
        captions = ["en"] if self.group in ("LANTRN", "[Tansu]") else []
        groups = [self.units[i:i + 2] for i in range(0, len(self.units), 2)] if self.title.kind == "show" and self.title.pairs else [[u] for u in self.units]
        for i, units in enumerate(groups):
            name = self.name if len(groups) == 1 else self.each(units)
            if self.group == "MOSSY":
                name = hashlib.md5((self.id + str(i)).encode()).hexdigest()
            out.append((name + ".mkv", video.matroska(self.id + str(i), sum(u.minutes for u in units), self.height, sound, captions, name)))
        if self.group in ("HARBR", "LANTRN"):
            out.append((self.name.lower() + ".nfo", "{}\n\nposted by nobody, for nobody\n".format(self.name).encode()))
        if self.group == "LANTRN" and self.title.kind == "film":
            out.append(("Sample/sample-{}.mkv".format(self.name.lower()), video.matroska(self.id + "sample", 1, self.height, sound, (), "sample", 60_000)))
        return out

    def sizes(self, files=None):
        """How long each video is on disk: together they are what the post says. A clip that only claims to be the film stays
        as short as it is, and so does a sample. `files`: for whoever has made them already."""
        videos = [n for n, data in files or self.files() if n.endswith(".mkv") and not n.startswith("Sample/")]
        return {} if self.trouble == "fake" or self._files is not None else {n: self.bytes // len(videos) for n in videos}

    def each(self, units):
        """The name of one file inside a season pack."""
        if self.pack is None:
            return self.name
        return self.pack(units)

    def upload(self):
        """What lies on the news servers."""
        return upload.UPLOADS.of(self)

    def nzb(self):
        return self.upload().nzb()

    def about(self, now):
        return {"id": self.id, "name": self.name, "title": self.title.key, "units": [u.key for u in self.units], "resolution": self.height,
                "source": self.source, "group": self.group, "bytes": self.bytes, "posted": int(self.posted), "out": self.posted <= now,
                "trouble": self.trouble, "password": self.password, "tells": self.tells, "seeds": self.seeds, "sites": list(self.sites), "whole": self.whole, "harm": self.harm.about()}


class Harm:
    """What is wrong with single articles, for whoever fetches them one by one. An article is (file, part), counted from 1."""
    def __init__(self):
        self.lacks = {}             # by server, or "all": the articles it does not have
        self.spoilt = {}            # by server, or "all": {article: "right" or "wrong", what its checksum is then}
        self.gone_after = None      # so many of them were handed out, and then somebody had the rest taken down
        self.young = 0              # so many seconds until all of them have arrived everywhere
        self.refused = None         # what a server says to whoever asks for one of them, though it hands out all others

    def about(self):
        return {"lacks": {k: len(v) for k, v in self.lacks.items()}, "spoilt": {k: len(v) for k, v in self.spoilt.items()}, "gone_after": self.gone_after, "young": self.young, "refused": self.refused}


SCENE = str.maketrans({"ø": "oe", "ö": "o", "å": "aa", "ä": "ae", "ü": "ue", "é": "e", "è": "e", "ñ": "n", "æ": "ae", "ß": "ss",
                       "Ø": "Oe", "Ö": "O", "Å": "Aa", "Ä": "Ae", "Ü": "Ue", "'": None, "’": None, ",": None, ":": None, "!": None, "?": None})


def dotted(text):
    text = text.replace("&", "and").translate(SCENE)
    return re.sub(r"\.+", ".", re.sub(r"[\s_/]+", ".", text)).strip(".")


def make(catalogue):
    out = []
    for f in catalogue.films:
        out += _film(f)
    for s in catalogue.shows:
        out += (_daily(s) if s.daily else _show(s))
    return out


def _film(f):
    u, tongue = f.units, TONGUE.get(f.language, "")
    base = dotted(f.title) + ".{}".format(f.year)
    own = dotted(f.romaji or f.original) + ".{}".format(f.year)
    word = "." + tongue if tongue else ""
    if f.key == "o":
        base = own = "O.2014"
    P = lambda name, h, src, grp, after, **k: Post(name, f, u, h, src, grp, f.home + after * DAY, **k)
    out = [
        P(base + word + ".1080p.WEB-DL.DDP5.1.H.264-HARBR", 1080, "WEB-DL", "HARBR", 0.1),
        P(base + word + ".720p.WEB-DL.DDP5.1.H.264-KITE", 720, "WEB-DL", "KITE", 0.05),
        P(own + word + ".1080p.WEBRip.x265.AAC5.1-CRUMB", 1080, "WEBRip", "CRUMB", 1.5),
        P(base + word + ".1080p.BluRay.DTS.x264-LANTRN", 1080, "BluRay", "LANTRN", 40),
    ]
    if f.year >= 2016:
        out.append(P(base + word + ".2160p.WEB-DL.DV.HDR.DDP5.1.Atmos.H.265-HARBR", 2160, "WEB-DL", "HARBR", 0.3))
    if f.year >= 2019:
        out.append(P(base + word + ".2160p.UHD.BluRay.TrueHD.7.1.HEVC-LANTRN", 2160, "BluRay", "LANTRN", 42, sites=("newznab2", "tide", "quay")))
    luck = random.Random(f.key + "posts")
    if luck.random() < 0.4:
        out.append(P(base + word + ".REPACK.1080p.WEB-DL.DDP5.1.H.264-HARBR", 1080, "WEB-DL", "HARBR", 2))
    if luck.random() < 0.5:     # the same name again: another upload, another post
        out.append(P(base + word + ".1080p.WEB-DL.DDP5.1.H.264-HARBR", 1080, "WEB-DL", "HARBR", 9, seed="again", sites=("newznab2", "tide", "quay")))
    if luck.random() < 0.4:
        out.append(P(base + word + ".1080p.WEB.H264-MOSSY", 1080, "WEB-DL", "MOSSY", 0.6))
    if f.cinema < f.home and hasattr(f, "about") and f.key in ("tomorrows-bread",):
        out.append(Post(base + ".CAM.x264-CRUMB", f, u, 480, "CAM", "CRUMB", f.cinema + 2 * DAY))
    return out


def _show(s):
    out, tongue = [], TONGUE.get(s.language, "")
    word = "." + tongue if tongue and not s.anime else ""
    name = dotted(s.title) + (".{}".format(s.scene_year) if s.scene_year else "")
    loose = dotted(s.english or s.title)        # what KITE calls it: no year, however many shows share the name
    seasons = {}
    for u in s.units:
        if u.episode and u.airs:
            seasons.setdefault(u.season, []).append(u)
    if s.anime:
        return _anime(s)
    for season, all_units in seasons.items():
        step = 2 if s.pairs else 1
        for i in range(0, len(all_units), step):
            units = all_units[i:i + step]
            if any(u.airs is None for u in units):
                continue
            up = max(u.airs for u in units) + s.minutes * 60       # nothing is posted before it has aired
            code = _code(units, lambda u: (u.season, u.episode))
            other = _code(units, lambda u: u.tmdb)
            called = "" if units[0].name == "Pilot" else "." + dotted(units[0].name)
            # Where countings differ, most releases follow TMDB; HARBR says the name, which settles it.
            main = other if s.tmdb_style else code
            out += [
                Post("{}.{}{}{}.1080p.WEB-DL.DDP5.1.H.264-HARBR".format(name, main, called, word), s, units, 1080, "WEB-DL", "HARBR", up + 1200),
                Post("{}.{}{}.720p.HDTV.x264-KITE".format(loose, main, word), s, units, 720, "HDTV", "KITE", up + 420),
                Post("{}.{}{}.1080p.WEBRip.x265-CRUMB".format(name, code, word), s, units, 1080, "WEBRip", "CRUMB", up + 9000),
            ]
            if s.web or s.key == "tidewater-office":
                out.append(Post("{}.{}{}{}.2160p.WEB-DL.DDP5.1.HDR.H.265-HARBR".format(name, main, called, word), s, units, 2160, "WEB-DL", "HARBR", up + 1500))
        # The two who follow TMDB pack up its seasons, where it cuts them elsewhere. Discs have a season as it was shown.
        cut = s.tmdb_style in ("halves", "by-year")
        for height, src, grp, tail, after in ((1080, "WEB-DL", "HARBR", "1080p.WEB-DL.DDP5.1.H.264-HARBR", 0), (720, "HDTV", "KITE", "720p.HDTV.x264-KITE", 1), (1080, "BluRay", "LANTRN", "1080p.BluRay.x264-LANTRN", 60)):
            theirs = s.tmdb_style and not (cut and grp == "LANTRN")
            each = lambda units, tail=tail, theirs=theirs: "{}.{}{}.{}".format(name, _code(units, (lambda u: u.tmdb) if theirs else (lambda u: (u.season, u.episode))), word, tail)
            for number in sorted({u.tmdb[0] for u in all_units}) if cut and theirs else [season]:
                units = [u for u in all_units if u.tmdb[0] == number] if cut and theirs else all_units
                if len(units) > 1 and all(u.airs for u in s.units if u.season == season):
                    out.append(Post("{}.S{:02d}{}.{}".format(name, number, word, tail), s, units, height, src, grp, max(u.airs for u in units) + DAY + after * DAY, pack=each))
    return out


def _code(units, count):
    s, e = count(units[0])
    return "S{:02d}".format(s) + "".join("E{:02d}".format(count(u)[1]) for u in units)


def _daily(s):
    out, name = [], dotted(s.title)
    for u in s.units:
        up = u.airs + s.minutes * 60
        day = u.day.replace("-", ".")
        out += [Post("{}.{}.{}.1080p.WEB.H264-KITE".format(name, day, dotted(u.name.split(",")[0])), s, [u], 1080, "WEB-DL", "KITE", up + 1800),
                Post("{}.{}.720p.HDTV.x264-CRUMB".format(name, day), s, [u], 720, "HDTV", "CRUMB", up + 900)]
    return out


def _anime(s):
    out = []
    for u in s.units:
        up = u.airs + s.minutes * 60
        crc = hashlib.md5(u.key.encode()).hexdigest()[:8].upper()
        out += [Post("[Tansu] {} - {:02d} (1080p) [{}]".format(s.romaji, u.absolute, crc), s, [u], 1080, "WEBRip", "[Tansu]", up + 5400),
                Post("{}.S{:02d}E{:02d}.1080p.WEB-DL.AAC2.0.H.264-HARBR".format(dotted(s.title), *(u.tmdb if s.tmdb_style == "arcs" else (u.season, u.episode))), s, [u], 1080, "WEB-DL", "HARBR", up + 2400),
                Post("[Tansu] {} - {:02d} (720p) [{}]".format(s.romaji, u.absolute, crc[::-1]), s, [u], 720, "WEBRip", "[Tansu]", up + 5000)]
    for season in sorted({u.season for u in s.units}):
        units = [u for u in s.units if u.season == season]
        each = lambda units: "[Tansu] {} - {:02d} (BD 1080p)".format(s.romaji, units[0].absolute)
        out.append(Post("[Tansu] {} S{} ({:02d}-{:02d}) (BD 1080p) [Batch]".format(s.romaji, season, units[0].absolute, units[-1].absolute),
                        s, units, 1080, "BluRay", "[Tansu]", units[-1].airs + 90 * DAY, pack=each))
    return out
