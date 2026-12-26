"""A pretend TMDB, version 3 of its API (https://developer.themoviedb.org/reference).

* Films have `title` and `release_date`; shows have `name` and `first_air_date`.
* A missing date is "" for films and null for shows. A missing picture is null.
* The key is ?api_key= or `Authorization: Bearer`.
* It counts some shows differently from TVmaze: Paper Comets is one season of 24, Orbital Janitors has its pilot among
  the specials, The Winter Timetable has a season more, The Great Marrow Contest goes by the year, and Captain Umbrella
  has two long seasons, and an episode group that counts from the very first.
* It finds nothing by a name that is spelled with its accents apart, as an old disk does. (Seen on 26 December 2026.)
* `append_to_response` takes twenty things at most, and more is an error.
* Pictures are at https://image.tmdb.org/t/p/<size>/<file>. Every size gives the same picture here.
"""
import unicodedata

from .catalogue import COUNTRIES, LANGUAGES, plain
from .clock import iso
from .serve import as_json

KEY = "pretend-tmdb-key"
GENRES = {n: i for i, n in enumerate(["Action", "Adventure", "Animation", "Anime", "Children", "Comedy", "Crime", "Documentary", "Drama", "Family", "Fantasy", "History", "Mystery", "Nature", "Romance", "Science Fiction",
                                      "Science-Fiction", "Talk Show", "Thriller", "Western", "Music", "War", "Food"], 1)}


