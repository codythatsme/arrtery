"""The strings behind the world: everything under /world/. Described in docs/world.md."""
import base64
import hashlib
import json
import os
import random
import re
import subprocess
import time

from . import boxes, library, messy, newznab, opensubtitles, plextv, qbittorrent, torznab, transmission, upload
from .catalogue import PEOPLE
from .clock import iso, moment
from .jellyfin import KEY as JELLYFIN_KEY, PASSWORD as JELLYFIN_PASSWORD
from .plex import TOKEN
from .opensubtitles import SPOILT
from .posts import TROUBLES, Harm, Post
from .sabnzbd import KEY as SAB_KEY
from .serve import Reply, Trouble
from .tmdb import KEY as TMDB_KEY


class Wrong(Exception):
    pass


def answer(world, r):
    """GET looks, POST changes, DELETE removes. What went wrong is said in words, with a 400."""
    path = r.path.strip("/")
    ask = {k: v for k, v in r.query}
    if r.body:
        given = r.json()
        if not isinstance(given, dict):
            return tell({"error": "the body must be a JSON object"}, 400)
        ask.update(given)
    name, _, rest = path.partition("/")
    handler = PARTS.get(name)
    if not handler:
        return tell({"error": "no such thing: /world/{}".format(path), "there is": sorted("/world/" + p for p in PARTS if p)}, 404)
    try:
        return tell(handler(world, r.method, rest, ask))
    except Wrong as e:
        return tell({"error": str(e)}, 400)
    except (KeyError, ValueError, TypeError) as e:
        return tell({"error": "{}: {}".format(type(e).__name__, e)}, 400)


def tell(data, status=200):
    return Reply(status, json.dumps(data, indent=2, ensure_ascii=False) + "\n", "application/json; charset=utf-8")


def yes(v):
    return v if isinstance(v, bool) else str(v).lower() in ("1", "true", "yes", "on")


def need(value, said):
    if value is None:
        raise Wrong(said)
    return value


def who(world, ask):
    return need(world.person(ask.get("who", "rowan")), "nobody is called {}. There are {}".format(ask.get("who"), ", ".join(p["key"] for p in PEOPLE)))


def title(world, key):
    return need(world.catalogue.title(key), "no title {!r}. See /world/titles".format(key))


def unit(world, ask):
    """A film's key, or a show's with an episode: "tidewater-office/s03e04"."""
    key = ask.get("unit") or ask.get("title")
    return need(world.catalogue.unit(key), "no unit {!r}. A film's key, or like tidewater-office/s03e04".format(key))


def overview(world, method, rest, ask):
    b = world.base
    return {"now": iso(world.now()), "home": world.home, "people": [p["key"] for p in PEOPLE], "services": {
        "newznab": {"address": b + "/newznab", "key": newznab.KEYS["newznab"]},
        "newznab2": {"address": b + "/newznab2", "key": newznab.KEYS["newznab2"]},
        **{k: {x: s.about()[x] for x in ("address", "port", "tls_port", "name", "password", "connections")} for k, s in world.news.items()},
        "sabnzbd": {"address": b + "/sabnzbd", "key": SAB_KEY},
        "torznab": {"address": b + "/torznab/1", "key": torznab.KEY},
        "torznab2": {"address": b + "/torznab/2", "key": torznab.KEY},
        "qbittorrent": {"address": b + "/qbittorrent", "name": qbittorrent.USER, "password": qbittorrent.PASSWORD, "key": qbittorrent.KEY},
        "transmission": {"address": b + "/transmission", "name": transmission.USER, "password": transmission.PASSWORD},
        "plex": {"address": b + "/plex", "token": TOKEN},
        "jellyfin": {"address": b + "/jellyfin", "key": JELLYFIN_KEY, "name": "rowanhale", "password": JELLYFIN_PASSWORD},
        "tmdb": {"address": b + "/at/api.themoviedb.org", "key": TMDB_KEY},
        "tvmaze": {"address": b + "/at/api.tvmaze.com"},
        "opensubtitles": {"address": b + "/at/api.opensubtitles.com", "key": opensubtitles.KEY, "name": opensubtitles.USER, "password": opensubtitles.PASSWORD},
        "plextv": {"address": b + "/at/plex.tv", "feeds": [b + "/at/rss.plex.tv/" + f for f in plextv.FEEDS]},
        "hook": {"address": b + "/hook/anything"}},
        "troubles": {k: t.how for k, t in world.troubles.items()}, "control": sorted("/world/" + p for p in PARTS if p)}


