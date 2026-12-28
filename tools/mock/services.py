"""The mock server itself: what everybody shares, and which service answers which address."""
import json
import os
import shutil
import signal
import threading

from . import control, news, posts, video
from .catalogue import PEOPLE, Catalogue
from .clock import Clock, iso
from .github import Github
from .hook import Hook
from .imports import SetupSource
from .jellyfin import Jellyfin
from .newznab import Indexer
from .opensubtitles import OpenSubtitles
from .plex import Plex
from .plextv import PlexTv
from .qbittorrent import Qbittorrent
from .sabnzbd import Sabnzbd
from .serve import Reply, Trouble
from .swarm import Swarm
from .tmdb import Tmdb
from .torznab import Torznab
from .transmission import Transmission
from .tvmaze import Tvmaze

# Real hosts, and who plays them. A development build of arrtery sends https://<host>/<path> to <mock>/at/<host>/<path>.
HOSTS = {
    "api.themoviedb.org": "tmdb", "image.tmdb.org": "tmdb",
    "api.tvmaze.com": "tvmaze", "static.tvmaze.com": "tvmaze",
    "plex.tv": "plextv", "clients.plex.tv": "plextv", "app.plex.tv": "plextv", "discover.provider.plex.tv": "plextv", "metadata.provider.plex.tv": "plextv",
    "community.plex.tv": "plextv", "rss.plex.tv": "plextv",
    "api.github.com": "github", "github.com": "github", "release-assets.githubusercontent.com": "github",
    "api.opensubtitles.com": "opensubtitles", "vip-api.opensubtitles.com": "opensubtitles", "www.opensubtitles.com": "opensubtitles",
}
PICTURES = os.path.join(os.path.dirname(os.path.abspath(__file__)), "posters")


