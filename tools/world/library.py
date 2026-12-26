"""What a media server has found on disk, and what is playing. Plex and Jellyfin each have one of these.

It looks at real folders, and only when told to: a file nobody mentioned is not in the library.
"""
import datetime
import itertools
import os
import random
import re

from .catalogue import DAY, plain
from . import video

VIDEO = (".mkv", ".mp4", ".avi", ".m4v", ".webm")


class Item:
    """One file as the media server sees it. `unit` is None when it could not tell what it is."""
    def __init__(self, path, unit, number, section, added):
        self.path, self.unit, self.number, self.section, self.added = path, unit, number, section, added
        self.bytes = os.path.getsize(path)


class Section:
    """`theirs`: what the media server calls the folder. One on Windows writes `D:\\Films`, and everything below it that way."""
    def __init__(self, ident, name, kind, folder, theirs):
        self.id, self.name, self.kind, self.folder, self.theirs = ident, name, kind, folder.rstrip("/"), (theirs or folder).rstrip("/\\")
        self.mark = "\\" if "\\" in self.theirs and "/" not in self.theirs else "/"
        self.scanned = 0

    def seen(self, path):
        """The path as the media server says it."""
        return self.theirs + path[len(self.folder):].replace("/", self.mark)

    def ours(self, path):
        path = path.rstrip("/\\")
        return self.folder + path[len(self.theirs):].replace(self.mark, "/") if path == self.theirs or path.startswith(self.theirs + self.mark) else None


