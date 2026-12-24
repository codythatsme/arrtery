"""A pretend GitHub, for whoever asks whether there is a newer arrtery (https://docs.github.com/en/rest/releases/releases).

* Whoever does not say who they are, in User-Agent, gets a 403.
* The latest release is the newest one that is neither a draft nor a try-out. Where there is none it is a 404.
"""
from .clock import iso
from .serve import as_json


class Github:
    def __init__(self, world):
        self.world = world
        self.releases = []              # {"version", "at", "kind": "", "draft" or "prerelease"}, the newest last

    def answer(self, r, refuse):
        if not r.header("User-Agent"):
            return as_json({"message": "Request forbidden by administrative rules. Please make sure your request has a User-Agent header"}, 403)
        if refuse:
            return as_json({"message": "API rate limit exceeded for 192.0.2.1.", "documentation_url": "https://docs.github.com/rest/overview/resources-in-the-rest-api#rate-limiting"}, 403)
        bits = r.path.strip("/").split("/")
        if len(bits) < 4 or bits[0] != "repos" or bits[3] != "releases":
            return as_json({"message": "Not Found", "status": "404"}, 404)
        repo = "/".join(bits[1:3])
        out = [self.release(repo, x) for x in reversed(self.releases) if x["kind"] != "draft"]
        if bits[4:] == ["latest"]:
            out = next((x for x in out if not x["prerelease"]), None)
            return as_json(out) if out else as_json({"message": "Not Found", "status": "404"}, 404)
        return as_json(out) if not bits[4:] else as_json({"message": "Not Found", "status": "404"}, 404)

    @staticmethod
    def release(repo, x):
        tag = "v" + x["version"]
        return {"id": 900_000 + len(tag), "tag_name": tag, "name": "arrtery " + x["version"], "html_url": "https://github.com/{}/releases/tag/{}".format(repo, tag), "draft": False,
                "prerelease": x["kind"] == "prerelease", "created_at": iso(x["at"]), "published_at": iso(x["at"]), "assets": [], "body": "What is new in " + x["version"]}
