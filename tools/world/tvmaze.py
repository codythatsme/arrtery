"""A pretend TVmaze (https://www.tvmaze.com/api). No key.

* /lookup/shows answers with a 301 to the show, or 404 with the word null.
* Specials are left out of the episode list unless ?specials=1, and their `number` is null.
* An episode without a date has airdate "" and airstamp null. On web channels airtime is "" and airstamp is noon.
* Daily shows use the year as the season.
* `airdate` and `airtime` are local to the network. `airstamp` is the moment.
* A search wants every word of the question in one name of a show, and forgives a typo or two in each. So "Lamp Street US" finds
  nothing where "Lamp Street" does. A hyphen that stands alone means "without", and what has one in it finds nothing at all. Dots
  inside a word do not matter: "K.T. Moss" and "KT Moss" are found, and "K T Moss" is not. (Asked by hand on 26 December 2026.)
"""
import re

from .catalogue import COUNTRIES, FOLD, LANGUAGES
from .clock import iso
from .serve import Reply, as_json


class Tvmaze:
    def __init__(self, world):
        self.world = world

    def answer(self, r, refuse):
        if r.host == "static.tvmaze.com" or r.path.startswith("/uploads/"):
            return self.world.picture(self.world.catalogue.title(r.path.rsplit("/", 1)[-1].rsplit(".", 1)[0]))
        if refuse:
            return as_json({"name": "Forbidden", "message": "", "code": 0, "status": 403}, 403)
        bits, shows = r.path.strip("/").split("/"), [t for t in self.world.catalogue.known if t.kind == "show"]
        nothing = as_json({"name": "Not Found", "message": "", "code": 0, "status": 404}, 404)
        if bits == ["search", "shows"]:
            return as_json([{"score": round(s, 7), "show": self.show(t)} for s, t in self.search(r.arg("q", ""))][:10])
        if bits == ["singlesearch", "shows"]:
            hit = self.search(r.arg("q", ""))
            return self.embed(r, hit[0][1]) if hit else nothing
        if bits == ["lookup", "shows"]:
            field = next((f for f in ("thetvdb", "imdb", "tvrage") if r.arg(f)), None)
            hit = [t for t in shows if field and str({"thetvdb": t.tvdb_id, "imdb": t.imdb_id}.get(field)) == r.arg(field)]
            # Redirects stay inside the world: a client that follows them must not end up at the real site.
            return as_json(None, 301, [("Location", "{}{}/shows/{}".format(r.base, "/at/api.tvmaze.com" if r.host else "/tvmaze", hit[0].tvmaze_id))]) if hit else as_json(None, 404)
        if bits == ["schedule"] or bits == ["schedule", "web"]:
            day = r.arg("date") or self.world.day(self.world.now())
            return as_json([dict(self.episode(u), show=self.show(u.title)) if bits == ["schedule"] else dict(self.episode(u), _embedded={"show": self.show(u.title)}) for t in shows if bool(t.web) == (len(bits) == 2) and (t.web or t.country == r.arg("country", "US"))
                            for u in t.units if u.day == day])
        if bits[0] == "episodes" and len(bits) == 2:
            return next((as_json(self.episode(u)) for t in shows for u in t.units if str(u.ident) == bits[1]), nothing)
        if bits[0] == "seasons" and len(bits) == 3 and bits[2] == "episodes":
            return next((as_json([self.episode(u) for u in t.units if u.season == s]) for t in shows for s in t.season_numbers() if str(self.season_id(t, s)) == bits[1]), nothing)
        if bits[0] == "updates":
            return as_json({str(t.tvmaze_id): int(self.world.birth) for t in shows})
        if bits[0] != "shows" or len(bits) < 2:
            return None
        t = next((t for t in shows if str(t.tvmaze_id) == bits[1]), None)
        if not t:
            return nothing
        what = bits[2] if len(bits) > 2 else None
        if what is None:
            return self.embed(r, t)
        if what == "episodes":
            return as_json([self.episode(u) for u in t.units if not u.special or r.arg("specials")])
        if what == "seasons":
            return as_json([self.season(t, s) for s in t.season_numbers()])
        if what == "akas":
            return as_json(self.akas(t))
        if what == "episodebynumber":
            return next((as_json(self.episode(u)) for u in t.units if str(u.season) == r.arg("season") and str(u.episode) == r.arg("number")), nothing)
        if what == "episodesbydate":
            hit = [self.episode(u) for u in t.units if u.day == r.arg("date")]
            return as_json(hit) if hit else nothing
        if what == "images":
            return as_json([{"id": t.number, "type": "poster", "main": True, "resolutions": {k: {"url": v, "width": 500, "height": 750} for k, v in self.image(t).items()}}] if self.world.has_picture(t) else [])
        if what == "cast":
            return as_json(self.cast(t))
        return None

    def search(self, asked):
        """[(how good, show)], the best first."""
        words = [w for part in asked.split() for w in ([part] if part == "-" else cut(part))]
        if not words or "-" in words:
            return []
        found = []
        for t in self.world.catalogue.known:
            if t.kind != "show":
                continue
            best = 0
            for name in t.names():
                own = [w for part in name.split() for w in cut(part)]
                if all(any(near(w, o, i == len(words) - 1) for o in own) for i, w in enumerate(words)):
                    best = max(best, 1.0 if words == own else (0.9 if all(w in own for w in words) else 0.7) - 0.02 * abs(len(own) - len(words)))
            if best:
                found.append((best, t))
        return sorted(found, key=lambda x: (-x[0], -x[1].popular))

    def cast(self, t):
        return [{"person": {"id": i, "name": n}, "character": {"id": i, "name": ""}, "self": False, "voice": False} for i, n in enumerate(t.cast, 1)]

    def beside(self, t):
        """The last episode that was shown and the first that will be. None where there is none."""
        now, aired = self.world.now(), [u for u in t.units if u.airs and not u.special]
        return next((u for u in reversed(aired) if u.airs <= now), None), next((u for u in aired if u.airs > now), None)

    def embed(self, r, t):
        out = self.show(t)
        parts = {"episodes": lambda: [self.episode(u) for u in t.units if not u.special], "seasons": lambda: [self.season(t, s) for s in t.season_numbers()], "akas": lambda: self.akas(t),
                 "episodeswithspecials": lambda: [self.episode(u) for u in t.units], "cast": lambda: self.cast(t)}
        last, coming = self.beside(t)
        for name, u in (("previousepisode", last), ("nextepisode", coming)):
            parts[name] = lambda u=u: self.episode(u) if u else None
        wanted = [v for k, v in r.query if k in ("embed", "embed[]")]
        if any(w not in parts for w in wanted):
            return None         # a gap in the world, and written down as one
        found = {w: parts[w]() for w in wanted}
        if any(v is not None for v in found.values()):
            out["_embedded"] = {w: v for w, v in found.items() if v is not None}
        return as_json(out)

    def image(self, t):
        return {"medium": "https://static.tvmaze.com/uploads/images/medium_portrait/{}/{}.jpg".format(t.number, t.key), "original": "https://static.tvmaze.com/uploads/images/original_untouched/{}/{}.jpg".format(t.number, t.key)}

    def country(self, code):
        return {"name": COUNTRIES[code][0], "code": code, "timezone": COUNTRIES[code][1]}

    def akas(self, t):
        names = [(n, t.country) for n in (t.english, t.romaji) if n] + [(a[1], a[0]) for a in t.aliases]
        # An alias without a country is how TVmaze says "the original name".
        return [{"name": t.original, "country": None}] * (t.original != t.title) + [{"name": n, "country": self.country(c)} for n, c in names]

    def show(self, t):
        aired = [u for u in t.units if u.airs and not u.special]
        last, coming = self.beside(t)
        link = lambda u: {"href": "https://api.tvmaze.com/episodes/{}".format(u.ident), "name": u.name}
        links = {"self": {"href": "https://api.tvmaze.com/shows/{}".format(t.tvmaze_id)}}
        if last:
            links["previousepisode"] = link(last)
        if coming:
            links["nextepisode"] = link(coming)
        days = sorted({self.weekday(u.day) for u in aired[-5:]}, key="Monday Tuesday Wednesday Thursday Friday Saturday Sunday".split().index)
        return {"id": t.tvmaze_id, "url": "https://www.tvmaze.com/shows/{}/{}".format(t.tvmaze_id, t.key), "name": t.title, "type": t.type, "language": LANGUAGES[t.language], "genres": [g for g in t.genres if g != "Talk Show"], "status": t.status,
                "runtime": t.minutes, "averageRuntime": t.minutes, "premiered": t.premiered, "ended": t.ended, "officialSite": None, "schedule": {"time": "" if t.web else self.local(t, aired[-1])[1], "days": days}, "rating": {"average": t.rating},
                "weight": int(t.popular), "network": None if t.web else {"id": 1, "name": t.network, "country": self.country(t.country), "officialSite": None}, "webChannel": {"id": 9, "name": t.web, "country": None, "officialSite": None} if t.web else None,
                "dvdCountry": None, "externals": {"tvrage": None, "thetvdb": t.tvdb_id, "imdb": t.imdb_id}, "image": self.image(t) if self.world.has_picture(t) else None, "summary": "<p>{}</p>".format(t.about), "updated": int(self.world.birth), "_links": links}

    @staticmethod
    def weekday(day):
        import datetime
        return "Monday Tuesday Wednesday Thursday Friday Saturday Sunday".split()[datetime.date.fromisoformat(day).weekday()]

    @staticmethod
    def local(t, u):
        import datetime
        d = datetime.datetime.fromtimestamp(u.airs, t.zone)
        return d.date().isoformat(), "{:%H:%M}".format(d)

    def episode(self, u):
        t = u.title
        day, hour, stamp = "", "", None
        if u.airs and t.web:
            day, stamp = u.day, u.day + "T12:00:00+00:00"
        elif u.airs:
            day, hour = self.local(t, u)
            stamp = iso(u.airs, "%Y-%m-%dT%H:%M:%S+00:00")
        return {"id": u.ident, "url": "https://www.tvmaze.com/episodes/{}".format(u.ident), "name": u.name if u.airs else "TBA", "season": u.season, "number": u.episode, "type": "significant_special" if u.special else "regular", "airdate": day, "airtime": hour,
                "airstamp": stamp, "runtime": u.minutes, "rating": {"average": None}, "image": None, "summary": None, "_links": {"self": {"href": "https://api.tvmaze.com/episodes/{}".format(u.ident)}, "show": {"href": "https://api.tvmaze.com/shows/{}".format(t.tvmaze_id), "name": t.title}}}

    def season_id(self, t, s):
        return t.tvmaze_id * 10_000 + s

    def season(self, t, s):
        units = [u for u in t.units if u.season == s and u.day]
        return {"id": self.season_id(t, s), "url": "https://www.tvmaze.com/seasons/{}".format(self.season_id(t, s)), "number": s, "name": "", "episodeOrder": sum(u.season == s and not u.special for u in t.units) or None,
                "premiereDate": units[0].day if units else None, "endDate": units[-1].day if units else None, "network": None, "webChannel": None, "image": None, "summary": "", "_links": {"self": {"href": "https://api.tvmaze.com/seasons/{}".format(self.season_id(t, s))}}}


def cut(part):
    """The words in a piece without spaces: "S.H.O.E." is one, and "Slow-Moving:" is two."""
    part = part.lower().translate(FOLD).replace("&", "")
    if re.fullmatch(r"\w(\.\w)+\.?", part):
        return [part.replace(".", "")]
    return [w for w in re.split(r"[^\w]+", part) if w and w != "and"]


def near(asked, own, last):
    """A typo or two in a longer word, and the last one may still be being typed."""
    if asked == own or last and len(asked) > 2 and own.startswith(asked):
        return True
    return len(asked) > 3 and abs(len(asked) - len(own)) <= 2 and apart(asked, own) <= (1 if len(asked) < 6 else 2)


def apart(a, b):
    row = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        before, row[0] = row[0], i
        for j, y in enumerate(b, 1):
            before, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, before + (x != y))
    return row[-1]