class Library:
    def __init__(self, world, name):
        self.world, self.name = world, name
        self.sections, self.items = [], {}
        self.numbers = {}               # what -> the number it goes by: titles, seasons and files
        self.count = itertools.count(1001)
        self.waiting = []               # (when, section, folder)
        self.delay = 1.0                # how long after being told it looks
        self.playing, self.past = [], []
        self.set_right = {}             # folder or file -> what its owner said there that it is
        self.calls = {}                 # title -> its own name for it, where that is another one than the lists have
        self.sitting = itertools.count(1)

    def number(self, what):
        if what not in self.numbers:
            self.numbers[what] = next(self.count)
        return self.numbers[what]

    def called(self, title):
        return self.calls.get(title.key) or title.english or title.title

    def renumber(self):
        """What happens when somebody deletes a library and adds it again: every number is a new one."""
        self.numbers.clear()
        for item in self.items.values():
            item.number = self.number(item.path)

    def set_section(self, kind, folder, theirs=None, name=None):
        self.sections = [s for s in self.sections if s.kind != kind]
        self.items = {p: i for p, i in self.items.items() if i.section.kind != kind}
        s = Section(1 if kind == "film" else 2, name or ("Films" if kind == "film" else "TV"), kind, folder, theirs)
        self.sections.append(s)
        self.sections.sort(key=lambda s: s.id)
        self.look(s, s.folder)

    def told(self, section, folder=None):
        self.waiting.append((self.world.now() + self.delay, section, folder or section.folder))

    def tick(self):
        now = self.world.now()
        due = [w for w in self.waiting if w[0] <= now]
        self.waiting = [w for w in self.waiting if w[0] > now]
        for _, section, folder in due:
            self.look(section, folder)
        for p in list(self.playing):
            if p.at(now) >= p.length:
                self.stop(p)

    def look(self, section, folder):
        section.scanned = int(self.world.now())
        if not os.path.isdir(section.folder):
            return                      # the disk is away: keep what we know
        seen = set()
        for at, _, files in os.walk(folder):
            for f in sorted(files):
                path = os.path.join(at, f)
                if f.lower().endswith(VIDEO) and not f.startswith(".") and "sample" not in path[len(section.folder):].lower():
                    seen.add(path)
                    if path not in self.items or self.items[path].bytes != os.path.getsize(path):
                        self.items[path] = Item(path, self.recognise(section, path), self.number(path), section, int(self.world.now()))
        for path in list(self.items):
            if (path == folder or path.startswith(folder.rstrip("/") + "/")) and path not in seen:
                del self.items[path]

    def recognise(self, section, path):
        """By folder and file name, as media servers do: "Name (2021)/…", "Name (2021)/Season 01/… S01E02 …"."""
        said = next((t for p, t in self.set_right.items() if path == p or path.startswith(p.rstrip("/") + "/")), None)
        if said:
            return self.unit_in(said, path) if hasattr(said, "units") else said
        below = os.path.relpath(path, section.folder)
        top = below.split("/")[0] if "/" in below else os.path.splitext(below)[0]
        # A folder that only sorts others, such as "Kids", says nothing: the next one does.
        while "/" in below and not re.search(r"\d{4}|[ .][Ss]\d\d|\{|\[", top) and not any(plain(top) == plain(n) for t in self.world.catalogue.titles for n in t.names()):
            below = below.split("/", 1)[1]
            top = below.split("/")[0] if "/" in below else os.path.splitext(below)[0]
        year = re.search(r"[\[(](\d{4})[\])]", top) or re.search(r"[ .](\d{4})(?:[ .]|$)", top)
        name = re.split(r"\s*[\[(]\d{4}|\s*\[|\s*\{|[ .-]+(?:19|20)\d\d(?:[ .]|$)|[ .][Ss]\d\d", re.sub(r"^\[\w+\] ", "", top))[0].replace(".", " ")
        name = plain(re.sub(r"^(.*), The$", r"The \1", name))
        titles = [t for t in self.world.catalogue.known if t.kind == section.kind and name in map(plain, t.names())]
        if year:
            titles = [t for t in titles if abs(t.year - int(year.group(1))) <= 1] or titles
        if not titles:
            return None
        # Of two films with one name a real one takes the better known. This one does not guess.
        if section.kind == "film" and not year and len(titles) > 1:
            return None
        return self.unit_in(titles[0], path)

    @staticmethod
    def unit_in(title, path):
        if title.kind == "film":
            return title.units[0]
        file = os.path.basename(path)
        m = re.search(r"[Ss](\d{1,4})[ .]?[Ee](\d{1,4})", file) or re.search(r"\b(\d{1,2})x(\d{1,3})\b", file)
        if m:
            code = (int(m.group(1)), int(m.group(2)))
            return next((u for u in title.units if (u.season, u.episode) == code or (code[0] == 0 and u.special and u.tmdb == code)), None)
        # "Season 1/02.mkv"
        m = re.search(r"/(?:Season|Series) (\d{1,2})/(\d{1,3})\b[^/]*$", path)
        if m and not re.search(r"\d{4}[-. ]\d\d[-. ]\d\d", file):
            return next((u for u in title.units if (u.season, u.episode) == (int(m.group(1)), int(m.group(2)))), None)
        m = re.search(r"(\d{4})[-. ](\d\d)[-. ](\d\d)", file)
        return next((u for u in title.units if m and u.day == "-".join(m.groups())), None)

    def item(self, unit):
        return next((i for i in self.items.values() if i.unit is unit), None)

    # Watching ----------------------------------------------------------------------------------------------

    def play(self, who, unit, change):
        p = Sitting(next(self.sitting), who, unit, self.world.now())
        self.playing.append(p)
        self.change(p, change)
        return p

    def change(self, p, change):
        now = self.world.now()
        if "paused" in change and bool(change["paused"]) != p.paused:
            p.start(now, p.at(now))
            p.paused = bool(change["paused"])
        if "at" in change:
            p.start(now, float(change["at"]))
        for k in ("player", "product", "address", "away", "delivery", "sound", "why", "kbps", "captions"):
            if k in change:
                setattr(p, k, change[k])
        if change.get("finish"):
            p.start(now, p.length)
            self.stop(p)

    def stop(self, p):
        """Only something watched nearly to the end is remembered, as Plex does by default."""
        self.playing.remove(p)
        now = self.world.now()
        if p.at(now) >= p.length * 0.9:
            self.past.append(Past(len(self.past) + 1, p.who, p.unit, int(now), p.player))

    def remember(self, who, unit, at):
        self.past.append(Past(len(self.past) + 1, who, unit, int(at), "Living Room"))
        self.past.sort(key=lambda p: p.at)