def clock(world, method, rest, ask):
    """set, advance (seconds, or 90m, 6h, 2d), pace (so many times as fast as real time), stop, run, and jump: somebody sets the clock, and no time passes by it"""
    if method == "POST":
        # What passed until now did so at the pace there was.
        world.tick()
        if "set" in ask:
            world.clock.set(moment(ask["set"]))
        if "advance" in ask:
            world.clock.advance(seconds(ask["advance"]))
        if "jump" in ask:
            # Downloads go on where they were.
            world.clock.jump(seconds(ask["jump"]))
            for s in [world.sabnzbd] + list(world.sharers.values()):
                s.clock_set(seconds(ask["jump"]))
            for s in world.news.values():
                s.pace.jumped(seconds(ask["jump"]))
        if yes(ask.get("stop", False)):
            world.clock.stop()
        if yes(ask.get("run", False)):
            world.clock.run()
        if "pace" in ask:
            world.clock.hurry(ask["pace"])
        world.tick()
    now = world.now()
    return {"now": now, "iso": iso(now), "born": iso(world.birth), "stopped": world.clock.still is not None, "pace": world.clock.pace, "line": world.clock.line().strip()}


def seconds(v):
    if isinstance(v, str) and v and v[-1] in "smhd":
        return float(v[:-1]) * {"s": 1, "m": 60, "h": 3600, "d": 86400}[v[-1]]
    return float(v)


def titles(world, method, rest, ask):
    if rest:
        t = title(world, rest)
        return dict(about_title(t), about=t.about, names=t.names(), cast=t.cast, units=[
            {"key": u.key, "name": u.name, "day": u.day or None, "airs": u.airs and iso(u.airs), "absolute": u.absolute, "tmdb": list(u.tmdb) if u.season is not None else None} for u in t.units])
    return [about_title(t) for t in world.catalogue.titles]


def about_title(t):
    return {"key": t.key, "kind": t.kind, "title": t.title, "year": t.year, "tmdb": t.tmdb_id, "tvdb": t.tvdb_id, "tvmaze": t.tvmaze_id if t.kind == "show" else None, "imdb": t.imdb_id, "units": len(t.units)}


def posts(world, method, rest, ask):
    """Find posts by title, unit, look, group or words; POST the same with `trouble`, `password`, `tells`, `bytes` or `sites` to change them all."""
    if rest == "new" and method == "POST":
        t = title(world, ask.get("title", "").split("/")[0])
        units = [need(world.catalogue.unit(k), "no unit " + k) for k in ask.get("units", [])] or list(t.units[:1])
        files = None if "files" not in ask else [(f["name"], f.get("text", "")) for f in ask["files"]]
        p = Post(ask["name"], t, units, int(ask.get("look", 1080)), ask.get("source", "WEB-DL"), ask.get("group", "HARBR"), moment(ask.get("posted", world.now())), bytes=ask.get("bytes"),
                 seed=ask.get("seed", ""), password=ask.get("password", ""), files=files, sites=tuple(ask.get("sites", ("newznab", "newznab2", "tide", "quay"))))
        p.seeds = int(ask.get("seeds", p.seeds))
        p.whole = yes(ask.get("whole", False))
        packed(p, ask)
        if world.post(p.id):
            raise Wrong("there is that very post already. Give another `seed`")
        p.trouble = wanted_trouble(ask)
        world.posts.append(p)
        return p.about(world.now())
    found = which_posts(world, method, rest, ask)
    if method == "POST":
        for p in found:
            packed(p, ask)
            if "trouble" in ask:
                p.trouble = wanted_trouble(ask)
            if "password" in ask:
                p.password = ask["password"]
            if "bytes" in ask:
                p.bytes = int(ask["bytes"])
            if "seeds" in ask:
                p.seeds = int(ask["seeds"])
            if "sites" in ask:
                p.sites = tuple(s for s in (ask["sites"] or "").split(",") if s) if isinstance(ask["sites"], (str, type(None))) else tuple(ask["sites"])
    if rest and yes(ask.get("video", False)):
        video = next(data for name, data in found[0].files() if name.endswith(".mkv"))
        return [dict(found[0].about(world.now()), moviehash=world.hash(found[0]), video=base64.b64encode(video).decode())]
    if rest and yes(ask.get("nzb", False)):
        inside = {name: hashlib.md5(data.read(0, len(data)) if hasattr(data, "read") else data).hexdigest() for name, data in upload.Upload.inside(found[0])}
        return [dict(found[0].about(world.now()), nzb=found[0].nzb().decode(), inside=inside)]
    return [p.about(world.now()) for p in found]