class Tmdb:
    def __init__(self, world):
        self.world = world

    def answer(self, r, refuse):
        if r.host == "image.tmdb.org" or r.path.startswith("/t/p/"):
            name = r.path.rsplit("/", 1)[-1].rsplit(".", 1)[0]
            return self.world.picture(self.world.catalogue.title(name))
        bits = r.path.strip("/").split("/")
        if bits[0] != "3" or r.method not in ("GET", "HEAD"):
            return None
        if refuse or (r.arg("api_key") != KEY and r.header("Authorization") != "Bearer " + KEY):
            return as_json({"status_code": 7, "status_message": "Invalid API key: You must be granted a valid key.", "success": False}, 401)
        bits, c = bits[1:], self.world.catalogue
        if bits == ["authentication"]:
            return as_json({"success": True, "status_code": 1, "status_message": "Success."})
        if bits == ["configuration"]:
            sizes = ["w92", "w154", "w185", "w342", "w500", "w780", "original"]
            return as_json({"images": {"base_url": "http://image.tmdb.org/t/p/", "secure_base_url": "https://image.tmdb.org/t/p/", "backdrop_sizes": ["w300", "w780", "w1280", "original"], "logo_sizes": ["w45", "w500", "original"],
                                       "poster_sizes": sizes, "profile_sizes": ["w45", "w185", "h632", "original"], "still_sizes": ["w92", "w185", "w300", "original"]}, "change_keys": []})
        if bits[0] == "search" and len(bits) == 2:
            kinds = {"movie": ["film"], "tv": ["show"], "multi": ["film", "show"]}.get(bits[1])
            if not kinds:
                return None
            if not plain(r.arg("query", "")) or not unicodedata.is_normalized("NFC", r.arg("query")):
                return as_json({"page": 1, "results": [], "total_pages": 1, "total_results": 0})
            found = [t for _, t in c.search(r.arg("query")) if t.kind in kinds]
            year = r.arg("year") or r.arg("primary_release_year") or r.arg("first_air_date_year")
            if year:
                found = [t for t in found if str(t.year) == year]
            return as_json(self.page(r, [self.brief(t, bits[1] == "multi") for t in found]))
        if bits[0] in ("trending", "discover") or bits[1:] in (["popular"], ["now_playing"], ["on_the_air"]):
            kind = "film" if "movie" in bits else "show" if "tv" in bits else None
            return as_json(self.page(r, [self.brief(t, kind is None) for t in sorted(c.titles, key=lambda t: -t.popular) if kind in (None, t.kind)]))
        if bits[0] == "find" and len(bits) == 2:
            source, field = r.arg("external_source"), {"imdb_id": "imdb_id", "tvdb_id": "tvdb_id"}.get(r.arg("external_source"))
            if not source:
                return as_json({"success": False, "status_code": 5, "status_message": "Invalid parameters: Your request parameters are incorrect."}, 400)
            hit = [t for t in c.known if field and str(getattr(t, field)) == bits[1] and (field == "imdb_id" or t.kind == "show")]
            return as_json({"movie_results": [dict(self.brief(t), media_type="movie") for t in hit if t.kind == "film"], "person_results": [], "tv_results": [dict(self.brief(t), media_type="tv") for t in hit if t.kind == "show"],
                            "tv_episode_results": [], "tv_season_results": []})
        if bits[:2] == ["tv", "episode_group"] and len(bits) == 3:
            t = next((t for t in c.shows if t.tmdb_style == "arcs" and self.group(t) == bits[2]), None)
            if not t:
                return as_json({"success": False, "status_code": 34, "status_message": "The resource you requested could not be found."}, 404)
            turns = [dict(self.episode(u), order=i) for i, u in enumerate(t.units)]
            return as_json({"description": "", "episode_count": len(turns), "group_count": 1, "groups": [{"id": "part" + self.group(t), "name": "Season 1", "order": 1, "episodes": turns, "locked": False}], "id": self.group(t), "name": "Absolute", "network": None, "type": 2})
        if bits[0] in ("movie", "tv") and len(bits) >= 2:
            kind = "film" if bits[0] == "movie" else "show"
            t = next((t for t in c.known if t.kind == kind and str(t.tmdb_id) == bits[1]), None)
            out = t and (self.whole(t) if len(bits) == 2 else self.more(t, bits[2:]))
            if not out:
                return as_json({"success": False, "status_code": 34, "status_message": "The resource you requested could not be found."}, 404)
            extras = [e for e in (r.arg("append_to_response") or "").split(",") if e]
            if len(extras) > 20:
                return as_json({"success": False, "status_code": 27, "status_message": "Too many append to response objects: The maximum number of remote calls is 20."}, 400)
            for extra in extras:
                part = self.more(t, extra.split("/"))
                if part:
                    out[extra] = {k: v for k, v in part.items() if k != "id"}
            return as_json(out)
        return None

    def page(self, r, found):
        page = max(1, r.number("page", 1))
        return {"page": page, "results": found[(page - 1) * 20:page * 20], "total_pages": max(1, (len(found) + 19) // 20), "total_results": len(found)}

    def poster(self, t):
        return "/{}.jpg".format(t.key) if self.world.has_picture(t) else None

    def brief(self, t, say=False):
        out = {"adult": False, "backdrop_path": None, "genre_ids": [GENRES[g] for g in t.genres], "id": t.tmdb_id, "original_language": t.language, "overview": t.about, "popularity": t.popular, "poster_path": self.poster(t),
               "vote_average": t.rating, "vote_count": t.votes}
        if t.kind == "film":
            out.update({"title": t.title, "original_title": t.original, "release_date": self.world.day(t.cinema), "video": False})
        else:
            out.update({"name": t.abroad or t.english or t.title, "original_name": t.original, "first_air_date": t.premiered, "origin_country": [t.country]})
        if say:
            out["media_type"] = "movie" if t.kind == "film" else "tv"
        return out

    def whole(self, t):
        out = self.brief(t)
        del out["genre_ids"]
        out.update({"genres": [{"id": GENRES[g], "name": g} for g in t.genres], "homepage": "", "tagline": "", "production_companies": [], "production_countries": [{"iso_3166_1": t.country, "name": COUNTRIES[t.country][0]}],
                    "spoken_languages": [{"english_name": LANGUAGES[t.language], "iso_639_1": t.language, "name": LANGUAGES[t.language]}], "origin_country": [t.country]})
        if t.kind == "film":
            out.update({"belongs_to_collection": None, "budget": 0, "imdb_id": t.imdb_id, "revenue": 0, "runtime": t.minutes, "status": "Released" if t.cinema <= self.world.now() else "Post Production"})
            return out
        now, aired = self.world.now(), [u for u in t.units if u.airs and not u.special]
        last, coming = [u for u in aired if u.airs <= now], [u for u in aired if u.airs > now]
        out.update({"created_by": [], "episode_run_time": [t.minutes], "in_production": t.status == "Running", "languages": [t.language], "last_air_date": last[-1].day if last else None,
                    "last_episode_to_air": self.episode(last[-1]) if last else None, "next_episode_to_air": self.episode(coming[0]) if coming else None,
                    "networks": [{"id": 1, "logo_path": None, "name": t.network or t.web, "origin_country": t.country}], "number_of_episodes": sum(1 for u in t.units if u.tmdb[0]), "status": "Ended" if t.status == "Ended" else "Returning Series",
                    "type": {"Documentary": "Documentary", "Talk Show": "Talk Show"}.get(t.type, "Scripted"), "seasons": []})
        for s in sorted({u.tmdb[0] for u in t.units}):
            units = [u for u in t.units if u.tmdb[0] == s]
            out["seasons"].append({"air_date": next((u.day for u in units if u.day), None), "episode_count": len(units), "id": t.tmdb_id * 100 + s, "name": "Season {}".format(s) if s else "Specials", "overview": "", "poster_path": self.poster(t),
                                   "season_number": s, "vote_average": 0})
        out["number_of_seasons"] = sum(1 for s in out["seasons"] if s["season_number"])
        return out

    def episode(self, u):
        return {"air_date": u.day or None, "episode_number": u.tmdb[1], "episode_type": "standard", "id": u.ident, "name": u.name, "overview": "", "production_code": "", "runtime": u.minutes if u.day else None, "season_number": u.tmdb[0],
                "show_id": u.title.tmdb_id, "still_path": None, "vote_average": 0, "vote_count": 0}

    @staticmethod
    def group(t):
        """The name of the one way of counting that somebody made for it."""
        return "9f00{:020x}".format(t.tmdb_id)

    def more(self, t, bits):
        """The answers below /movie/<id> and /tv/<id>."""
        what = bits[0]
        if what == "alternative_titles":
            names = [{"iso_3166_1": a[0], "title": a[1], "type": ""} for a in t.aliases]
            if t.romaji:
                names.append({"iso_3166_1": t.country, "title": t.romaji, "type": "romanization"})
            return {"id": t.tmdb_id, "titles" if t.kind == "film" else "results": names}
        if what == "external_ids":
            return {"id": t.tmdb_id, "imdb_id": t.imdb_id, "wikidata_id": None, "facebook_id": None, "instagram_id": None, "twitter_id": None, **({} if t.kind == "film" else {"tvdb_id": t.tvdb_id, "tvrage_id": None, "freebase_id": None, "freebase_mid": None})}
        if what == "images":
            path = self.poster(t)
            return {"id": t.tmdb_id, "backdrops": [], "logos": [], "posters": [{"aspect_ratio": 0.667, "height": 750, "iso_639_1": "en", "file_path": path, "vote_average": 5.3, "vote_count": 3, "width": 500}] if path else []}
        if what == "translations":
            own = [("en", "US", t.english or t.title)] + ([(t.language, t.country, t.original)] if t.language != "en" else [])
            return {"id": t.tmdb_id, "translations": [{"iso_3166_1": c, "iso_639_1": l, "name": LANGUAGES[l], "english_name": LANGUAGES[l], "data": {"title" if t.kind == "film" else "name": n, "overview": t.about}} for l, c, n in own]}
        if what == "release_dates" and t.kind == "film":
            def at(moment, kind, note=""):
                return {"certification": "", "descriptors": [], "iso_639_1": "", "note": note, "release_date": iso(moment // 86400 * 86400, "%Y-%m-%dT%H:%M:%S.000Z"), "type": kind}
            # 1 premiere, 3 cinemas, 4 digital, 5 disc
            home = [at(t.cinema - 20 * 86400, 1, "Harbour Film Festival"), at(t.cinema, 3), at(t.home, 4), at(t.home + 40 * 86400, 5)]
            return {"id": t.tmdb_id, "results": [{"iso_3166_1": t.country, "release_dates": home}] + ([{"iso_3166_1": "US", "release_dates": [at(t.home + 10 * 86400, 4)]}] if t.country != "US" else [{"iso_3166_1": "GB", "release_dates": [at(t.cinema + 7 * 86400, 3)]}])}
        if what == "episode_groups" and t.kind == "show":
            one = [{"description": "", "episode_count": len(t.units), "group_count": 1, "id": self.group(t), "name": "Absolute", "network": None, "type": 2}] if t.tmdb_style == "arcs" else []
            return {"id": t.tmdb_id, "results": one}
        if what == "season" and t.kind == "show" and len(bits) in (2, 4) and bits[1].isdigit():
            units = [u for u in t.units if u.tmdb[0] == int(bits[1])]
            if len(bits) == 4:
                return next((self.episode(u) for u in units if bits[2] == "episode" and str(u.tmdb[1]) == bits[3]), None)
            return units and {"_id": "pretend{}".format(t.tmdb_id * 100 + int(bits[1])), "air_date": units[0].day or None, "episodes": [dict(self.episode(u), crew=[], guest_stars=[]) for u in units], "name": "Season {}".format(bits[1]), "overview": "",
                              "id": t.tmdb_id * 100 + int(bits[1]), "poster_path": self.poster(t), "season_number": int(bits[1]), "vote_average": 0}
        if what == "credits":
            return {"id": t.tmdb_id, "cast": [{"id": 1000 + i, "name": n, "original_name": n, "character": "", "order": i, "profile_path": None} for i, n in enumerate(t.cast)], "crew": []}
        return None
