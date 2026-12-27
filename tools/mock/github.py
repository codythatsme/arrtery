"""A mock GitHub, for whoever asks whether there is a newer arrtery (https://docs.github.com/en/rest/releases/releases) and
downloads it.

* Whoever does not say who they are, in User-Agent, gets a 403.
* The latest release is the newest one that is neither a draft nor a try-out. Where there is none it is a 404.
* A file of a release is on another host: https://github.com/…/releases/download/<tag>/<file> leads there, by an address that
  is good for a few minutes. That host sends a part of a file to whoever asks for one with Range.
"""
import os
import re

from .clock import iso
from .serve import Reply, as_json


class Github:
    def __init__(self, mock):
        self.mock = mock
        self.releases = []              # {"version", "at", "kind": "", "draft" or "prerelease", "files": a folder or ""}, the newest last

    def answer(self, r, refuse):
        if not r.header("User-Agent"):
            return as_json({"message": "Request forbidden by administrative rules. Please make sure your request has a User-Agent header"}, 403)
        if refuse:
            return as_json({"message": "API rate limit exceeded for 192.0.2.1.", "documentation_url": "https://docs.github.com/rest/overview/resources-in-the-rest-api#rate-limiting"}, 403)
        bits = r.path.strip("/").split("/")
        if r.host == "github.com":
            return self.download(r, bits)
        if r.host.startswith("release-assets."):
            return self.send(r, bits)
        if len(bits) < 4 or bits[0] != "repos" or bits[3] != "releases":
            return as_json({"message": "Not Found", "status": "404"}, 404)
        repo = "/".join(bits[1:3])
        out = [self.release(repo, x) for x in reversed(self.releases) if x["kind"] != "draft"]
        if bits[4:] == ["latest"]:
            out = next((x for x in out if not x["prerelease"]), None)
            return as_json(out) if out else as_json({"message": "Not Found", "status": "404"}, 404)
        return as_json(out) if not bits[4:] else as_json({"message": "Not Found", "status": "404"}, 404)

    def download(self, r, bits):
        there = len(bits) == 6 and bits[2:4] == ["releases", "download"] and self.file(bits[4], bits[5])
        if not there:
            return Reply(404, "Not Found")
        return Reply(302, headers=[("Location", "{}/at/release-assets.githubusercontent.com/production/{}/{}?sp=r&sig=short-lived".format(r.base, bits[4], bits[5]))])

    def send(self, r, bits):
        there = len(bits) == 3 and r.arg("sig") and self.file(bits[1], bits[2])
        if not there:
            return Reply(404, "Not Found")
        with open(there, "rb") as f:
            body = f.read()
        part = re.fullmatch(r"bytes=(\d+)-(\d+)", r.header("Range") or "")
        if not part:
            return Reply(200, body, "application/octet-stream", [("Accept-Ranges", "bytes")])
        first, last = int(part.group(1)), min(int(part.group(2)), len(body) - 1)
        if first > last:
            return Reply(416, "", headers=[("Content-Range", "bytes */{}".format(len(body)))])
        return Reply(206, body[first:last + 1], "application/octet-stream", [("Accept-Ranges", "bytes"), ("Content-Range", "bytes {}-{}/{}".format(first, last, len(body)))])

    def file(self, tag, name):
        """Nobody sees the files of a draft."""
        folder = next((x["files"] for x in reversed(self.releases) if "v" + x["version"] == tag and x["kind"] != "draft"), "")
        there = os.path.join(folder, os.path.basename(name))
        return there if folder and os.path.isfile(there) else None

    @staticmethod
    def release(repo, x):
        tag = "v" + x["version"]
        return {"id": 900_000 + len(tag), "tag_name": tag, "name": "arrtery " + x["version"], "html_url": "https://github.com/{}/releases/tag/{}".format(repo, tag), "draft": False,
                "prerelease": x["kind"] == "prerelease", "created_at": iso(x["at"]), "published_at": iso(x["at"]), "assets": [], "body": "What is new in " + x["version"]}