def which_posts(world, method, rest, ask):
    found = [p for p in world.posts if (not rest or p.id == rest) and (not ask.get("title") or p.title.key == ask["title"]) and (not ask.get("unit") or ask["unit"] in [u.key for u in p.units])
             and (not ask.get("look") or p.height == int(ask["look"])) and (not ask.get("group") or p.group == ask["group"]) and all(w in p.name.lower() for w in ask.get("words", "").lower().split())]
    if rest and not found:
        raise Wrong("no post " + rest)
    if method == "POST" and not rest and not any(ask.get(k) for k in ("title", "unit", "look", "group", "words", "all")):
        raise Wrong("which posts? Give an id, title, unit, look, group or words, or all=1")
    return found


def packed(p, ask):
    """How it is wrapped up, and who says the word that opens it."""
    if ask.get("tells", "nzb") not in ("nzb", "site"):
        raise Wrong("the nzb tells the password, or the site does")
    if ask.get("box", "") not in ["", "plain"] + list(boxes.BOXES):
        raise Wrong("a post can be plain or in one of these: {}".format(", ".join(boxes.BOXES)))
    p.tells, p.box = ask.get("tells", p.tells), ask.get("box", p.box)


def articles(world, method, rest, ask):
    """What is wrong with single articles of some posts, found as in `posts`. `lacks`: so many of them are missing, or "30%", here and there or, with `row=1`, one after the other.
    `spoil`: so many have wrong bytes in them, and with `crc=wrong` a checksum that says so. `gone_after`: when so many were fetched the rest is taken down. `young`: so long until all have arrived. `refused`: what a server says to whoever asks for one (`refused=502 temporarily unavailable`, or none), though it has them. `fine=1`: nothing.
    The first two are so at one `server`, or at both"""
    found = which_posts(world, method, rest, ask)
    if method == "POST":
        server, crc = ask.get("server", "all"), ask.get("crc", "right")
        if server not in ["all"] + list(world.news) or crc not in ("right", "wrong"):
            raise Wrong("the server is all, {}, and the checksum right or wrong".format(" or ".join(world.news)))
        for p in found:
            up, luck = p.upload(), random.Random(p.id)
            some = [a for a in up.articles if yes(ask.get("repair", False)) or not up.files[a[0] - 1].repair]
            many = lambda v: min(len(some), -(-len(some) * int(v[:-1]) // 100) if str(v).endswith("%") else int(v))

            def chosen(n):
                if not yes(ask.get("row", False)):
                    return luck.sample(some, n)
                at = luck.randrange(len(some) - n + 1)
                return some[at:at + n]
            if yes(ask.get("fine", False)):
                p.harm = Harm()
            if "lacks" in ask:
                p.harm.lacks[server] = set(chosen(many(ask["lacks"])))
            if "spoil" in ask:
                p.harm.spoilt[server] = {a: crc for a in chosen(many(ask["spoil"]))}
            if "gone_after" in ask:
                p.harm.gone_after = None if ask["gone_after"] in (None, "none") else many(ask["gone_after"])
            if "young" in ask:
                p.harm.young = seconds(ask["young"])
            if "refused" in ask:
                if ask["refused"] not in (None, "none") and not re.match(r"[45]\d\d ", str(ask["refused"])):
                    raise Wrong("a news server says no with three digits and a few words")
                p.harm.refused = None if ask["refused"] in (None, "none") else str(ask["refused"])
    # Of one that nobody has looked into yet nothing is known, and looking into all of them takes a minute.
    return [{"id": p.id, "name": p.name, "harm": p.harm.about(), "given": fetched(world.given.get(p.id))} for p in found if rest or method == "POST" or p.id in world.given or any(p.harm.about().values())]


def fetched(g):
    """`anew`: how often four fifths of it were fetched once more without a pause. Whoever is killed loses a few articles each time,
    and that adds up; who begins from nothing loses all of them at once."""
    return g and {"of": g["of"], "articles": g["articles"], "again": g["again"], "anew": sum(n * 5 >= g["of"] * 4 for n in g["visits"].values())} or {}


def newsroom(world, method, rest, ask):
    """The news servers: `server` (news, news2, or both), `seconds` (how long a post takes, whatever its size; 0: as fast as it goes), `limit` (connections), `allowance` (bytes that are left), `cuts` (each connection breaks after so many articles),
    `body` and `stat` (what it answers to those, whatever is asked for), `name`, `password`, `hang_up=1`"""
    if method == "POST":
        some = [world.news[k] for k in ([ask["server"]] if ask.get("server") else world.news)]
        for s in some:
            if "allowance" in ask:
                s.sent = s.articles = 0
            s.set(ask)
            if yes(ask.get("hang_up", False)):
                world.newsroom.hang_up(s)
    out = {k: s.about() for k, s in world.news.items()}
    if yes(ask.get("paper", False)):
        out["paper"] = world.newsroom.authority()
    out["given"] = {g["name"]: fetched(g) for g in world.given.values()}
    return out


def wanted_trouble(ask):
    how = ask.get("trouble") or None
    if how in ("fine", "none"):
        how = None
    if how not in (None,) + TROUBLES:
        raise Wrong("a post can be {} or fine".format(", ".join(TROUBLES)))
    return how


def sab(world, method, rest, ask):
    if method == "POST":
        for k in ("paused", "full"):
            if k in ask:
                ask[k] = yes(ask[k])
        world.sabnzbd.set(ask)
        world.tick()
    return world.sabnzbd.about()


def sharer(name):
    def look(world, method, rest, ask):
        if method == "POST" and rest == "add":
            # A person adds a post by hand: {post, site?, folder?}
            t, client = world.swarm.of(need(world.post(ask.get("post")), "no post {}".format(ask.get("post"))), ask.get("site", "tide")), world.sharers[name]
            client.add(t.body, "", os.path.join(client.folder, ask.get("folder", "")))
        elif method == "POST":
            world.sharers[name].set(ask)
            world.tick()
        return world.sharers[name].about()
    return look


def trouble(world, method, rest, ask):
    name = rest or ask.get("service")
    if method == "POST":
        if name not in list(world.services) + ["all"]:
            raise Wrong("no service {!r}. There are {}".format(name, ", ".join(world.services)))
        how = ask.get("how", "fine")
        if how not in Trouble.HOWS + ("fine",):
            raise Wrong("a service can be {} or fine".format(", ".join(Trouble.HOWS)))
        for n in world.services if name == "all" else [name]:
            world.trouble(n, how, float(ask.get("seconds", 5)), int(ask["times"]) if "times" in ask else None, int(ask.get("after", 0)), ask.get("only", ""))
    if method == "DELETE":
        world.troubles.clear()
    return {k: {"how": t.how, "seconds": t.seconds, "times": t.times, "after": t.after, "only": t.only} for k, t in world.troubles.items()}


def limits(world, method, rest, ask):
    """What may still be asked today, counted from now on."""
    if method == "POST" and ask.get("service") == "opensubtitles":
        if "downloads" in ask:
            world.opensubtitles.left = int(ask["downloads"])
        if "anonymous" in ask:
            world.opensubtitles.anonymous = yes(ask["anonymous"])
        if "vip" in ask:
            world.opensubtitles.vip = yes(ask["vip"])
    elif method == "POST":
        name = ask.get("service", "newznab")
        site = world.services["torznab"].trackers["1"] if name == "torznab" else world.services[name]
        for k, most, used in (("searches", "most_asks", "asks"), ("grabs", "most_grabs", "grabs")):
            if k in ask:
                setattr(site, most, None if ask[k] in (None, "none") else int(ask[k]))
                setattr(site, used, 0)
    left = lambda most, used: None if most is None else most - used
    return {**{s: {"searches": left(world.services[s].most_asks, world.services[s].asks), "grabs": left(world.services[s].most_grabs, world.services[s].grabs)} for s in ("newznab", "newznab2")},
            "opensubtitles": {"downloads": world.opensubtitles.left, "anonymous": world.opensubtitles.anonymous, "vip": world.opensubtitles.vip}}


def subtitles(world, method, rest, ask):
    """What OpenSubtitles has, by `title`, `unit`, `language` or id. POST the same with `trouble` to spoil them, or `fine`."""
    site = world.opensubtitles
    found = [(u, s) for u, s in site.everything(ask.get("title"), ask.get("unit"), ask.get("language")) if not rest or str(s[0]) == rest]
    if rest and not found:
        raise Wrong("no subtitles " + rest)
    if method == "POST":
        how = ask.get("trouble") or "fine"
        if how not in list(SPOILT) + ["fine"]:
            raise Wrong("subtitles can be {} or fine".format(", ".join(SPOILT)))
        if not rest and not any(ask.get(k) for k in ("title", "unit", "language", "all")):
            raise Wrong("which subtitles? Give an id, title, unit or language, or all=1")
        for _, s in found:
            site.spoilt.pop(s[0], None)
            if how != "fine":
                site.spoilt[s[0]] = how
    return [{"id": s[0], "unit": u.key, "language": s[1], "name": s[2].name if s[2] else "", "for_deaf": bool(s[3].get("hearing_impaired")), "foreign_only": bool(s[3].get("foreign_parts_only")),
             "trouble": site.spoilt.get(s[0])} for u, s in found if not any(s[3].get(k) for k in ("ai_translated", "machine_translated"))]


def watching(world, method, rest, ask):
    """POST starts somebody watching, POST /<id> changes it, DELETE /<id> stops it."""
    for k in ("paused", "away", "finish"):
        if k in ask:
            ask[k] = yes(ask[k])
    libraries = {"plex": world.plex.library, "jellyfin": world.jellyfin.library}
    if rest:
        server, _, number = rest.partition("-")
        lib = need(libraries.get(server), "ids look like plex-3")
        p = need(next((p for p in lib.playing if str(p.number) == number), None), "nobody is watching that")
        if method == "DELETE":
            lib.stop(p)
        else:
            lib.change(p, ask)
    elif method == "POST":
        lib = need(libraries.get(ask.get("server", "plex")), "the server is plex or jellyfin")
        p = lib.play(who(world, ask), unit(world, ask), ask)
        return dict(p.about(world.now()), id="{}-{}".format(lib.name, p.number))
    elif method == "DELETE":
        for lib in libraries.values():
            for p in list(lib.playing):
                lib.stop(p)
    return [dict(p.about(world.now()), id="{}-{}".format(n, p.number)) for n, lib in libraries.items() for p in lib.playing]


def watched(world, method, rest, ask):
    """What the media servers remember. POST adds one from the past, or `times` of them, `every` so long. The unit "all" is each that is on the shelf."""
    lib = world.jellyfin.library if ask.get("server") == "jellyfin" else world.plex.library
    if method == "POST":
        units = [i.unit for i in lib.items.values() if i.unit] if ask.get("unit") == "all" else [unit(world, ask)]
        for i, u in enumerate(units * int(ask.get("times", 1))):
            lib.remember(who(world, ask), u, moment(ask.get("at", world.now())) + i * seconds(ask.get("every", "1h")))
    return [{"who": p.who["key"], "unit": p.unit.key, "at": iso(p.at)} for p in lib.past]


def watchlist(world, method, rest, ask):
    if method == "POST":
        wanted = title(world, ask.get("title"))
        world.plextv.wish(who(world, ask), wanted)
        if "nameless" in ask:
            (world.plextv.nameless.add if yes(ask["nameless"]) else world.plextv.nameless.discard)(wanted)
    if method == "DELETE":
        world.plextv.unwish(who(world, ask), title(world, ask.get("title")))
    return [{"who": w["key"], "title": t.key, "at": iso(at)} for w, t, at in world.plextv.wishes]


def signin(world, method, rest, ask):
    if ask.get("service", "plex") == "plex":
        return {"let_in": world.plextv.sign_in(who(world, ask), ask.get("code"))}
    waiting = [q for q in world.jellyfin.quick.values() if q[1] is None and ask.get("code") in (None, q[0]["Code"])]
    for q in waiting:
        q[0]["Authenticated"], q[1] = True, who(world, ask)
    return {"let_in": len(waiting)}


def libraries(world, method, rest, ask):
    """Tell the media servers where films and shows are: {films: folder, tv: folder, films_as?, tv_as?, server?, takes?, calls?}. `takes`, {folder or file: title or unit}, is what their owner said there that something is, and `calls`, {title: name}, what they call a title."""
    chosen = [world.plex.library, world.jellyfin.library]
    if ask.get("server"):
        chosen = [world.services[ask["server"]].library]
    if method == "POST":
        if "old_keys" in ask:
            world.jellyfin.old_keys = yes(ask["old_keys"])
        for lib in chosen:
            for kind, key in (("film", "films"), ("show", "tv")):
                if key in ask:
                    lib.set_section(kind, need(world.inside(ask[key]), "{} is not inside {}".format(ask[key], world.home)), ask.get(key + "_as"))
            if yes(ask.get("scan", False)):
                for s in lib.sections:
                    lib.look(s, s.folder)
            if yes(ask.get("renumber", False)):
                lib.renumber()
            for key, name in (ask.get("calls") or {}).items():
                lib.calls[title(world, key).key] = name
            for path, key in (ask.get("takes") or {}).items():
                path = need(world.inside(path), "{} is not inside {}".format(path, world.home))
                lib.set_right[path] = need(world.catalogue.units.get(key), "there is no unit {}".format(key)) if "/" in key else title(world, key)
                for i in lib.items.values():
                    if i.path == path or i.path.startswith(path.rstrip("/") + "/"):
                        i.unit = lib.recognise(i.section, i.path)
    return {lib.name: {"sections": [{"name": s.name, "folder": s.folder, "as": s.theirs} for s in lib.sections], "files": [{"path": i.path, "unit": i.unit.key if i.unit else None, "number": i.number} for i in lib.items.values()]} for lib in chosen}


def shelve(world, method, rest, ask):
    """Put a ready-made collection in a folder: {folder, titles: [key, …] or "all"}. Only the kind that fits: films or shows."""
    if method != "POST":
        raise Wrong("POST {folder, titles}")
    folder = need(world.inside(ask["folder"]), "{} is not inside {}".format(ask.get("folder"), world.home))
    wanted = ask.get("titles", [])
    chosen = [t for t in world.catalogue.titles if t.kind == ask.get("kind", "film")] if wanted == "all" else [title(world, k) for k in (wanted if isinstance(wanted, list) else wanted.split(","))]
    os.makedirs(folder, exist_ok=True)
    return {"made": library.shelve(world, folder, chosen)}


def files(world, method, rest, ask):
    """Files for one title, named as you say: {folder, title, as}. {t} is its name, {y} its year, {s} and {e} season and episode, {q} what the episode is called, {day} its date. `seasons`: only these."""
    if method != "POST":
        raise Wrong("POST {folder, title, as}")
    folder, t = need(world.inside(ask["folder"]), "{} is not inside {}".format(ask.get("folder"), world.home)), title(world, ask.get("title"))
    return {"made": library.lay(world, folder, t, ask["as"], ask.get("seasons"))}


def mess(world, method, rest, ask):
    """A library as people really have one, in {films, tv}: 60 films and 12 shows, named in every way there is. Answers what each video is."""
    if method != "POST":
        raise Wrong("POST {films, tv}")
    return {"made": messy.lay(world, *(need(world.inside(ask[k]), "{} is not inside {}".format(ask.get(k), world.home)) for k in ("films", "tv")))}


def requests(world, method, rest, ask):
    """What was asked of every service, oldest first. ?service=, ?since=<n>, ?path=, ?unknown=1. DELETE forgets it all."""
    if method == "DELETE":
        world.asked.clear()
    return [e for e in world.asked if ask.get("service") in (None, e["service"]) and e["n"] > int(ask.get("since", 0)) and ask.get("path", "") in e["path"]
            and (not yes(ask.get("unknown", False)) or not e["known"] or e["service"] == "stranger")]


def is_ours(pid):
    """A number typed wrong must not end somebody else's program. One that has just begun may still be on its way to being arrtery."""
    for again in range(10 if pid > 1 else 0):
        if again:
            time.sleep(0.05)
        command = subprocess.run(["ps", "-p", str(pid), "-o", "command="], capture_output=True, text=True).stdout
        if "arrtery" in command or "tests/e2e/stand_in" in command:
            return True
    return False


def guard(world, method, rest, ask):
    """If the tests are killed outright, the world ends this server and removes this folder before it goes itself."""
    if method == "POST":
        pid, folder = int(ask["pid"]), ask.get("folder", "")
        if not is_ours(pid):
            raise Wrong("process {} is not arrtery".format(pid))
        if folder and not os.path.basename(folder).startswith("arrtery-"):
            raise Wrong("the folder must be a temporary arrtery-… one")
        world.guarded = [(pid, folder)]
    return [{"pid": p, "folder": f} for p, f in world.guarded]


def snare(world, method, rest, ask):
    """Kill the server when it asks for something: {pid, service, contains?, when: before|after|sent, skip?}"""
    if method == "POST":
        pid, when = int(ask["pid"]), ask.get("when", "before")
        if ask.get("service") not in world.services or when not in ("before", "after", "sent"):
            raise Wrong("a snare needs a service, and `when` is before, after or sent")
        if not is_ours(pid):
            raise Wrong("process {} is not arrtery".format(pid))
        world.snares.append({"pid": pid, "service": ask["service"], "contains": ask.get("contains", ""), "when": when, "skip": int(ask.get("skip", 0)), "sprung": False})
    if method == "DELETE":
        world.snares.clear()
    return world.snares


def releases(world, method, rest, ask):
    """version=0.2.0: arrtery has a new version from now on. kind=draft or prerelease: one that is not for everybody. DELETE: there is none"""
    all = world.services["github"].releases
    if method == "POST":
        all.append({"version": need(ask.get("version"), "say version=0.2.0"), "at": world.now(), "kind": ask.get("kind", "")})
    if method == "DELETE":
        del all[:]
    return all


PARTS = {"": overview, "clock": clock, "titles": titles, "posts": posts, "articles": articles, "news": newsroom, "sab": sab, "qbittorrent": sharer("qbittorrent"), "transmission": sharer("transmission"), "trouble": trouble, "limits": limits, "subtitles": subtitles, "watching": watching, "watched": watched, "watchlist": watchlist,
         "signin": signin, "library": libraries, "shelve": shelve, "files": files, "mess": mess, "requests": requests, "snare": snare, "guard": guard, "releases": releases}


def liven(world, films, tv):
    """A scene worth looking at: a collection as people have one, people watching, a watchlist, and a few posts gone bad."""
    c = world.catalogue
    if not os.path.isdir(films) and not os.path.isdir(tv):      # whatever somebody did to it last time stays done
        messy.lay(world, films, tv)
    # As far away as the real ones, so that a first day takes most of a minute.
    world.far.update(tmdb=0.2, tvmaze=0.2)
    for lib in (world.plex.library, world.jellyfin.library):
        lib.set_section("film", films)
        lib.set_section("show", tv)
    library.history(world, world.plex.library)
    world.plex.library.play(world.person("imke"), c.unit("sable-junction/s03e06"), {"at": 1260, "player": "Kitchen", "product": "TV App"})
    world.plex.library.play(world.person("teodor"), c.unit("two-moons"), {"at": 4000, "player": "Phone", "product": "Phone App", "away": True, "delivery": "convert", "sound": "convert", "kbps": 3000, "why": "The connection is too slow for the original"})
    world.jellyfin.library.play(world.person("sunniva"), c.unit("paper-comets/s02e03"), {"at": 300, "player": "Bedroom", "product": "Jellyfin Web", "paused": True})
    for name, key in (("imke", "marrow-and-tin"), ("sunniva", "moth-department"), ("mirele", "grandmother-moon"), ("rowan", "tidewater-office"), ("teodor", "tomorrows-bread")):
        world.plextv.wish(world.person(name), c.title(key))
    for i, p in enumerate(world.posts):
        if i % 17 == 3:
            p.trouble = "dead" if i % 2 else "damaged"