class MockServer:
    def __init__(self, home, at=None, clock_file=None, stopped=False, birth=None):
        self.home = os.path.realpath(home)
        os.makedirs(self.home, exist_ok=True)
        self.clock = Clock(at, clock_file, stopped)
        self.birth = birth or self.clock.now()
        self.lock = threading.RLock()
        self.base = ""
        self.catalogue = Catalogue(self.birth)
        self.posts = posts.make(self.catalogue)
        self.far = {}                   # how many seconds each answer of a service takes, when it is far away
        self.troubles, self.snares, self.asked, self.count = {}, [], [], 0
        self._hashes, self._by_id, self.guarded = {}, {}, []
        self.plextv = PlexTv(self)
        self.plex, self.jellyfin, self.sabnzbd = Plex(self), Jellyfin(self), Sabnzbd(self)
        self.opensubtitles = OpenSubtitles(self)
        self.swarm = Swarm(self)
        self.given = {}                 # by post: what the news servers have handed out of it
        self.news = news.make(self)
        self.newsroom = news.Room(self, list(self.news.values()))
        self.sharers = {"qbittorrent": Qbittorrent(self), "transmission": Transmission(self)}
        self.services = {"setup-source": SetupSource(self), "newznab": Indexer(self, "newznab"), "newznab2": Indexer(self, "newznab2"), "sabnzbd": self.sabnzbd, "plex": self.plex, "plextv": self.plextv,
                         "jellyfin": self.jellyfin, "tmdb": Tmdb(self), "tvmaze": Tvmaze(self), "opensubtitles": self.opensubtitles, "hook": Hook(), "github": Github(self), "torznab": Torznab(self), **self.sharers, **self.news}
        self.closed = threading.Event()
        threading.Thread(target=self._live, daemon=True).start()

    def now(self):
        return self.clock.now()

    def day(self, at):
        return iso(at, "%Y-%m-%d")

    def _live(self):
        """Files land on disk and films end whether or not anybody asks."""
        while not self.closed.wait(0.2):
            with self.lock:
                self.tick()

    def tick(self):
        self.sabnzbd.tick()
        for s in self.sharers.values():
            s.tick()
        for s in self.news.values():
            s.pace.tick()
        self.plex.library.tick()
        self.jellyfin.library.tick()

    # Answering ---------------------------------------------------------------------------------------------

    def route(self, path):
        """(service, the rest of the path, the real host it was meant for)"""
        if path.startswith("/at/"):
            host, _, rest = path[4:].partition("/")
            return HOSTS.get(host.lower(), "stranger"), "/" + rest, host.lower()
        first, _, rest = path[1:].partition("/")
        if first in self.services or first == "mock":
            return first, "/" + rest, ""
        return "", path, ""

    def answer(self, name, request, refuse=False):
        if name == "stranger":
            return Reply(502, "The mock server does not play {}.\n".format(request.host))
        # What takes long and changes nothing comes before the lock. Otherwise the whole mock server stands still meanwhile, and on a
        # crowded machine that was half a minute.
        prepare = getattr(self.services.get(name), "prepare", None)
        if prepare:
            prepare(request)
        with self.lock:
            self.tick()
            if name in ("mock", ""):
                return control.answer(self, request) if name == "mock" or request.path == "/" else None
            return self.services[name].answer(request, refuse)

    def remember(self, entry):
        if entry["service"] != "mock":
            with self.lock:
                self.count += 1
                entry.update(n=self.count, at=round(self.now(), 3))
                self.asked.append(entry)
                del self.asked[:-5000]

    def take_trouble(self, name, path=""):
        with self.lock:
            t = self.troubles.get(name)
            if t and t.only not in path:
                return None
            if t and t.after > 0:
                t.after -= 1
                return None
            if t and t.times is not None:
                t.times -= 1
                if t.times <= 0:
                    del self.troubles[name]
            return t

    def trouble(self, name, how, seconds=5.0, times=None, after=0, only=""):
        if how in (None, "", "fine"):
            self.troubles.pop(name, None)
        else:
            self.troubles[name] = Trouble(how, seconds, times, after, only)

    def caught(self, name, text):
        """A snare waits for one request of the server under test, and ends the server there. See docs/mock-server.md."""
        with self.lock:
            s = next((s for s in self.snares if not s["sprung"] and s["service"] == name and s["contains"] in text), None)
            if s:
                s["skip"] -= 1
                if s["skip"] >= 0:
                    return None
                s["sprung"] = True
            return s

    @staticmethod
    def spring(snare):
        try:
            os.kill(snare["pid"], signal.SIGKILL)
        except ProcessLookupError:
            pass

    # Looking things up -------------------------------------------------------------------------------------

    def post(self, ident):
        if self._by_id.get(ident) is None:
            self._by_id.update({p.id: p for p in self.posts})
        return self._by_id.get(ident)

    def post_at(self, url):
        """The post behind an indexer's download link, if it is one of ours."""
        import urllib.parse
        u = urllib.parse.urlparse(url)
        ident = dict(urllib.parse.parse_qsl(u.query)).get("id")
        site = u.path.strip("/").split("/")[0]
        return self.services[site].find(ident) if site in ("newznab", "newznab2") else None

    def hash(self, post):
        return self.hashes(post)[0]

    def hashes(self, post):
        """Of its video as `posts/<id>` hands it over, and as it is on the disk of whoever downloaded it."""
        # With what is wrong with it, because then it is another video.
        key = (post.id, post.trouble)
        if key not in self._hashes:
            files = post.files()
            name, data = next((n, d) for n, d in files if n.endswith(".mkv"))
            self._hashes[key] = (video.moviehash(data), video.moviehash(data, post.sizes(files).get(name, 0)))
        return self._hashes[key]

    def person(self, key):
        return next((p for p in PEOPLE if key in (p["key"], p["username"], p["name"])), None)

    def has_picture(self, title):
        return os.path.exists(os.path.join(PICTURES, title.key + ".jpg"))

    def picture(self, title):
        if not title or not self.has_picture(title):
            return Reply(404, "no picture")
        with open(os.path.join(PICTURES, title.key + ".jpg"), "rb") as f:
            return Reply(200, f.read(), "image/jpeg", [("Cache-Control", "public, max-age=31536000")])

    def inside(self, path):
        """The mock server only ever writes to, or scans, folders of its own."""
        path = os.path.realpath(path)
        return path if path == self.home or path.startswith(self.home + os.sep) else None

    def stop(self):
        self.closed.set()
        self.newsroom.stop()

    def tidy(self):
        """Our friend ended and did not clean up. See `guard`."""
        for pid, _, _ in self.guarded:
            if pid and control.is_ours(pid):
                self.spring({"pid": pid})
        for folder, keep in {(f, k) for _, f, k in self.guarded}:
            if folder and keep:
                self.keep(folder, keep)
            if folder:
                shutil.rmtree(folder, ignore_errors=True)

    def keep(self, folder, there):
        """What tells why a test failed: what was said, what is in the database, and what the mock server was asked."""
        os.makedirs(there, exist_ok=True)
        for name in sorted(os.listdir(folder)):
            if name.endswith((".log", ".passed")):
                shutil.copy(os.path.join(folder, name), there)
        for home, _, files in os.walk(folder):
            for name in files:
                if name.startswith("arrtery.db") and not name.endswith("-shm"):
                    shutil.copy(os.path.join(home, name), os.path.join(there, os.path.basename(home).replace("home", "") + name))
        with open(os.path.join(there, "requests.json"), "w") as f:
            json.dump(list(self.asked), f, indent=1)
