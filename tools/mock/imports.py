"""Read-only setup sources with overlapping downloaders and selective tracking."""
import os

from .serve import Reply, as_json


class SetupSource:
    def __init__(self, mock):
        self.mock = mock

    def answer(self, r, refuse):
        if r.method != "GET":
            return Reply(405)
        if refuse or r.header("X-Api-Key") != "mock-preview":
            return Reply(401)
        if r.path == "/prowlarr/api/v1/indexer":
            def site(i, service, priority, key):
                return dict(id=i, name=self.mock.services[service].name, protocol="usenet",
                            implementation="Newznab", enable=True, tags=[], appProfileId=1, priority=priority,
                            fields=[dict(name="baseUrl", value=f"{r.base}/{service}/"),
                                    dict(name="apiPath", value="/api"), dict(name="apiKey", value=key)])
            return as_json([site(2, "newznab2", 50, "********"),
                            site(1, "newznab", 25, self.mock.services["newznab"].key),
                            dict(id=3, name="Inactive", enable=False, priority=51),
                            dict(id=4, name="Web only", protocol="torrent", implementation="Cardigann",
                                 enable=True, tags=[], appProfileId=1, priority=52)])
        if r.path == "/prowlarr/api/v1/appprofile":
            return as_json([dict(id=1, enableRss=True, enableAutomaticSearch=True, enableInteractiveSearch=True)])
        app, _, path = r.path.lstrip("/").partition("/")
        if app not in ("sonarr", "radarr"):
            return Reply(404)
        root = os.path.join(self.mock.home, "media", "tv" if app == "sonarr" else "films")
        if path == "api/v3/rootfolder":
            return as_json([dict(path=root)])
        if path == "api/v3/tag":
            return as_json([dict(id=1, label="Rainy days" if app == "sonarr" else "Weekend"),
                            dict(id=2, label="Family" if app == "sonarr" else "family"),
                            dict(id=3, label="Unused")])
        if path == "api/v3/downloadclient":
            return as_json([dict(name="News", implementation="Sabnzbd", enable=True, tags=[], fields=[
                dict(name="host", value="127.0.0.1"), dict(name="port", value=int(self.mock.base.rsplit(":", 1)[1])),
                dict(name="urlBase", value="/sabnzbd"), dict(name="apiKey", value="********")]),
                dict(name="Omitted", implementation="Sabnzbd", enable=False, tags=[])])
        if path == "api/v3/blocklist":
            page = int(r.arg("page"))
            if r.arg("pageSize") != "100" or page not in (1, 2):
                return Reply(400)
            if app == "sonarr":
                first = dict(seriesId=9, episodeIds=[2003], sourceTitle="The.Moth.Department.S02E03.720p.WEB-WIND")
            else:
                film = self.mock.catalogue.films[0]
                first = dict(movieId=1, sourceTitle=f"{film.title.replace(' ', '.')}.{film.year}.1080p.WEB-WIND")
            rows = [dict(first, id=7, protocol="usenet", date="2023-03-04T05:06:07Z",
                         message="Missing articles at https://hidden.example/key", indexer="Tidal"),
                    dict(first, id=8, protocol="torrent", date="unknown", message="Manually blocked",
                         indexer="https://hidden.example/"),
                    dict(first, id=9, protocol="usenet", date="2022-01-01T00:00:00Z"),
                    dict(first, id=10, protocol="torrent", sourceTitle="https://hidden.example/")]
            return as_json(dict(page=page, pageSize=2, totalRecords=4, records=rows[(page-1)*2:page*2]))
        if path == "api/v3/qualityprofile":
            return as_json([dict(id=i, name=str(n), items=[dict(allowed=True, quality=dict(resolution=n, source=s))
                            for s in ("webdl", "bluray")]) for i, n in enumerate([480, 720, 1080, 2160], 1)])
        if app == "radarr" and path == "api/v3/movie":
            return as_json([dict(id=i, tmdbId=t.tmdb_id, title=t.title, year=t.year, rootFolderPath=root,
                                 qualityProfileId=i, minimumAvailability="released", monitored=i != 2,
                                 digitalRelease="2020-01-01", hasFile=i == 1, tags={1: [2], 2: [1, 2, 2], 4: [8]}.get(i, []))
                            for i, t in enumerate(self.mock.catalogue.films[:4], 1)])
        if app != "sonarr":
            return Reply(404)
        show = next(t for t in self.mock.catalogue.shows if t.title == "The Moth Department")
        if path == "api/v3/series":
            return as_json([dict(id=9, title=show.title, tvdbId=show.tvdb_id, year=show.year, monitored=True,
                                 rootFolderPath=root, qualityProfileId=2, tags=[1, 2], monitorNewItems="all",
                                 seasons=[dict(seasonNumber=i, monitored=i == 2) for i in (1, 2)])])
        if path == "api/v3/episode" and r.arg("seriesId") == "9":
            return as_json([dict(id=u.season * 1000 + u.episode, seriesId=9, seasonNumber=u.season, episodeNumber=u.episode, airDate=u.day,
                                 hasFile=u.episode == 1, monitored=u.season == 2 and u.episode != 2) for u in show.units])
        return Reply(404)
