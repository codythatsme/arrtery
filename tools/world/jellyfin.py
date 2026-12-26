"""A pretend Jellyfin, after its OpenAPI document (12.4).

* Time is counted in ticks: ten million to the second. Dates have seven decimals.
* Ids are 32 hexadecimal digits without dashes.
* /Sessions lists every open app, playing or not. Only those with NowPlayingItem are watching.
* `Path` and `ProviderIds` come only when `fields` asks for them.
* The key goes in `Authorization: MediaBrowser Token="…"`, or in the address as ?ApiKey=, which ends up in logs.
  The old ways, X-Emby-Token, X-MediaBrowser-Token, X-Emby-Authorization and ?api_key=, are refused since 12
  unless the owner turned them on again: `./dev world library old_keys=1`.
* POST /Library/Media/Updated says 204 to anything, and looks a while later.
* It keeps no history: of each thing only how often somebody saw it and when they last did.
* Where the credits begin is a "media segment" of the type Outro, since 10.10.
"""
import hashlib
import re

from .catalogue import PEOPLE
from .clock import iso
from .library import Library
from .plex import LONG, credits_at
from .serve import Reply, as_json

KEY = "pretend-jellyfin-key"
PASSWORD = "pretend-password"
VERSION = "12.4.0"
TICKS = 10_000_000


def ident(what):
    return hashlib.md5(("jellyfin" + str(what)).encode()).hexdigest()


