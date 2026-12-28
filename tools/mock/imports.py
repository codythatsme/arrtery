"""Read-only setup sources with overlapping downloaders and selective tracking."""
from .serve import Reply, as_json


class SetupSource:
    def __init__(self, mock):
        self.mock = mock

    def answer(self, r, refuse):
        if r.method != "GET":
            return Reply(405)
        if r.path in ("/1/api", "/1/download"):
            if refuse or r.arg("apikey") != "mock-preview":
                return Reply(401)
            site = self.mock.services["newznab"]
            if r.path == "/1/download":
                url = f"{r.base}/newznab/api?t=get&id={r.arg('link')}&apikey={site.key}"
                return Reply(302, headers=[("Location", url)])
            if r.arg("t") == "caps":
                return site.caps(r)
            if r.arg("t") not in ("search", "movie", "tvsearch"):
                return Reply(400)
            feed = site.search(r, r.arg("t"))
            feed.body = feed.body.replace(b"/newznab/api?t=get&amp;id=", b"/setup-source/1/download?link=")
            feed.body = feed.body.replace(site.key.encode(), b"mock-preview")
            return feed
        if refuse or r.header("X-Api-Key") != "mock-preview":
            return Reply(401)
        if r.path == "/api/v1/indexer":
            return as_json([dict(id=i, protocol=p, enable=i != 3, name="Site " + str(i), tags=[], appProfileId=1)
                            for i, p in enumerate(["usenet", "torrent", "usenet"], 1)])
        if r.path == "/api/v1/appprofile":
            return as_json([dict(id=1, enableRss=True, enableAutomaticSearch=True, enableInteractiveSearch=True)])
        if r.path == "/api/v3/rootfolder":
            return as_json([dict(path="/shelf")])
        if r.path == "/api/v3/downloadclient":
            return as_json([dict(name="News", implementation="Sabnzbd", enable=True, tags=[], fields=[
                dict(name="host", value="127.0.0.1"), dict(name="port", value=int(self.mock.base.rsplit(":", 1)[1])),
                dict(name="urlBase", value="/sabnzbd"), dict(name="apiKey", value="********")]),
                dict(name="Omitted", implementation="Sabnzbd", enable=False, tags=[])])
        if r.path == "/api/v3/qualityprofile":
            return as_json([dict(id=i, name=str(n), items=[dict(allowed=True, quality=dict(resolution=n, source=s))
                            for s in ("webdl", "bluray")]) for i, n in enumerate([480, 720, 1080, 2160], 1)])
        if r.path == "/api/v3/movie":
            return as_json([dict(id=i, tmdbId=t.tmdb_id, title=t.title, year=t.year, rootFolderPath="/shelf",
                                 qualityProfileId=i, minimumAvailability="released", monitored=i != 2,
                                 digitalRelease="2020-01-01", hasFile=i == 1)
                            for i, t in enumerate(self.mock.catalogue.films[:4], 1)])
        show = next(t for t in self.mock.catalogue.shows if t.title == "The Moth Department")
        if r.path == "/api/v3/series":
            return as_json([dict(id=9, title=show.title, tvdbId=show.tvdb_id, year=show.year, monitored=True,
                                 rootFolderPath="/shelf", qualityProfileId=2, tags=[1], monitorNewItems="all",
                                 seasons=[dict(seasonNumber=i, monitored=i == 2) for i in (1, 2)])])
        if r.path == "/api/v3/episode" and r.arg("seriesId") == "9":
            return as_json([dict(seriesId=9, seasonNumber=u.season, episodeNumber=u.episode, airDate=u.day,
                                 hasFile=u.episode == 1, monitored=u.season == 2 and u.episode != 2) for u in show.units])
        return Reply(404)
