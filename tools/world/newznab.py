"""Two indexers, after the Newznab specification.

    newznab    "Harbour Index": answers by id as well as by words, says who has it, lists nearly everything
    newznab2   "Lantern Index": words only, dates in a local zone, some posts nobody else has. Where both list
               a post it is the same post: same message ids, another guid.

Every answer is 200 with XML, errors included. That is how the real ones behave.
"""
import hashlib
from xml.sax.saxutils import escape, quoteattr

from .catalogue import DAY, plain
from .clock import rfc822
from .serve import Reply, as_xml

KEYS = {"newznab": "pretend-newznab-key", "newznab2": "pretend-lantern-key"}
NAMES = {"newznab": "Harbour Index", "newznab2": "Lantern Index"}
CATEGORIES = [(2000, "Movies", [(2010, "Foreign"), (2030, "SD"), (2040, "HD"), (2045, "UHD"), (2050, "BluRay")]),
              (5000, "TV", [(5020, "Foreign"), (5030, "SD"), (5040, "HD"), (5045, "UHD"), (5070, "Anime"), (5080, "Documentary")])]


class Indexer:
    prefix, schema = "newznab", "http://www.newznab.com/DTD/2010/feeds/attributes/"

    def __init__(self, world, site):
        self.world, self.site, self.key, self.name = world, site, KEYS.get(site), NAMES.get(site)
        self.by_id = site == "newznab"
        self.most = 100 if self.by_id else 50
        self.most_asks = self.most_grabs = None     # in a day. None: no limit
        self.asks = self.grabs = 0

    def guid(self, post):
        return hashlib.sha1((self.site + post.id).encode()).hexdigest()[:32]

    def prepare(self, r):
        """What it hands out takes a moment to make, and nobody else should wait for that."""
        post = self.find(r.arg("id")) if r.arg("t") == "get" else None
        if post:
            post.upload()

    def answer(self, r, refuse):
        if r.path.rstrip("/") not in ("/api", ""):
            return None
        what = r.arg("t")
        if not what:
            return error(200, "Missing parameter (t)")
        if what == "caps":          # needs no key, so a wrong key only shows on the first search
            return self.caps(r)
        if refuse or r.arg("apikey") != self.key:
            return error(100, "Incorrect user credentials")
        if what in ("search", "tvsearch", "movie"):
            if self.most_asks is not None and self.asks >= self.most_asks:
                return error(500, "Request limit reached")
            self.asks += 1
            return self.search(r, what)
        if what == "get":
            if not r.arg("id"):
                return error(200, "Missing parameter (id)")
            if self.most_grabs is not None and self.grabs >= self.most_grabs:
                return error(501, "Download limit reached")
            self.grabs += 1
            post = self.find(r.arg("id"))
            if not post:
                return error(300, "No such item")
            return Reply(200, post.nzb(), "application/x-nzb",
                         [("Content-Disposition", 'attachment; filename="{}.nzb"'.format(post.name.encode("ascii", "ignore").decode()))])
        return error(202, "No such function ({})".format(what))

    def find(self, guid):
        return next((p for p in self.world.posts if self.site in p.sites and self.guid(p) == guid), None)

    def caps(self, r):
        params = {"search": "q", "tv-search": "q,season,ep" + (",tvdbid,tvmazeid,imdbid,tmdbid" if self.by_id else ""),
                  "movie-search": "q" + (",imdbid,tmdbid" if self.by_id else ""), "audio-search": None}
        searching = "".join('    <{} available="{}" supportedParams="{}"/>\n'.format(k, "yes" if v else "no", v or "") for k, v in params.items())
        categories = "".join('    <category id="{}" name="{}">\n{}    </category>\n'.format(i, n, "".join(
            '      <subcat id="{}" name="{}"/>\n'.format(a, b) for a, b in subs)) for i, n, subs in CATEGORIES)
        return as_xml('<caps>\n  <server version="1.2" title={} url="{}/"/>\n  <limits max="{}" default="{}"/>\n  <retention days="5800"/>\n'
                      '  <registration available="no" open="no"/>\n  <searching>\n{}  </searching>\n  <categories>\n{}  </categories>\n</caps>\n'.format(
                          quoteattr(self.name), r.base, self.most, self.most, searching, categories))

    def posts(self):
        return [p for p in self.world.posts if self.site in p.sites]

    def search(self, r, what):
        now, found = self.world.now(), []
        words = plain(r.arg("q", "") or "").split()
        cats = [c for c in (r.arg("cat") or "").split(",") if c.isdigit()]
        season, episode = r.arg("season"), r.arg("ep")
        ids = [(field, r.arg(name)) for name, field in (("tvdbid", "tvdb_id"), ("tvmazeid", "tvmaze_id"), ("imdbid", "imdb_id"), ("tmdbid", "tmdb_id")) if r.arg(name)]
        if not self.by_id and ids and not words:
            return error(201, "Incorrect parameter")
        maxage = r.number("maxage", 0)
        for p in self.posts():
            if p.posted > now or (maxage and p.posted < now - maxage * DAY):
                continue
            film = p.title.kind == "film"
            if (what == "movie" and not film) or (what == "tvsearch" and film):
                continue
            if cats and not any(c == str(k) or (c.endswith("000") and k // 1000 == int(c) // 1000) for c in cats for k in self.categories(p)):
                continue
            if ids and self.by_id and not any(str(getattr(p.title, field)).lstrip("t0") == value.lstrip("t0") for field, value in ids):
                continue
            if words and not all(w in plain(p.name.replace(".", " ").replace("-", " ")).split() for w in words):
                continue
            if season and not self.is_season(p, season, episode):
                continue
            found.append(p)
        found.sort(key=lambda p: -p.posted)
        start, limit = max(0, r.number("offset", 0)), min(self.most, r.number("limit", self.most) or self.most)
        items = "".join(self.item(p, r) for p in found[start:start + limit])
        limits = ""
        if self.most_asks is not None or self.most_grabs is not None:
            # What was used, and what is allowed. Half of the real ones write capitals in the middle.
            names = ("apicurrent", "apimax", "grabcurrent", "grabmax") if self.by_id else ("apiCurrent", "apiMax", "grabCurrent", "grabMax")
            numbers = (self.asks, self.most_asks, self.grabs, self.most_grabs)
            limits = "    <{}:apilimits {}/>\n".format(self.prefix, " ".join('{}="{}"'.format(k, n) for k, n in zip(names, numbers) if n is not None))
        return as_xml('<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom" xmlns:{0}="{1}">\n  <channel>\n'
                      '    <title>{2}</title>\n    <description>{2} API results</description>\n    <link>{3}/</link>\n{4}    <{0}:response offset="{5}" total="{6}"/>\n{7}  </channel>\n</rss>\n'.format(
                          self.prefix, self.schema, self.name, r.base, limits, start, len(found), items), kind="application/rss+xml; charset=utf-8")

    @staticmethod
    def is_season(p, season, episode):
        """`season` is 3 or S03, or a year for daily shows, with `ep` then being 12/24."""
        season = season.lstrip("Ss").lstrip("0") or "0"
        if len(season) == 4 and (not episode or "/" in episode):
            return any(u.day.startswith(season) and (not episode or u.day[5:].replace("-", "/") == episode) for u in p.units)
        code = p.name.upper()
        s = "S{:02d}".format(int(season))
        if s not in code:
            return False
        if not episode:
            return True
        # An indexer reads the name, so it finds what the name says, right or wrong.
        return "E{:02d}".format(int(episode.lstrip("Ee") or 0)) in code

    @staticmethod
    def categories(p):
        top = 2000 if p.title.kind == "film" else 5000
        sub = 45 if p.height == 2160 else 40 if p.height >= 720 else 30
        if p.title.kind == "show" and p.title.anime:
            return [top, 5070]
        return [top, top + sub]

    def item(self, p, r):
        guid, cats = self.guid(p), self.categories(p)
        # Documented, and true of nearly every indexer: the link to the file carries the key.
        link = "{}/{}/api?t=get&id={}&apikey={}".format(r.base, self.site, guid, self.key)
        attrs = [("category", c) for c in cats] + [("size", p.bytes), ("guid", guid)]
        if self.by_id:
            attrs += [("files", p.parts), ("poster", "nobody@example.com (nobody)"), ("group", "alt.binaries.example"), ("grabs", p.grabs),
                      ("password", p.password if p.password and p.tells == "site" and p.trouble != "locked" else 1 if p.password or p.trouble == "locked" else 0), ("usenetdate", rfc822(p.posted))]
            if p.title.kind == "show":
                attrs += [("tvdbid", p.title.tvdb_id), ("tvmazeid", p.title.tvmaze_id)]
                if len(p.units) == 1 and p.units[0].episode:
                    attrs += [("season", "S{:02d}".format(p.units[0].season)), ("episode", "E{:02d}".format(p.units[0].episode))]
            else:
                attrs += [("imdb", p.title.imdb_id[2:]), ("year", p.title.year)]
        # The second indexer writes local time, as many do.
        date = rfc822(p.posted) if self.by_id else rfc822(p.posted + 7200, "+0200")
        top = dict((c[0], c[1]) for c in CATEGORIES)[cats[0]]
        return ('    <item>\n      <title>{}</title>\n      <guid isPermaLink="{}">{}</guid>\n      <link>{}</link>\n      <pubDate>{}</pubDate>\n      <category>{} &gt; {}</category>\n'
                '      <enclosure url={} length="{}" type="application/x-nzb"/>\n{}    </item>\n').format(
                    escape(p.name), "true" if self.by_id else "false", "{}/{}/details/{}".format(r.base, self.site, guid) if self.by_id else guid, escape(link), date, top,
                    "UHD" if p.height == 2160 else "HD" if p.height >= 720 else "SD", quoteattr(link), p.bytes,
                    "".join('      <newznab:attr name="{}" value="{}"/>\n'.format(k, escape(str(v))) for k, v in attrs))


def error(code, said):
    return as_xml('<error code="{}" description={}/>\n'.format(code, quoteattr(said)))
