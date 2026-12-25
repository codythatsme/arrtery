"""A pretend OpenSubtitles.com REST API (https://opensubtitles.stoplight.io/docs/opensubtitles-api).

* Every request needs `Api-Key` and a `User-Agent`.
* A search whose parameters are not in alphabetical order, in small letters, without leading zeros and without
  what is the default anyway is answered with a redirect to the tidy address. Send it tidy, or follow it.
* Machine translations are left out unless asked for; those by "AI" are there unless asked not to be.
* `moviehash_match` is only there when a hash was sent. Matches come first.
* Downloading counts when the link is made, not when the file is fetched. Over the quota it is 406.
* Downloading needs a login. Some keys let people download a few without one; its own pages disagree about it, so
  here that is a switch: `./dev world limits service=opensubtitles anonymous=1`.
* A login gives a token, good for 24 hours, and the host to use from then on: another one for who pays, which is a
  switch here (`vip=1`).
* On /download almost everything is a 406: a used up quota, a wrong file_id, and a token that is no good any more.
* What people upload is often no good. `/world/subtitles` makes any of them so: see SPOILT.
"""
import hashlib
import urllib.parse

from .clock import iso
from . import video
from .serve import Reply, as_json

KEY, USER, PASSWORD = "pretend-opensubtitles-key", "rowanhale", "pretend-password"
TOKEN = "pretend.opensubtitles.token"
DEFAULTS = {"ai_translated": "include", "machine_translated": "exclude", "hearing_impaired": "include", "foreign_parts_only": "include", "trusted_sources": "include", "moviehash_match": "include", "type": "all", "page": "1"}
QUOTA = 20
UNNAMED = 5
SPEAKS = ["en", "es", "de", "fr", "nl"]
SPOILT = {
    "missing": "nobody has uploaded them yet", "gone": "they are listed, and cannot be fetched", "tongue": "they are in another language than they say", "short": "they stop after a third",
    "long": "they are for something that runs longer", "halves": "two halves in one file", "empty": "nothing but advertisements", "page": "a page of the site in their place",
    "old": "in a code page of Windows, with its line ends", "adverts": "advertisements between the lines",
}


