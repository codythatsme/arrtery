"""A pretend Plex Media Server, after https://developer.plex.tv/pms/.

Worth knowing, because the real one does the same:

* XML unless asked for JSON with `Accept: application/json`. In JSON an empty list is not there at all.
* `ratingKey` is a string, `size` a number, and ratingKeys change when a library is made again.
* /status/sessions gives no outside ids. Ask /library/metadata/<ratingKey> for `Guid`.
* A scan of one folder is GET or POST /library/sections/<id>/refresh?path=…, answers at once with nothing, and
  is ignored without a word when the path is not under that section.
* The history says who only by account number, and knows a play only once it was nearly finished.
* A list can be asked for by what is in it (`title=moon`, `show.title=moon&season.index=1`) and in an order
  (`sort=updatedAt:desc`): "Media Queries" on that page. Of those this one knows only what arrtery asks.
* Where the credits begin is only said to who adds `includeMarkers=1`, which their page does not mention.
* A list says what others call its things only to who adds `includeGuids=1`, which their page does not mention either. Those of an
  episode are its own and not its show's.
"""
import os

from .library import Library
from .serve import Reply, as_json, as_xml, element

TOKEN = "pretend-plex-token"
MACHINE = "pretend-plex-machine"
VERSION = "1.43.1.10611-1e34174b1"


