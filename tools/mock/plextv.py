"""The plex.tv side: signing in with a pin, accounts, friends, and watchlists three ways.

plex.tv                 /api/v2/pins, /user, /resources, /friends, /ping; /api/users (XML); /users/account.json
app.plex.tv             the page where a person says yes. It has a button here.
discover.provider…      a watchlist by token. The list has no outside ids: each title has to be asked for.
community.plex.tv       GraphQL: friends, and one friend's watchlist
rss.plex.tv             two feeds, "mine" and "friends". The friends' feed does not say which friend.

Shapes from https://forums.plex.tv/t/authenticating-with-plex/609370 and the projects that use these
addresses; most of it is not documented by Plex. A container size of 50 or more is refused, as people report.
"""
import base64
import hashlib
import json

from .catalogue import PEOPLE
from .clock import iso, rfc822
from .plex import MACHINE, TOKEN, guids, some
from .serve import Reply, as_json, as_xml, element
from xml.sax.saxutils import escape

FEEDS = {"mock-feed-mine": "mine", "mock-feed-friends": "friends"}
MOST = 49


class PlexTv:
    def __init__(self, mock):
        self.mock = mock
        self.pins, self.tokens = {}, {TOKEN: PEOPLE[0]}
        self.watchlist = []                # (who, title, when), newest last
        self.nameless = set()           # titles that nobody has put outside ids to yet
        self.pin_count = 700_000_000

    def ident(self, who):
        return 40_000_001 + PEOPLE.index(who)

    def uuid(self, who):
        return hashlib.md5(("plex" + who["key"]).encode()).hexdigest()[:16]

    def key(self, title):
        return hashlib.md5(("plex" + title.key).encode()).hexdigest()[:24]

    def whose(self, token):
        return self.tokens.get(token)

    def token(self, who):
        token = TOKEN if who.get("owner") else "mock-plex-token-" + who["key"]
        self.tokens[token] = who
        return token

    def sign_in(self, who, code=None):
        """The person says yes on Plex's page. Without a code: to every pin still waiting."""
        hit = [p for p in self.pins.values() if p["authToken"] is None and code in (None, p["code"])]
        for p in hit:
            p["authToken"] = self.token(who)
        return len(hit)

    def add_to_watchlist(self, who, title):
        self.remove_from_watchlist(who, title)
        self.watchlist.append((who, title, self.mock.now()))

    def remove_from_watchlist(self, who, title):
        self.watchlist = [w for w in self.watchlist if not (w[0] is who and w[1] is title)]

    def answer(self, r, refuse):
        host = r.host or "plex.tv"
        if host == "app.plex.tv":
            return Reply(200, PAGE.replace("PEOPLE", "".join('<button data-who="{0[key]}">{0[name]}</button>'.format(p) for p in PEOPLE)), "text/html; charset=utf-8")
        if host == "rss.plex.tv":
            return self.feed(r, refuse)
        token = r.header("X-Plex-Token") or r.arg("X-Plex-Token")
        who = None if refuse else self.whose(token)
        path = r.path.rstrip("/")
        if host in ("discover.provider.plex.tv", "metadata.provider.plex.tv"):
            return self.discover(r, path, who)
        if host == "community.plex.tv":
            return self.community(r, who)
        if path == "/api/v2/pins" and r.method == "POST":
            client = r.header("X-Plex-Client-Identifier") or r.arg("X-Plex-Client-Identifier")
            if not client:
                return as_json({"errors": [{"code": 1000, "message": "X-Plex-Client-Identifier is missing", "status": 400}]}, 400)
            self.pin_count += 1
            now, strong = self.mock.now(), r.arg("strong") in ("true", "1")
            seed = hashlib.sha256(str(self.pin_count).encode()).digest()
            code = base64.b32encode(seed).decode().lower()[:25 if strong else 4]
            pin = {"id": self.pin_count, "code": code, "product": r.header("X-Plex-Product") or r.arg("X-Plex-Product") or "", "trusted": False, "qr": "https://plex.tv/api/v2/pins/qr/" + code,
                   "clientIdentifier": client, "location": {"code": "ZZ", "country": "Nowhere", "city": "Harbour", "in_privacy_restricted_country": False}, "expiresIn": 1800, "createdAt": iso(now),
                   "expiresAt": iso(now + 1800), "authToken": None, "newRegistration": None}
            self.pins[self.pin_count] = pin
            return as_json(pin, 201)
        if path.startswith("/api/v2/pins/"):
            pin = self.pins.get(int(path.split("/")[-1])) if path.split("/")[-1].isdigit() else None
            now = self.mock.now()
            from .clock import moment
            if not pin or moment(pin["expiresAt"]) < now:
                return as_json({"errors": [{"code": 1020, "message": "Code not found or expired", "status": 404}]}, 404)
            return as_json(dict(pin, expiresIn=int(moment(pin["expiresAt"]) - now)))
        if not who:
            if path.startswith("/api/v2"):
                return as_json({"errors": [{"code": 1001, "message": "User could not be authenticated", "status": 401}]}, 401)
            return Reply(401, '<?xml version="1.0" encoding="UTF-8"?>\n<errors><error>Invalid authentication token.</error></errors>', "application/xml")
        if path == "/api/v2/ping":
            return as_json({"pong": True})
        if path == "/api/v2/user":
            return as_json(dict(self.person(who), authToken=token, hasPassword=True, subscription={"active": bool(who.get("owner")), "status": "Active" if who.get("owner") else "Inactive", "plan": None}))
        if path == "/users/account.json":
            return as_json({"user": dict(self.person(who), authToken=token)})
        if path in ("/api/v2/friends", "/api/v2/home/users"):
            friends = [self.person(p) for p in PEOPLE if p is not who]
            return as_json(friends if "friends" in path else {"id": 1, "users": friends})
        if path == "/api/users":        # XML whatever you ask for
            users = [dict(id=self.ident(p), title=p["username"], username=p["username"], email=self.person(p)["email"], thumb=self.person(p)["thumb"],
                          Server=[{"id": 1, "serverId": 1, "machineIdentifier": MACHINE, "name": self.mock.plex.name, "numLibraries": 2, "owned": True}]) for p in PEOPLE if not p.get("owner")]
            return as_xml(element("MediaContainer", {"friendlyName": "myPlex", "identifier": "com.plexapp.plugins.myplex", "machineIdentifier": MACHINE, "totalSize": len(users), "size": len(users), "User": users}), kind="application/xml")
        if path == "/api/v2/resources":
            # The first address is the kind that does not answer from here. There usually is one.
            server = {"name": self.mock.plex.name, "product": "Plex Media Server", "productVersion": "1.43.1", "platform": "Linux", "device": "PC", "clientIdentifier": MACHINE, "createdAt": iso(1700000000),
                      "lastSeenAt": iso(self.mock.now()), "provides": "server", "ownerId": None if who.get("owner") else self.ident(PEOPLE[0]), "owned": bool(who.get("owner")), "accessToken": self.token(who), "publicAddress": "198.51.100.10",
                      "httpsRequired": False, "relay": True, "presence": True, "connections": [
                          {"protocol": "http", "address": "192.0.2.10", "port": 32400, "uri": "http://192.0.2.10:32400", "local": True, "relay": False, "IPv6": False},
                          {"protocol": "http", "address": "127.0.0.1", "port": int(r.base.rsplit(":", 1)[1]), "uri": r.base + "/plex", "local": True, "relay": False, "IPv6": False}]}
            player = {"name": "Living Room", "product": "TV App", "clientIdentifier": "mock-player-living-room", "provides": "client,player", "owned": True, "accessToken": None, "connections": []}
            return as_json([server, player])
        return None

    def person(self, who):
        return {"id": self.ident(who), "uuid": self.uuid(who), "username": who["username"], "title": who["username"], "friendlyName": who["name"], "email": who["key"] + "@example.com", "thumb": "https://plex.tv/users/{}/avatar?c=1".format(self.uuid(who)),
                "home": False, "restricted": False}

    # Watchlists -----------------------------------------------------------------------------------------------------

    def list_of(self, who):
        """Newest first."""
        return [t for w, t, _ in reversed(self.watchlist) if w is who]

    def card(self, t, full=False):
        kind = "movie" if t.kind == "film" else "show"
        out = {"guid": "plex://{}/{}".format(kind, self.key(t)), "ratingKey": self.key(t), "key": "/library/metadata/{}{}".format(self.key(t), "" if kind == "movie" else "/children"), "type": kind,
               "title": t.english or t.title if kind == "show" else t.title, "slug": t.key, "year": t.year, "originallyAvailableAt": self.mock.day(t.cinema) if kind == "movie" else t.premiered, "duration": t.minutes * 60000,
               "publicPagesURL": "https://watch.plex.tv/{}/{}".format(kind, t.key), "userState": False, "addedAt": 1600000000,
               "Image": [{"alt": t.title, "type": "coverPoster", "url": "https://image.tmdb.org/t/p/original/{}.jpg".format(t.key)}]}
        if full:
            out.update({"summary": t.about, "Guid": guids(t), "source": "provider://tv.plex.provider.metadata"})
            if t in self.nameless:
                del out["Guid"]
        return out

    def discover(self, r, path, who):
        if not who:
            return as_json({"error": "Unauthorized", "message": "Unauthorized", "statusCode": 401}, 401)
        bits = path.strip("/").split("/")
        if bits[:3] == ["library", "sections", "watchlist"]:
            start = int(r.header("X-Plex-Container-Start") or r.arg("X-Plex-Container-Start") or 0)
            size = int(r.header("X-Plex-Container-Size") or r.arg("X-Plex-Container-Size") or 20)
            if size > MOST:
                return as_json({"error": "Bad Request", "message": "Invalid value provided for x-plex-container-size!", "statusCode": 400}, 400)
            titles = self.list_of(who)
            shown = [self.card(t) for t in titles[start:start + size]]
            return as_json({"MediaContainer": some("Metadata", shown, librarySectionID="watchlist", librarySectionTitle="Watchlist", offset=start, totalSize=len(titles), identifier="tv.plex.provider.discover")})
        title = next((t for t in self.mock.catalogue.titles if self.key(t) == (bits[2] if len(bits) > 2 else r.arg("ratingKey"))), None)
        if bits[:2] == ["library", "metadata"] and len(bits) > 2:
            if not title:
                return as_json({"error": "Not Found", "statusCode": 404}, 404)
            if bits[3:] == ["userState"]:
                when = next((at for w, t, at in self.watchlist if w is who and t is title), None)
                return as_json({"MediaContainer": {"size": 1, "UserState": dict({"ratingKey": self.key(title), "type": "movie", "viewCount": 0}, **({"watchlistedAt": int(when)} if when else {}))}})
            return as_json({"MediaContainer": {"offset": 0, "totalSize": 1, "identifier": "tv.plex.provider.discover", "size": 1, "Metadata": [self.card(title, True)]}})
        if bits[0] == "actions" and r.method == "PUT" and title:
            (self.add_to_watchlist if bits[1] == "addToWatchlist" else self.remove_from_watchlist)(who, title)
            return as_json({"MediaContainer": {"size": 0}})
        return None

    def community(self, r, who):
        ask = r.json() or {}
        if not who:
            return as_json({"errors": [{"message": "Not authorized", "extensions": {"code": "UNAUTHENTICATED"}}]}, 401)
        query, given = ask.get("query", ""), ask.get("variables") or {}
        if "allFriendsV2" in query:
            return as_json({"data": {"allFriendsV2": [{"user": {"id": self.uuid(p), "username": p["username"], "displayName": p["name"]}} for p in PEOPLE if p is not who]}})
        if "watchlist" in query.lower():
            ident = given.get("uuid") or given.get("id") or (given.get("user") or {}).get("id")
            friend = next((p for p in PEOPLE if self.uuid(p) == ident), None)
            if not friend:
                return as_json({"errors": [{"message": "User not found"}], "data": {"user": None}})
            titles, start = self.list_of(friend), int(base64.b64decode(given["after"]).decode()) if given.get("after") else 0
            first = min(int(given.get("first") or 20), 100)
            nodes = [{"id": self.key(t), "title": self.card(t)["title"], "type": "MOVIE" if t.kind == "film" else "SHOW", "publicPagesURL": self.card(t)["publicPagesURL"]} for t in titles[start:start + first]]
            more = start + first < len(titles)
            return as_json({"data": {"user": {"watchlist": {"nodes": nodes, "pageInfo": {"hasNextPage": more, "endCursor": base64.b64encode(str(start + first).encode()).decode() if more else None}}}}})
        return as_json({"errors": [{"message": "The mock server only knows allFriendsV2 and user.watchlist"}]}, 400)

    def feed(self, r, refuse):
        which = FEEDS.get(r.path.strip("/"))
        if refuse or not which:
            return Reply(404, "Not Found")
        entries = [w for w in reversed(self.watchlist) if bool(w[0].get("owner")) == (which == "mine")][:50]     # a feed is never the whole list
        name = "My Watchlist" if which == "mine" else "Friends' Watchlist"
        # Real feeds miss ids now and then. Here the films with a foreign title have no tmdb id.
        ids = lambda t: [g["id"] for g in guids(t) if not (g["id"].startswith("tmdb") and t.original != t.title)]
        label = lambda t: "{} ({})".format(self.card(t)["title"], t.year)
        if r.arg("format") == "json":
            return as_json({"title": name, "links": {"self": "https://rss.plex.tv{}?format=json".format(r.path)}, "description": name, "category": name, "items": [
                {"title": label(t), "pubDate": rfc822(at), "link": self.card(t)["publicPagesURL"], "guids": ids(t), "description": t.about, "category": "movie" if t.kind == "film" else "show",
                 "credits": [{"credit": n, "role": "actor"} for n in t.cast], "thumbnail": {"url": self.card(t)["Image"][0]["url"]}, "keywords": [g.lower() for g in t.genres]} for _, t, at in entries]})
        items = "".join('<item><title>{}</title><pubDate>{}</pubDate><link>{}</link><description>{}</description><category>{}</category>{}<guid isPermaLink="false">{}</guid></item>'.format(
            escape(label(t)), rfc822(at), self.card(t)["publicPagesURL"], escape(t.about), "movie" if t.kind == "film" else "show",
            "".join('<media:credit role="actor">{}</media:credit>'.format(n) for n in t.cast), ids(t)[0] if t.kind == "film" else ids(t)[-1]) for _, t, at in entries)
        return as_xml('<rss xmlns:media="http://search.yahoo.com/mrss/" xmlns:atom="http://www.w3.org/2005/Atom" version="2.0"><channel><title>{}</title><link>https://watch.plex.tv/watchlist</link><description>{}</description>{}</channel></rss>'.format(
            escape(name), escape(name), items), kind="application/rss+xml; charset=utf-8")


# What a person sees where Plex would ask for their password.
PAGE = """<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Mock Plex sign-in</title>
<style>body{font:17px system-ui;background:#1f2326;color:#eee;display:grid;place-content:center;min-height:90vh;text-align:center;gap:12px}
button{font:inherit;padding:12px 24px;border:0;border-radius:8px;background:#e5a00d;display:block;margin:8px auto;width:240px}</style>
<h1>Mock Plex</h1><p id="said">Who are you?</p><div>PEOPLE</div>
<script>
const at = new URLSearchParams(location.hash.replace(/^#\\??/, ''));
for (const b of document.querySelectorAll('button')) b.onclick = async () => {
  await fetch('/mock/signin', {method: 'POST', body: JSON.stringify({service: 'plex', who: b.dataset.who, code: at.get('code')})});
  if (at.get('forwardUrl')) location = at.get('forwardUrl'); else document.getElementById('said').textContent = 'Done. You can close this page.';
};
</script>"""