class OpenSubtitles:
    def __init__(self, world):
        self.world = world
        self.left, self.used, self.renews = QUOTA, 0, world.now() + 86400
        self.links = {}
        self.tokens, self.vip = {}, False           # token -> when it was given
        self.anonymous, self.unnamed = False, 0     # whether the key allows it, and how many went that way today
        self.spoilt = {}                            # number -> what is wrong with them

    def prepare(self, r):
        """Whoever sends a print looks through those of all videos, and the first time they have to be made."""
        if r.path.rstrip("/").endswith("/subtitles") and r.arg("moviehash"):
            for p in list(self.world.posts):
                self.world.hashes(p)

    def answer(self, r, refuse):
        path = r.path.rstrip("/")
        if path.startswith("/download/"):
            link = self.links.get(path.split("/")[2])
            if not link or link[1] < self.world.now() - 3 * 3600:
                return Reply(410, "The download link has expired")
            return Reply(200, link[0], "application/octet-stream")
        if not path.startswith("/api/v1/"):
            return None
        path = path[len("/api/v1"):]
        if not r.header("User-Agent"):
            return as_json({"errors": ["User-Agent header is wrong"], "status": 403}, 403)
        if refuse or r.header("Api-Key") != KEY:
            return as_json({"message": "You cannot consume this service"}, 403)
        if self.world.now() > self.renews:
            self.left, self.used, self.renews, self.unnamed = QUOTA, 0, self.world.now() + 86400, 0
        about = {"allowed_translations": 1, "allowed_downloads": QUOTA, "level": "Sub leecher", "user_id": 66, "ext_installed": False, "vip": False}
        if path == "/login" and r.method == "POST":
            ask = r.json() or {}
            if ask.get("username") != USER or ask.get("password") != PASSWORD:
                return as_json({"message": "Error, invalid username/password", "status": 401}, 401)
            token = "{}.{}".format(TOKEN, len(self.tokens) + 1)
            self.tokens[token] = self.world.now()
            return as_json({"user": dict(about, vip=self.vip), "base_url": "vip-api.opensubtitles.com" if self.vip else "api.opensubtitles.com", "token": token, "status": 200})
        shown = r.header("Authorization")
        signed_in = self.tokens.get(shown[len("Bearer "):], 0) > self.world.now() - 86400 if shown.startswith("Bearer ") else False
        if path == "/logout":
            return as_json({"message": "token successfully destroyed", "status": 200})
        if path == "/infos/user":
            return as_json({"data": dict(about, downloads_count=self.used, remaining_downloads=self.left)}) if signed_in else as_json({"message": "invalid token"}, 401)
        if path == "/infos/languages":
            return as_json({"data": [{"language_code": c, "language_name": n} for c, n in (("en", "English"), ("es", "Spanish"), ("de", "German"), ("fr", "French"), ("nl", "Dutch"))]})
        if path == "/infos/formats":
            return as_json({"data": {"output_formats": ["srt", "sub", "mpl", "webvtt", "dfxp", "txt"]}})
        if path == "/subtitles":
            tidy = sorted((k.lower(), self.tidy(k.lower(), v)) for k, v in r.query if v.lower() != DEFAULTS.get(k.lower()))
            # Their page of advice: a "+" for a space, in small letters and in order, or one is sent on to where that is.
            if tidy != r.query or "%20" in r.raw_query:
                return Reply(301, "", headers=[("Location", "{}{}/api/v1/subtitles?{}".format(r.base, "/at/" + r.host if r.host else "/opensubtitles", urllib.parse.urlencode(tidy)))])
            return self.search(r)
        if path == "/download" and r.method == "POST":
            return self.download(r, signed_in)
        return None

    @staticmethod
    def tidy(k, v):
        if k in ("imdb_id", "parent_imdb_id", "tmdb_id", "parent_tmdb_id"):
            v = v.lower().lstrip("t").lstrip("0")
        if k == "languages":
            v = ",".join(sorted(v.split(",")))
        return v.lower()

    def subtitles(self, unit, hidden=False):
        """Everything there is for one unit: [(id, language, post or None, traits)]. Always the same, but for those that are `missing`."""
        posts = [p for p in self.world.posts if unit in p.units and len(p.units) <= 2 and p.posted <= self.world.now()]
        out = []
        for n, lang in enumerate(SPEAKS):
            if lang == unit.title.language or (lang == "nl" and unit.title.kind == "show"):
                continue
            for m, p in enumerate(posts[:3] if lang == "en" else posts[:1]):
                out.append((self.number(unit, n, m), lang, p, {}))
        if posts:
            out.append((self.number(unit, 8, 0), "en", posts[0], {"hearing_impaired": True}))
            out.append((self.number(unit, 8, 1), "en", None, {"ai_translated": True}))
            out.append((self.number(unit, 8, 3), "en", None, {"machine_translated": True}))
            if unit.title.language == "en":
                out.append((self.number(unit, 8, 2), "en", posts[-1], {"foreign_parts_only": True}))
                out += [(self.number(unit, 9, m), "en", p, {}) for m, p in enumerate(posts[:1])]
        return [s for s in out if hidden or self.spoilt.get(s[0]) != "missing"]

    def everything(self, title=None, unit=None, language=None):
        """For the strings: also those that nobody can find just now."""
        return [(u, s) for t in self.world.catalogue.titles for u in t.units if title in (None, t.key) and unit in (None, u.key) for s in self.subtitles(u, True) if language in (None, s[1])]

    def words(self, unit, s):
        """What is in the file, as bytes."""
        number, lang, _, traits = s
        how, minutes = self.spoilt.get(number), unit.minutes
        if how == "page":
            return b"<!DOCTYPE html><title>Too many requests</title> 1 --> 2"
        if how == "tongue":
            lang = "es" if lang != "es" else "de"
        if traits.get("foreign_parts_only"):
            return video.srt(minutes, lang, most=3).encode()
        text = video.srt(minutes * 2 if how == "long" else max(1, minutes // 3) if how == "short" else minutes, lang, bool(traits.get("hearing_impaired")))
        if how == "halves":
            half = video.srt(max(2, minutes // 2), lang)
            text = half + "\n" + half
        if how == "empty":
            text = "1\n00:00:05,000 --> 00:00:09,000\nAdvertise your product or brand here\ncontact www.example-subs.org today\n"
        if how == "adverts":
            text = "0\n00:00:01,000 --> 00:00:09,000\nWatch any video online with Example-SUBS\nFree Browser extension: www.example-subs.org\n\n" + text
        # What the site itself puts in, for those who do not pay.
        text += "\n9999\n{}\nSupport us and become VIP member\nto remove all ads from www.OpenSubtitles.com\n".format("00:00:00,500 --> 00:00:00,900")
        return text.replace("\n", "\r\n").encode("cp1252", "replace") if how == "old" else text.encode()

    @staticmethod
    def number(unit, n, m):
        return unit.ident * 100 + n * 10 + m

    def search(self, r):
        a, found = r.arg, []
        languages = [x for x in (a("languages") or "").split(",") if x and x != "all"]
        for t in self.world.catalogue.titles:
            for u in t.units:
                if t.kind == "film":
                    if a("parent_imdb_id") or a("parent_tmdb_id") or a("season_number"):
                        continue
                    ours = (a("imdb_id") == t.imdb_id[2:]) or (a("tmdb_id") == str(t.tmdb_id))
                else:
                    ours = (a("parent_imdb_id") == t.imdb_id[2:] or a("parent_tmdb_id") == str(t.tmdb_id)) and str(u.tmdb[0]) == a("season_number", str(u.tmdb[0])) and str(u.tmdb[1]) == a("episode_number", str(u.tmdb[1]))
                    ours = ours or a("tmdb_id") == str(u.ident)
                if not ours and a("query") and not any(a(k) for k in ("imdb_id", "tmdb_id", "parent_imdb_id", "parent_tmdb_id")):
                    from .catalogue import plain
                    words = plain(a("query").replace(".", " ")).split()
                    ours = any(all(w in words for w in plain(n).split()) for n in t.names()) and (t.kind == "film" or "s{:02d}e{:02d}".format(*u.tmdb) in words)
                if ours or a("moviehash"):
                    found += [(u, s, ours) for s in self.subtitles(u) if not languages or s[1] in languages] if ours or self.hashes(u, a("moviehash")) else []
        for flag in ("hearing_impaired", "foreign_parts_only", "ai_translated", "machine_translated"):
            how = a(flag) or DEFAULTS[flag]
            if how == "only":
                found = [f for f in found if f[1][3].get(flag)]
            elif how == "exclude":
                found = [f for f in found if not f[1][3].get(flag)]
        rows = [self.row(u, s, a("moviehash")) for u, s, _ in found]
        if a("moviehash"):
            rows.sort(key=lambda x: not x["attributes"]["moviehash_match"])
        page = max(1, r.number("page", 1))
        return as_json({"total_pages": (len(rows) + 49) // 50, "total_count": len(rows), "per_page": 50, "page": page, "data": rows[(page - 1) * 50:page * 50]})

    def hashes(self, unit, wanted):
        return any(wanted in self.world.hashes(p) for p in self.world.posts if p.units == [unit] and p.posted <= self.world.now())

    def row(self, u, s, wanted):
        number, lang, post, traits = s
        t = u.title
        release = post.name if post else "{} machine translation".format(t.title)
        about = {"feature_id": u.ident, "feature_type": "Movie" if t.kind == "film" else "Episode", "year": t.year, "title": t.title if t.kind == "film" else u.name, "imdb_id": int(t.imdb_id[2:]) if t.kind == "film" else None, "tmdb_id": t.tmdb_id if t.kind == "film" else u.ident,
                 "movie_name": "{} - {}".format(t.year, t.title) if t.kind == "film" else "{} - S{:02d}E{:02d}  {}".format(t.title, u.tmdb[0], u.tmdb[1], u.name)}
        if t.kind == "show":
            about.update({"season_number": u.tmdb[0], "episode_number": u.tmdb[1], "parent_imdb_id": int(t.imdb_id[2:]), "parent_title": t.title, "parent_tmdb_id": t.tmdb_id, "parent_feature_id": t.number})
        attributes = {"subtitle_id": str(number), "language": lang, "download_count": number % 977, "new_download_count": number % 41, "hearing_impaired": False, "hd": True, "fps": 23.976, "votes": 0, "ratings": 0.0, "from_trusted": not traits, "foreign_parts_only": False,
                      "upload_date": iso(post.posted + 7200 if post else self.world.birth - 86400), "ai_translated": False, "nb_cd": 1, "slug": str(number), "machine_translated": False, "release": release, "comments": "", "legacy_subtitle_id": None,
                      "uploader": {"uploader_id": 7, "name": "harbourmaster", "rank": "Trusted member"}, "feature_details": about, "url": "https://www.opensubtitles.com/en/subtitles/{}".format(number), "related_links": [],
                      "files": [{"file_id": number, "cd_number": 1, "file_name": release + ".srt"}]}
        attributes.update(traits)
        if wanted:
            attributes["moviehash_match"] = bool(post and len(post.units) == 1 and wanted in self.world.hashes(post))
        return {"id": str(number), "type": "subtitle", "attributes": attributes}

    def download(self, r, signed_in):
        if r.header("Authorization") and not signed_in:
            return as_json({"message": "invalid token"}, 406)
        if not signed_in and not self.anonymous:
            return as_json({"message": "invalid token", "status": 401}, 401)
        ask = r.json() or {}
        number = str(ask.get("file_id", ""))
        found = next(((u, s) for t in self.world.catalogue.titles for u in t.units if number.startswith(str(u.ident)) for s in self.subtitles(u) if str(s[0]) == number), None)
        if not found:
            return as_json({"message": "Invalid file_id", "status": 406}, 406)
        wait = int(self.renews - self.world.now())
        words = "{:02d} hours and {:02d} minutes".format(wait // 3600, wait // 60 % 60)
        when = {"reset_time": words, "reset_time_utc": iso(self.renews, "%Y-%m-%dT%H:%M:%S.000Z")}
        most, used, left = (QUOTA, self.used, self.left) if signed_in else (UNNAMED, self.unnamed, UNNAMED - self.unnamed)
        if left <= 0:
            return as_json(dict({"requests": used + 1, "remaining": -1, "message": "You have downloaded your allowed {} subtitles for 24h.Your quota will be renewed in {} ({} UTC) ".format(most, words, iso(self.renews, "%Y-%m-%d %H:%M:%S"))}, **when), 406)
        used, left = used + 1, left - 1
        if signed_in:
            self.left, self.used = left, used
        else:
            self.unnamed = used
        unit, (_, lang, post, _traits) = found
        text = self.words(unit, found[1])
        token = hashlib.sha1("{} {} {}".format(number, used, signed_in).encode()).hexdigest()
        name = (post.name if post else unit.title.key) + "." + lang + ".srt"
        self.links[token] = (text, self.world.now() - (4 * 3600 if self.spoilt.get(int(number)) == "gone" else 0))
        return as_json(dict({"link": "https://www.opensubtitles.com/download/{}/subfile/{}".format(token, urllib.parse.quote(name)), "file_name": name, "requests": used, "remaining": left, "message": "Your quota will be renewed in {} ({} UTC) ".format(words, iso(self.renews, "%Y-%m-%d %H:%M:%S"))}, **when))
