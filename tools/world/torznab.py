"""Torrent sites after the Torznab specification, behind one program as Prowlarr and Jackett are.

    /torznab/1     "Tide Pool": private, asks for three days or as much as was taken, hands out .torrent files, knows ids
    /torznab/2     "Open Quay": public, words only, and its links lead to a page that is a magnet link
    /torznab/all   both in one list, with the name of each beside what it has, and magnet links in the list itself

The specification: https://torznab.github.io/spec-1.3-draft/torznab/Specification-v1.3.html. A download goes through the program,
and the link to it has the program's key in it.
"""
import hashlib
from xml.sax.saxutils import escape, quoteattr

from .clock import rfc822
from .newznab import Indexer, error
from .serve import Reply

KEY = "pretend-torznab-key"
NAMES = {"tide": "Tide Pool", "quay": "Open Quay"}
PATHS = {"1": ("tide",), "2": ("quay",), "all": ("tide", "quay")}


class Listed:
    """A post as one tracker has it. In every other way it is the post."""
    def __init__(self, post, site):
        self.post, self.site = post, site

    def __getattr__(self, name):
        return getattr(self.post, name)


class Tracker(Indexer):
    prefix, schema = "torznab", "http://torznab.com/schemas/2015/feed"

    def __init__(self, world, path):
        super().__init__(world, path)
        self.path, self.sites, self.key = path, PATHS[path], KEY
        self.name = " and ".join(NAMES[s] for s in self.sites)
        self.by_id = "tide" in self.sites
        self.most = 100

    def posts(self):
        return [Listed(p, s) for p in self.world.posts for s in self.sites if s in p.sites]

    def guid(self, p):
        return hashlib.sha1(("torznab" + p.site + p.id).encode()).hexdigest()[:20]

    def item(self, p, r):
        t, cats = self.world.swarm.of(p.post, p.site), self.categories(p)
        link = "{}/torznab/{}/download?apikey={}&link={}&file={}".format(r.base, {"tide": 1, "quay": 2}[p.site], KEY, self.guid(p), escape(p.name.replace(" ", "+")))
        attrs = [("category", c) for c in cats] + [("size", t.size), ("grabs", p.grabs), ("seeders", p.seeds), ("peers", p.seeds + p.grabs % 9)]
        if p.site == "tide":
            attrs += [("minimumratio", "1.0"), ("minimumseedtime", 259200), ("downloadvolumefactor", 0 if p.grabs % 4 == 0 else 1), ("uploadvolumefactor", 1)]
            if p.title.kind == "show":
                attrs += [("tvdbid", p.title.tvdb_id)]
            else:
                attrs += [("imdb", p.title.imdb_id[2:]), ("imdbid", p.title.imdb_id)]
        else:
            attrs += [("downloadvolumefactor", 0), ("uploadvolumefactor", 1)]
        beside = ""
        if self.path == "all":
            beside = '      <jackettindexer id="{}">{}</jackettindexer>\n'.format(p.site, NAMES[p.site])
            attrs.append(("infohash", t.v1))
            if p.site == "quay":
                attrs.append(("magneturl", t.magnet))
        return ('    <item>\n      <title>{}</title>\n      <guid>https://{}.example/t/{}</guid>\n{}      <pubDate>{}</pubDate>\n      <size>{}</size>\n      <link>{}</link>\n'
                '      <enclosure url={} length="{}" type="application/x-bittorrent"/>\n{}    </item>\n').format(
                    escape(p.name), p.site, self.guid(p), beside, rfc822(p.posted), t.size, escape(link), quoteattr(link), t.size,
                    "".join('      <torznab:attr name="{}" value={}/>\n'.format(k, quoteattr(str(v))) for k, v in attrs))


class Torznab:
    def __init__(self, world):
        self.world = world
        self.trackers = {p: Tracker(world, p) for p in PATHS}

    def answer(self, r, refuse):
        path, _, rest = r.path[1:].partition("/")
        tracker = self.trackers.get(path)
        if not tracker:
            # What Prowlarr has at its top is a page for people.
            return Reply(200, "<!doctype html><html><head><title>Pretend Prowlarr</title></head></html>", "text/html") if path in ("", "api") else None
        if rest.rstrip("/") == "download":
            if refuse or r.arg("apikey") != KEY:
                return Reply(401, "")
            if tracker.most_grabs is not None and tracker.grabs >= tracker.most_grabs:
                return Reply(429, "", headers=[("Retry-After", "3600")])
            tracker.grabs += 1
            p = next((p for p in tracker.posts() if tracker.guid(p) == r.arg("link")), None)
            if not p:
                return Reply(404, "")
            t = self.world.swarm.of(p.post, p.site)
            if p.site == "quay":
                return Reply(302, "", headers=[("Location", t.magnet)])
            return Reply(200, t.body, "application/x-bittorrent", [("Content-Disposition", 'attachment; filename="{}.torrent"'.format(p.name.encode("ascii", "ignore").decode()))])
        if rest.rstrip("/") not in ("api", ""):
            return None
        r.path = "/api"
        out = tracker.answer(r, refuse)
        if r.arg("t") not in (None, "caps") and (refuse or r.arg("apikey") != KEY):
            out.status = 401        # with the error of the specification in it
        return out if r.arg("t") != "get" else error(202, "No such function (get)")