class Jellyfin:
    def __init__(self, world):
        self.world = world
        self.library = Library(world, "jellyfin")
        self.library.delay = 2.0
        self.tokens, self.quick = {}, {}
        self.server = ident("server")
        self.said = []                  # paths it was told about
        self.old_keys = False           # EnableLegacyAuthorization, which 12 sets to false for everybody

    def who(self, r, refuse):
        """(may it, who): an API key is nobody in particular."""
        m = re.search(r'Token="?([^",]+)', self.introduction(r))
        token = m.group(1) if m else (self.old_keys and (r.header("X-Emby-Token") or r.header("X-MediaBrowser-Token"))) or r.arg("ApiKey") or (self.old_keys and r.arg("api_key"))
        if refuse or not token:
            return False, None
        return (True, None) if token == KEY else (token in self.tokens, self.tokens.get(token))

    def introduction(self, r):
        """What an app says of itself: 'MediaBrowser Client="…", Token="…"'."""
        said = r.header("Authorization") or (self.old_keys and r.header("X-Emby-Authorization")) or ""
        return said if said.lower().startswith("mediabrowser ") or self.old_keys else ""

    def answer(self, r, refuse):
        path = r.path.rstrip("/")
        low = path.lower()
        now = self.world.now()
        public = {"LocalAddress": r.base + "/jellyfin", "ServerName": "Attic Two", "Version": VERSION, "ProductName": "Jellyfin Server", "OperatingSystem": "", "Id": self.server, "StartupWizardCompleted": True}
        if low == "/system/info/public":
            return as_json(public)
        if low == "/system/ping":
            return as_json("Jellyfin Server")
        if low == "/users/authenticatebyname" and r.method == "POST":
            ask = r.json() or {}
            if 'client="' not in self.introduction(r).lower():
                return Reply(400, "Error processing request.")
            who = next((p for p in PEOPLE if p["username"] == ask.get("Username")), None)
            if refuse or not who or ask.get("Pw") != PASSWORD:
                return Reply(401, "Error processing request.")
            return as_json(self.signed_in(who))
        if low == "/quickconnect/enabled":
            return as_json(True)
        if low == "/quickconnect/initiate":
            secret = ident("quick{}".format(len(self.quick)))
            q = {"Authenticated": False, "Secret": secret, "Code": "{:06d}".format(int(secret[:8], 16) % 1_000_000), "DeviceId": "", "DeviceName": "", "AppName": "", "AppVersion": "", "DateAdded": date(now)}
            self.quick[secret] = [q, None]
            return as_json(q)
        if low == "/quickconnect/connect":
            q = self.quick.get(r.arg("secret") or r.arg("Secret"))
            return as_json(q[0]) if q else Reply(404, "Unknown secret")
        if low == "/users/authenticatewithquickconnect":
            q = self.quick.get((r.json() or {}).get("Secret"))
            return as_json(self.signed_in(q[1])) if q and q[1] else Reply(401, "")
        ok, who = self.who(r, refuse)
        if not ok:
            return Reply(401, "")
        lib = self.library
        if low == "/system/info":
            return as_json(dict(public, HasPendingRestart=False, IsShuttingDown=False, SupportsLibraryMonitor=True, WebSocketPortNumber=8096, CanSelfRestart=True, HasUpdateAvailable=False, SystemArchitecture="X64"))
        if low == "/users":
            return as_json([self.user(p) for p in PEOPLE])
        if low == "/users/me":
            return as_json(self.user(who)) if who else Reply(400, "")
        if low == "/sessions":
            return as_json([self.session(p, now) for p in lib.playing] + [self.idle(PEOPLE[0], now)])
        if low == "/library/virtualfolders":
            return as_json([{"Name": s.name, "Locations": [s.theirs], "CollectionType": "movies" if s.kind == "film" else "tvshows", "LibraryOptions": {}, "ItemId": ident(s.kind), "RefreshStatus": "Idle"} for s in lib.sections])
        if low == "/library/refresh" and r.method == "POST":
            for s in lib.sections:
                lib.told(s)
            return Reply(204)
        if low == "/library/media/updated" and r.method == "POST":
            for u in (r.json() or {}).get("Updates", []):
                self.said.append(u)
                for s in lib.sections:
                    ours = s.ours(u.get("Path", ""))
                    if ours:
                        lib.told(s, ours if "." not in ours.rsplit("/", 1)[1] else ours.rsplit("/", 1)[0])
            return Reply(204)
        m = re.fullmatch(r"/mediasegments/([0-9a-f]+)", low)
        if m:
            length = next((i.unit.minutes * 60 * TICKS for i in lib.items.values() if i.unit and self.item(i)["Id"] == m.group(1)), None)
            wanted = (r.arg("includeSegmentTypes") or "Outro").lower().split(",")
            found = [{"Id": ident("outro" + m.group(1)), "ItemId": m.group(1), "Type": "Outro", "StartTicks": credits_at(length), "EndTicks": length}] if length and "outro" in wanted else []
            return as_json({"Items": found, "TotalRecordCount": len(found), "StartIndex": 0}) if length else Reply(404, "")
        m = re.fullmatch(r"(?:/users/([^/]+))?/items(?:/([0-9a-f]+))?", low)
        if m:
            user = next((p for p in PEOPLE if ident(p["key"]) == (m.group(1) or (r.arg("userId") or "").replace("-", ""))), who)
            return self.items(r, user, m.group(2))
        if re.fullmatch(r"/items/[0-9a-f]+/images/primary", low):
            one = next((t for t in self.world.catalogue.titles if ident(t.key) == low.split("/")[2]), None)
            return self.world.picture(one)
        return None

    def items(self, r, user, one):
        lib, wanted = self.library, [w for w in (r.arg("includeItemTypes") or "").lower().split(",") if w]
        fields = (r.arg("fields") or "").lower().split(",") + (["datecreated"] if (r.arg("sortBy") or "").lower().split(",")[0] == "datecreated" else [])
        found = []
        for i in lib.items.values():
            found.append((self.kind(i), self.item(i, fields + (["path", "providerids", "mediasources"] if one else []), user)))
        for t in [t for t in self.world.catalogue.known if t.kind == "show"]:
            mine = [i for i in lib.items.values() if i.unit and i.unit.title is t]
            if mine:
                found.append(("series", {"Name": lib.called(t), "ServerId": self.server, "Id": ident(t.key), "Type": "Series", "IsFolder": True, "ProductionYear": t.year, "PremiereDate": t.premiered + "T00:00:00.0000000Z",
                                         "ProviderIds": provider(t)} if one or "providerids" in fields else {"Name": lib.called(t), "ServerId": self.server, "Id": ident(t.key), "Type": "Series", "IsFolder": True, "ProductionYear": t.year}))
        if one:
            hit = next((d for _, d in found if d["Id"] == one), None)
            return as_json(hit) if hit else Reply(404, "Error processing request.")
        if r.arg("ids"):
            found = [f for f in found if f[1]["Id"] in r.arg("ids").replace("-", "").split(",")]
        elif r.arg("recursive", "false").lower() != "true":     # without it: only the top level, which is the libraries
            found = [("collectionfolder", {"Name": s.name, "Id": ident(s.kind), "Type": "CollectionFolder", "IsFolder": True}) for s in lib.sections] if not r.arg("parentId") else [f for f in found if f[0] in ("movie", "series")]
        elif r.arg("parentId"):
            found = [f for f in found if r.arg("parentId").replace("-", "") in (f[1].get("SeriesId"), f[1].get("SeasonId"))]
        if wanted:
            found = [f for f in found if f[0] in wanted]
        for asked, key in (("parentIndexNumber", "ParentIndexNumber"), ("indexNumber", "IndexNumber")):
            if r.arg(asked):
                found = [f for f in found if str(f[1].get(key)) == r.arg(asked)]
        if r.arg("searchTerm"):
            found = [f for f in found if r.arg("searchTerm").lower() in f[1]["Name"].lower()]
        if "isplayed" in (r.arg("filters") or "").lower() or r.arg("isPlayed", "").lower() == "true":
            found = [f for f in found if f[1].get("UserData", {}).get("Played")]
        order = {"datecreated": lambda f: f[1].get("DateCreated", ""), "dateplayed": lambda f: f[1].get("UserData", {}).get("LastPlayedDate", "")}.get((r.arg("sortBy") or "").lower().split(",")[0])
        if order:
            found.sort(key=order, reverse=r.arg("sortOrder", "").lower().startswith("desc"))
        start, limit = r.number("startIndex"), r.number("limit")
        return as_json({"Items": [d for _, d in (found[start:start + limit] if limit else found[start:])], "TotalRecordCount": len(found), "StartIndex": start})

    def kind(self, i):
        return "movie" if i.section.kind == "film" else "episode"

    def item(self, i, fields=(), user=None):
        import os
        u = i.unit
        out = {"Name": (u.name or self.library.calls.get(u.title.key) or u.title.title) if u else os.path.splitext(os.path.basename(i.path))[0], "ServerId": self.server, "Id": ident(u.title.key if u and u.title.kind == "film" else u.key if u else i.path),
               "Type": "Movie" if i.section.kind == "film" else "Episode", "IsFolder": False, "MediaType": "Video", "RunTimeTicks": (u.minutes if u else 0) * 60 * TICKS, "Container": "mkv", "LocationType": "FileSystem"}
        if u:
            t = u.title
            out["ProductionYear"] = t.year
            if t.kind == "show":
                out.update({"SeriesName": self.library.called(t), "SeriesId": ident(t.key), "SeasonId": ident((t.key, u.season)), "SeasonName": "Season {}".format(u.season), "IndexNumber": u.tmdb[1] if u.special else u.episode,
                            "ParentIndexNumber": 0 if u.special else u.season, "PremiereDate": u.day + "T00:00:00.0000000Z"})
            else:
                out["PremiereDate"] = self.world.day(t.cinema) + "T00:00:00.0000000Z"
            if "providerids" in fields:
                out["ProviderIds"] = provider(t) if t.kind == "film" else {"Tvdb": str(8_000_000 + u.ident % 1_000_000)}
        if "datecreated" in fields:
            out["DateCreated"] = date(i.added)
        if "path" in fields:
            out["Path"] = i.section.seen(i.path)
        if "mediasources" in fields:
            out["MediaSources"] = [{"Id": out["Id"], "Path": i.section.seen(i.path), "Protocol": "File", "Container": "mkv", "Size": i.bytes, "Name": os.path.basename(i.path)}]
        if user and u:
            plays = [p for p in self.library.past if p.who is user and p.unit is u]
            out["UserData"] = {"PlaybackPositionTicks": 0, "PlayCount": len(plays), "IsFavorite": False, "Played": bool(plays), "Key": out["Id"], "ItemId": out["Id"]}
            if plays:
                out["UserData"]["LastPlayedDate"] = date(plays[-1].at)
        return out

    def user(self, who):
        return {"Name": who["username"], "ServerId": self.server, "Id": ident(who["key"]), "HasPassword": True, "HasConfiguredPassword": True, "HasConfiguredEasyPassword": False, "EnableAutoLogin": False,
                "LastLoginDate": date(self.world.now() - 7200), "LastActivityDate": date(self.world.now() - 60), "Configuration": {}, "Policy": {"IsAdministrator": bool(who.get("owner")), "IsHidden": False, "IsDisabled": False}}

    def signed_in(self, who):
        token = ident("token" + who["key"])
        self.tokens[token] = who
        return {"User": self.user(who), "SessionInfo": self.idle(who, self.world.now()), "AccessToken": token, "ServerId": self.server}

    def idle(self, who, now):
        return {"PlayState": {"CanSeek": False, "IsPaused": False, "IsMuted": False, "RepeatMode": "RepeatNone", "PlaybackOrder": "Default"}, "AdditionalUsers": [], "Capabilities": {"PlayableMediaTypes": [], "SupportedCommands": []},
                "RemoteEndPoint": "10.0.0.30", "PlayableMediaTypes": [], "Id": ident("idle" + who["key"]), "UserId": ident(who["key"]), "UserName": who["username"], "Client": "Jellyfin Web", "LastActivityDate": date(now - 40),     # check: invented
                "LastPlaybackCheckIn": "0001-01-01T00:00:00.0000000Z", "DeviceName": "Browser", "DeviceId": "pretend-browser", "ApplicationVersion": VERSION, "IsActive": True, "SupportsMediaControl": False, "SupportsRemoteControl": False,
                "NowPlayingQueue": [], "HasCustomDeviceName": False, "ServerId": self.server, "SupportedCommands": []}

    def session(self, p, now):
        item = self.library.item(p.unit)
        out = self.idle(p.who, now)
        playing = self.item(item, ("path", "providerids")) if item else {"Name": p.unit.name or p.unit.title.title, "Id": ident(p.unit.key), "Type": "Movie" if p.unit.title.kind == "film" else "Episode", "RunTimeTicks": p.unit.minutes * 60 * TICKS,
                                                                        "ProductionYear": p.unit.title.year, "Path": "/media/{}.mkv".format(p.unit.key)}
        playing["MediaStreams"] = [{"Index": 0, "Type": "Video", "Codec": "h264", "IsDefault": True}, {"Index": 1, "Type": "Audio", "Codec": "ac3", "Language": "eng", "Channels": 6}]
        if p.captions:
            playing["MediaStreams"].append({"Index": 2, "Type": "Subtitle", "Codec": "subrip", "Language": LONG.get(p.captions, p.captions), "IsExternal": False})
        if not item and p.unit.title.kind == "show":
            playing.update({"SeriesName": p.unit.title.title, "IndexNumber": p.unit.episode, "ParentIndexNumber": p.unit.season})
        out.update({"Id": ident("session{}".format(p.number)), "RemoteEndPoint": "198.51.100.20" if p.away else p.address, "Client": p.product, "DeviceName": p.player, "DeviceId": "pretend-" + p.player.lower().replace(" ", "-"),
                    "LastActivityDate": date(now), "LastPlaybackCheckIn": date(now), "NowPlayingItem": playing})
        out["PlayState"].update({"PositionTicks": int(p.at(now) * TICKS), "CanSeek": True, "IsPaused": p.paused, "VolumeLevel": 100, "AudioStreamIndex": 1, "SubtitleStreamIndex": 2 if p.captions else -1, "MediaSourceId": playing["Id"],
                                 "PlayMethod": {"direct": "DirectPlay", "remux": "DirectStream", "convert": "Transcode"}[p.delivery]})
        if p.delivery != "direct":
            out["TranscodingInfo"] = {"AudioCodec": "aac", "VideoCodec": "h264", "Container": "ts", "IsVideoDirect": p.delivery == "remux", "IsAudioDirect": p.sound != "convert", "Bitrate": (p.kbps or 4000) * 1000, "Framerate": 24.0,
                                      "CompletionPercentage": round(100 * p.at(now) / p.length, 1), "Width": 1280, "Height": 720, "AudioChannels": 2, "HardwareAccelerationType": "none", "TranscodeReasons": [p.why or "ContainerNotSupported"]}
        return out


def provider(t):
    return {"Imdb": t.imdb_id, "Tmdb": str(t.tmdb_id), "Tvdb": str(t.tvdb_id)}


def date(at):
    return iso(at, "%Y-%m-%dT%H:%M:%S") + ".0000000Z"