class Plex:
    def __init__(self, world):
        self.world = world
        self.library = Library(world, "plex")
        self.name = "Attic"

    def account(self, who):
        """The owner is always account 1 on their own server."""
        return 1 if who.get("owner") else self.world.plextv.ident(who)

    def answer(self, r, refuse):
        path = r.path.rstrip("/") or "/"
        json = "json" in r.header("Accept")

        def give(container, status=200):
            if json:
                return as_json({"MediaContainer": container}, status)
            return as_xml(element("MediaContainer", container), status, kind="text/xml;charset=utf-8")
        if path == "/identity":
            return give({"size": 0, "claimed": True, "machineIdentifier": MACHINE, "version": VERSION})
        token = r.header("X-Plex-Token") or r.arg("X-Plex-Token")
        who = self.world.plextv.whose(token)
        if refuse or not who:
            return Reply(401, "<html><head><title>Unauthorized</title></head><body><h1>401 Unauthorized</h1></body></html>", "text/html")
        lib, now = self.library, self.world.now()
        bits = path.strip("/").split("/")
        if path == "/":
            return give({"size": 0, "friendlyName": self.name, "machineIdentifier": MACHINE, "myPlex": True, "myPlexSigninState": "ok", "myPlexSubscription": True,
                         "platform": "Linux", "platformVersion": "6.8", "version": VERSION, "updatedAt": int(now), "multiuser": True, "transcoderActiveVideoSessions": sum(p.delivery == "convert" for p in lib.playing)})
        if path == "/accounts":
            from .catalogue import PEOPLE
            people = [{"id": self.account(p), "key": "/accounts/{}".format(self.account(p)), "name": p["username"], "defaultAudioLanguage": "en", "autoSelectAudio": True} for p in PEOPLE]
            return give({"size": len(people), "identifier": "com.plexapp.system.accounts", "Account": people})
        if not who.get("owner") and path.startswith(("/status", "/:/prefs")):
            return Reply(403, "<html><head><title>Forbidden</title></head><body><h1>403 Forbidden</h1></body></html>", "text/html")
        if path == "/status/sessions":
            return give(some("Metadata", [self.session(p, now) for p in lib.playing]))
        if path == "/status/sessions/history/all":
            return give(self.history(r))
        if path in ("/library/sections", "/library/sections/all"):
            return give(some("Directory", [self.section(s) for s in lib.sections], allowSync=False, title1="Plex Library"))
        if path == "/:/prefs":
            return give({"size": 2, "Setting": [{"id": "FriendlyName", "type": "text", "default": "", "value": self.name}, {"id": "FSEventLibraryPartialScanEnabled", "type": "bool", "default": False, "value": False}]})
        if bits[:2] == ["library", "sections"] and len(bits) >= 4:
            section = next((s for s in lib.sections if str(s.id) == bits[2]), None)
            if not section:
                return Reply(404, "<html><head><title>Not Found</title></head><body><h1>404 Not Found</h1></body></html>", "text/html")
            if bits[3] == "refresh":
                if r.method in ("GET", "POST"):
                    where = r.arg("path")
                    ours = section.ours(where) if where else section.folder
                    # Whether the name of a file does anything is not documented, so here it does nothing.
                    if ours and not os.path.isfile(ours):
                        lib.told(section, ours)
                    return Reply(200, "", "text/html")
            if bits[3] in ("all", "allLeaves"):
                leaves = bits[3] == "allLeaves" or r.arg("type") == "4"
                return give(self.paged(r, self.chosen(r, self.listing(section, leaves, r.arg("includeGuids") == "1")), librarySectionID=section.id, librarySectionTitle=section.name, allowSync=False,
                                       viewGroup="movie" if section.kind == "film" else "episode" if leaves else "show"))
        if bits[:2] == ["library", "metadata"] and len(bits) in (3, 4):
            found = [m for n in bits[2].split(",") for m in self.metadata(n, bits[3:] or None)]
            if not found and len(bits) == 3:
                return Reply(404, "<html><head><title>Not Found</title></head><body><h1>404 Not Found</h1></body></html>", "text/html")
            if len(bits) == 4 and bits[3] not in ("children", "allLeaves"):
                return self.world.picture(self.title_of(bits[2])) if bits[3] == "thumb" else None
            if r.arg("includeMarkers") == "1":
                for m in found:
                    if m["type"] in ("movie", "episode") and m.get("duration"):
                        begin = credits_at(m["duration"])
                        m["Marker"] = [{"id": int(m["ratingKey"]), "type": "credits", "final": True, "startTimeOffset": begin, "endTimeOffset": m["duration"]}]
            return give(some("Metadata", found, allowSync=False, identifier="com.plexapp.plugins.library"))
        if bits[:2] == ["library", "metadata"] and bits[3:4] == ["thumb"]:
            return self.world.picture(self.title_of(bits[2]))
        return None

    # Shapes -----------------------------------------------------------------------------------------------------

    def paged(self, r, found, **more):
        start = int(r.header("X-Plex-Container-Start") or r.arg("X-Plex-Container-Start") or 0)
        size = r.header("X-Plex-Container-Size") or r.arg("X-Plex-Container-Size")
        shown = found[start:start + int(size)] if size else found[start:]
        out = some("Metadata", shown, **more)
        if size:
            out.update(totalSize=len(found), offset=start)
        return out

    def chosen(self, r, found):
        """A little of their query language: text is "contains", numbers are "is", and several of them all have to fit."""
        ways = {"title": lambda m: m["title"], "show.title": lambda m: m.get("grandparentTitle", ""), "index": lambda m: m.get("index"), "episode.index": lambda m: m.get("index"),
                "season.index": lambda m: m.get("parentIndex")}
        for k, v in r.query:
            if k in ways:
                found = [m for m in found if (v.lower() in ways[k](m).lower() if k.endswith("title") else str(ways[k](m)) == v)]
        field, _, how = (r.arg("sort") or "").partition(":")
        if field in ("addedAt", "updatedAt", "titleSort"):
            found = sorted(found, key=lambda m: m["title"] if field == "titleSort" else m[field], reverse=how == "desc")
        return found

    def section(self, s):
        return {"allowSync": False, "art": "/:/resources/{}-fanart.jpg".format("movie" if s.kind == "film" else "show"), "composite": "/library/sections/{}/composite/{}".format(s.id, s.scanned), "filters": True,
                "refreshing": any(w[1] is s for w in self.library.waiting), "thumb": "/:/resources/{}.png".format("movie" if s.kind == "film" else "show"), "key": str(s.id),
                "type": "movie" if s.kind == "film" else "show", "title": s.name, "agent": "tv.plex.agents.movie" if s.kind == "film" else "tv.plex.agents.series",
                "scanner": "Plex Movie" if s.kind == "film" else "Plex TV Series", "language": "en-US", "uuid": "pretend-section-{}".format(s.id), "updatedAt": s.scanned, "createdAt": 1700000000,
                "scannedAt": s.scanned, "content": True, "directory": True, "contentChangedAt": s.scanned, "hidden": 0, "Location": [{"id": s.id, "path": s.theirs}]}

    def listing(self, section, leaves, full=False):
        items = [i for i in self.library.items.values() if i.section is section]
        if section.kind == "film" or leaves:
            return [self.leaf(i, full) for i in items]
        titles = {i.unit.title.key: i.unit.title for i in items if i.unit}
        return [self.show(t, full) for t in titles.values()]

    def metadata(self, number, below):
        lib = self.library
        for i in lib.items.values():
            if str(i.number) == number:
                return [self.leaf(i, True)] if not below else []
        for t in self.world.catalogue.known:
            mine = [i for i in lib.items.values() if t.kind == "show" and i.unit and i.unit.title is t]
            if not mine:
                continue
            if str(lib.numbers.get(("show", t.key))) == number:
                if below == ["children"]:
                    return [self.season(t, s) for s in sorted({i.unit.tmdb[0] if i.unit.special else i.unit.season for i in mine})]
                return [self.leaf(i) for i in mine] if below else [self.show(t, True)]
            for s in {i.unit.season for i in mine}:
                if str(lib.numbers.get(("season", t.key, s))) == number:
                    return [self.leaf(i) for i in mine if i.unit.season == s] if below else [self.season(t, s)]
        return []

    def title_of(self, number):
        lib = self.library
        for i in lib.items.values():
            if str(i.number) == number:
                return i.unit.title if i.unit else None
        return next((t for t in self.world.catalogue.known if str(lib.numbers.get(("show", t.key))) == number), None)

    def show(self, t, full=False):
        n = self.library.number(("show", t.key))
        out = {"ratingKey": str(n), "key": "/library/metadata/{}/children".format(n), "guid": "plex://show/" + self.world.plextv.key(t), "type": "show", "title": self.library.called(t), "summary": t.about,
               "year": t.year, "index": 1, "thumb": "/library/metadata/{}/thumb/1".format(n), "duration": t.minutes * 60000, "originallyAvailableAt": t.premiered,
               "leafCount": sum(1 for i in self.library.items.values() if i.unit and i.unit.title is t), "childCount": len(t.season_numbers()), "addedAt": 1700000000, "updatedAt": 1700000000}
        if full:
            out["Guid"] = guids(t)
        return out

    def season(self, t, s):
        n, up = self.library.number(("season", t.key, s)), self.library.number(("show", t.key))
        return {"ratingKey": str(n), "key": "/library/metadata/{}/children".format(n), "parentRatingKey": str(up), "guid": "plex://season/{}-{}".format(self.world.plextv.key(t), s), "type": "season",
                "title": "Season {}".format(s) if s else "Specials", "parentTitle": self.library.called(t), "index": s, "leafCount": sum(1 for i in self.library.items.values() if i.unit and i.unit.title is t and i.unit.season == s)}

    def leaf(self, i, full=False, media=True):
        u, n = i.unit, i.number
        out = {"ratingKey": str(n), "key": "/library/metadata/{}".format(n)}
        if u is None:
            out.update({"guid": "local://{}".format(n), "type": "movie" if i.section.kind == "film" else "episode", "title": os.path.splitext(os.path.basename(i.path))[0]})
        else:
            t = u.title
            if t.kind == "film":
                out.update({"guid": "plex://movie/" + self.world.plextv.key(t), "type": "movie", "title": self.library.calls.get(t.key) or t.title, "year": t.year, "originallyAvailableAt": self.world.day(t.cinema),
                            "contentRating": "PG-13", "rating": t.rating})
                if t.original != t.title:
                    out["originalTitle"] = t.original
            else:
                show, season = self.library.number(("show", t.key)), self.library.number(("season", t.key, u.season))
                out.update({"guid": "plex://episode/{}-{}".format(self.world.plextv.key(t), u.ident), "type": "episode", "title": u.name, "grandparentRatingKey": str(show), "parentRatingKey": str(season),
                            "grandparentGuid": "plex://show/" + self.world.plextv.key(t), "parentGuid": "plex://season/{}-{}".format(self.world.plextv.key(t), u.season),
                            "grandparentTitle": self.library.called(t), "parentTitle": "Specials" if u.special else "Season {}".format(u.season), "index": u.tmdb[1] if u.special else u.episode,
                            "parentIndex": 0 if u.special else u.season, "originallyAvailableAt": u.day, "grandparentThumb": "/library/metadata/{}/thumb/1".format(show)})
            out.update({"summary": t.about, "duration": u.minutes * 60000, "thumb": "/library/metadata/{}/thumb/1".format(n)})
        out.update({"addedAt": i.added, "updatedAt": i.added, "librarySectionID": str(i.section.id), "librarySectionKey": "/library/sections/{}".format(i.section.id), "librarySectionTitle": i.section.name})
        if media:
            minutes = u.minutes if u else 0
            out["Media"] = [{"id": n, "duration": minutes * 60000, "bitrate": 6200, "width": 1920, "height": 1080, "aspectRatio": 1.78, "audioChannels": 6, "audioCodec": "ac3", "videoCodec": "h264", "videoResolution": "1080",
                             "container": "mkv", "videoFrameRate": "24p", "Part": [{"id": n, "key": "/library/parts/{}/1/file.mkv".format(n), "duration": minutes * 60000, "file": i.section.seen(i.path), "size": i.bytes,
                                                                                   "container": "mkv"}]}]
        if full and u:
            out["Guid"] = guids(u.title) if u.title.kind == "film" else [{"id": "tmdb://{}".format(u.ident)}, {"id": "tvdb://{}".format(8_000_000 + u.ident % 1_000_000)}]
        return out

    def session(self, p, now):
        item = self.library.item(p.unit)
        if item is None:        # nothing on disk: somebody plays it all the same, from a file we cannot see
            from .library import Item, Section
            item = Item.__new__(Item)
            section = Section(1 if p.unit.title.kind == "film" else 2, "Films" if p.unit.title.kind == "film" else "TV", p.unit.title.kind, "/media", "/media")
            item.path, item.unit, item.number, item.section, item.added, item.bytes = "/media/{}.mkv".format(p.unit.key), p.unit, self.library.number(p.unit.key), section, 1700000000, 4_000_000_000
        out = self.leaf(item)
        converted, remuxed = p.delivery == "convert", p.delivery == "remux"
        part = out["Media"][0]["Part"][0]
        part["decision"] = "transcode" if converted or remuxed else "directplay"
        stream = lambda n, kind, extra, how: dict({"id": str(n), "streamType": kind, "index": kind - 1, "selected": True, "location": "direct" if not (converted or remuxed) else "segments-av"}, decision=how, **extra)
        sound = p.sound if p.sound != "direct" else "direct"
        part["Stream"] = [stream(1, 1, {"codec": "h264", "displayTitle": "1080p (H.264)", "width": 1920, "height": 1080}, "transcode" if converted else "copy"),
                          stream(2, 2, {"codec": "ac3", "channels": 6, "displayTitle": "English (AC3 5.1)", "language": "English", "languageCode": "eng"}, "transcode" if sound == "convert" else "copy")]
        if p.captions:
            part["Stream"].append(stream(3, 3, {"codec": "srt", "displayTitle": "Subtitles", "language": p.captions, "languageTag": p.captions, "languageCode": LONG.get(p.captions, p.captions)}, "burn" if converted else "copy"))
        kbps = p.kbps or (4000 if converted else 6200)
        out.update({"sessionKey": str(p.number), "viewOffset": int(p.at(now) * 1000),
                    "User": {"id": str(self.account(p.who)), "thumb": "https://plex.tv/users/{}/avatar?c=1".format(p.who["key"]), "title": p.who["username"]},
                    "Player": {"address": p.address, "machineIdentifier": "pretend-player-{}".format(p.player.lower().replace(" ", "-")), "model": "", "platform": "tvOS", "platformVersion": "26.1", "product": p.product,
                               "profile": "", "remotePublicAddress": "198.51.100.20" if p.away else "192.0.2.1", "state": "paused" if p.paused else "playing", "title": p.player, "vendor": "", "version": "9.1",
                               "local": not p.away, "relayed": False, "secure": True, "userID": self.account(p.who)},
                    "Session": {"id": "pretend-session-{}".format(p.number), "bandwidth": kbps, "location": "wan" if p.away else "lan"}})
        if converted or remuxed or sound == "convert":
            out["TranscodeSession"] = {"key": "/transcode/sessions/pretend-{}".format(p.number), "throttled": False, "complete": False, "progress": round(100 * p.at(now) / p.length, 1), "size": -22, "speed": 1.8,
                                       "error": False, "duration": int(p.length * 1000), "context": "streaming", "sourceVideoCodec": "h264", "sourceAudioCodec": "ac3", "videoDecision": "transcode" if converted else "copy",
                                       "audioDecision": "transcode" if sound == "convert" else "copy", "protocol": "hls", "container": "mpegts", "videoCodec": "h264", "audioCodec": "aac", "audioChannels": 2, "transcodeHwRequested": True}
        return out

    def history(self, r):
        past = list(self.library.past)
        for k, v in r.query:        # "viewedAt>=17…" arrives as the name "viewedAt>" and a value
            if k in ("viewedAt>", "viewedAt>=") and v.isdigit():
                past = [p for p in past if p.at >= int(v)]
        if r.arg("accountID"):
            past = [p for p in past if str(self.account(p.who)) == r.arg("accountID")]
        past.sort(key=lambda p: p.at, reverse=r.arg("sort", "viewedAt:asc").endswith("desc"))
        out = []
        for p in past:
            item, t = self.library.item(p.unit), p.unit.title
            entry = {"historyKey": "/status/sessions/history/{}".format(p.number), "title": p.unit.name or t.title, "type": "movie" if t.kind == "film" else "episode", "viewedAt": p.at,
                     "accountID": self.account(p.who), "deviceID": 1, "originallyAvailableAt": p.unit.day or self.world.day(t.cinema)}
            if item:                # once the file is gone, so are its keys
                entry.update({"key": "/library/metadata/{}".format(item.number), "ratingKey": str(item.number), "librarySectionID": str(item.section.id)})
            if t.kind == "show":
                entry.update({"grandparentTitle": self.library.called(t), "index": p.unit.episode or p.unit.tmdb[1], "parentIndex": 0 if p.unit.special else p.unit.season})
                if item:
                    entry["grandparentKey"] = "/library/metadata/{}".format(self.library.number(("show", t.key)))
            out.append(entry)
        return self.paged(r, out)


LONG = {"en": "eng", "es": "spa", "de": "ger", "fr": "fre", "nl": "dut", "ja": "jpn"}


def credits_at(length):
    """Both media servers say that the credits are the last twentieth."""
    return length * 19 // 20


def some(name, found, **more):
    out = dict(size=len(found), **more)
    if found:
        out[name] = found
    return out


def guids(t):
    return [{"id": "imdb://" + t.imdb_id}, {"id": "tmdb://{}".format(t.tmdb_id)}, {"id": "tvdb://{}".format(t.tvdb_id)}]