class Past:
    def __init__(self, number, who, unit, at, player):
        self.number, self.who, self.unit, self.at, self.player = number, who, unit, at, player


class Sitting:
    paused, away = False, False
    player, product, address = "Living Room", "TV App", "10.0.0.21"     # check: invented, and it has to look like home
    delivery, sound, why, kbps, captions = "direct", "direct", "", 0, ""

    def __init__(self, number, who, unit, now):
        self.number, self.who, self.unit, self.began = number, who, unit, now
        self.length = unit.minutes * 60.0
        self.start(now, 0.0)

    def start(self, now, at):
        self.since, self.was = now, max(0.0, min(at, self.length))

    def at(self, now):
        return self.was if self.paused else min(self.length, max(0.0, self.was + now - self.since))

    def about(self, now):
        return {"id": self.number, "who": self.who["key"], "unit": self.unit.key, "at": round(self.at(now), 1), "length": self.length, "paused": self.paused,
                "player": self.player, "away": self.away, "delivery": self.delivery}


def shelve(world, folder, titles, height=1080):
    """Put files for these titles in a folder, neatly named, as if somebody had collected them."""
    made = []
    for t in titles:
        name = re.sub(r'[\\/:*?"<>|]', "", t.english if t.kind == "show" and t.english else t.title)
        top = os.path.join(folder, "{} ({})".format(name, t.year))
        for u in t.units:
            if u.airs and u.airs > world.now() or (t.kind == "show" and not u.airs) or (t.kind == "film" and t.home > world.now()):
                continue
            if t.kind == "film":
                path = os.path.join(top, "{} ({}) 1080p.mkv".format(name, t.year))
            elif u.special:
                path = os.path.join(top, "Specials", "{} - S00E{:02d} - {}.mkv".format(name, u.tmdb[1], u.name.replace(":", "")))
            elif t.daily:
                path = os.path.join(top, "Season {}".format(u.season), "{} - {} - {}.mkv".format(name, u.day, u.name))
            else:
                path = os.path.join(top, "Season {:02d}".format(u.season), "{} - S{:02d}E{:02d} - {}.mkv".format(name, u.season, u.episode, u.name))
            os.makedirs(os.path.dirname(path), exist_ok=True)
            with open(path, "wb") as f:
                f.write(video.matroska("shelf" + u.key, u.minutes, height, [t.language], ["en"] if t.language != "en" else [], u.name or t.title))
            made.append(path)
    return made


def lay(world, folder, t, way, seasons=None):
    """Files for all that has come out of one title, each named the way that is asked for."""
    made = []
    for u in t.units:
        if u.special or u.airs and u.airs > world.now() or seasons and u.season not in seasons:
            continue
        path = os.path.join(folder, way.format(t=re.sub(r'[\\/:*?"<>|]', "", t.title), y=t.year, s=u.season or 0, e=u.episode or 0, q=u.name, day=u.day))
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(video.matroska("laid" + path[len(folder):], u.minutes, 1080, size=60_000))
        made.append(path)
    return made


def history(world, library, plays=60):
    """Some weeks of people having watched things, so that charts have something to show."""
    luck = random.Random("history")
    from .catalogue import PEOPLE
    units = [i.unit for i in library.items.values() if i.unit]
    for _ in range(plays if units else 0):
        ago = luck.random() ** 1.4 * 60
        day = datetime.datetime.fromtimestamp(world.now() - ago * DAY, datetime.timezone.utc).replace(hour=luck.choice([17, 18, 19, 20, 20, 21, 21, 22]), minute=luck.randrange(60))
        if day.timestamp() < world.now():
            library.remember(luck.choices(PEOPLE, [5, 4, 2, 2, 1])[0], luck.choice(units), day.timestamp())
