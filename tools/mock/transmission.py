"""A mock Transmission, after docs/rpc-spec.md of Transmission 4.1 and of 4.0.6.

It is 4.1 unless told otherwise (`version`). That one takes both ways of asking: JSON-RPC 2.0 with names such as `torrent_get`
and `download_dir`, and the older way with `torrent-get`, `downloadDir` and `download-dir` side by side. Older ones know
only the older way. Its habits:

* Whoever comes without the right X-Transmission-Session-Id gets a 409 with it, and asks again. 4.1 says there how old it is.
* A question it cannot answer is a 200 all the same, and what went wrong is in it.
* An empty list of files means all of them.
* The same torrent twice is a success, and says that it was there.
* Labels are there since 3.00, and can be given together with a torrent since 4.0.
* It stops at a ratio, or when nobody has asked for anything for so long. It knows no limit of days.
"""
import base64
import json
import re
import secrets

from .serve import Reply, as_json
from .swarm import Client

USER, PASSWORD = "transmission", "mock-transmission-password"
VERSIONS = {"2.94": 15, "3.00": 16, "4.0.6": 17, "4.1.0": 18}
# What the older way calls things, where that is not the same.
CAMEL = {"hash_string", "download_dir", "percent_done", "left_until_done", "size_when_done", "have_valid", "total_size", "error_string", "upload_ratio", "seconds_seeding", "is_finished", "is_stalled", "metadata_percent_complete",
         "peers_connected", "peers_sending_to_us", "file_stats", "bytes_completed", "seed_ratio_limit", "seed_ratio_mode", "seed_idle_limit", "seed_idle_mode", "added_date", "done_date", "queue_position", "uploaded_ever", "seed_ratio_limited"}
SESSION = {"version", "rpc_version", "rpc_version_semver", "rpc_version_minimum", "download_dir", "incomplete_dir", "incomplete_dir_enabled", "download_queue_enabled", "download_queue_size", "queue_stalled_enabled", "queue_stalled_minutes",
           "rename_partial_files", "start_added_torrents", "seed_ratio_limit", "seed_ratio_limited", "idle_seeding_limit", "idle_seeding_limit_enabled"}


def camel(name):
    return re.sub(r"_(\w)", lambda m: m.group(1).upper(), name)


class Wrong(Exception):
    pass


class Transmission(Client):
    def __init__(self, mock):
        super().__init__(mock, "transmission")
        self.version, self.open, self.session = "4.1.0", False, secrets.token_urlsafe(24)
        self.prefs = {"incomplete_dir_enabled": False, "download_queue_enabled": True, "download_queue_size": 5, "queue_stalled_enabled": True, "queue_stalled_minutes": 30, "rename_partial_files": True, "start_added_torrents": True,
                      "seed_ratio_limit": 2.0, "seed_ratio_limited": False, "idle_seeding_limit": 30, "idle_seeding_limit_enabled": False}
        self.numbers = 0

    def rpc(self):
        return VERSIONS[self.version]

    # What it does by itself -----------------------------------------------------------------------------------

    def queued(self, s):
        if not self.prefs["download_queue_enabled"]:
            return False
        before = [x for x in reversed(self.shares) if not x.done() and not x.stopped and not x.trouble]
        return s in before and before.index(s) >= self.prefs["download_queue_size"]

    def limits(self, s):
        mode = getattr(s, "ratio_mode", 0)
        if mode == 1:
            return s.ratio_limit, None, False
        return (self.prefs["seed_ratio_limit"] if mode == 0 and self.prefs["seed_ratio_limited"] else None), None, False

    def over(self, s):
        s.finished_by_itself = True
        super().over(s)

    def disk_full(self, s):
        s.trouble, s.stopped = "No space left on device (28)", True

    # The API --------------------------------------------------------------------------------------------------

    def answer(self, r, refuse):
        # All of it is below /transmission/, which is also what this mock server calls it.
        path = r.path[len("/transmission"):] if r.path.startswith("/transmission/") else r.path
        if path.rstrip("/") != "/rpc":
            return Reply(200, "<!DOCTYPE html><html><head><title>Transmission Web Interface</title></head></html>", "text/html") if path.startswith("/web") else None
        if refuse or not self.open and r.header("Authorization") != "Basic " + base64.b64encode("{}:{}".format(USER, PASSWORD).encode()).decode():
            return Reply(401, "<h1>401: Unauthorized</h1>", "text/html", [("WWW-Authenticate", 'Basic realm="Transmission"')])
        if r.header("X-Transmission-Session-Id") != self.session:
            return Reply(409, "<h1>409: Conflict</h1>", "text/html", [("X-Transmission-Session-Id", self.session)] + ([("X-Transmission-Rpc-Version", "6.0.0")] if self.rpc() >= 18 else []))
        ask = r.json()
        if not isinstance(ask, dict):
            return as_json({"result": "no JSON"})
        new = "jsonrpc" in ask
        method = str(ask.get("method", ""))
        given = ask.get("params" if new else "arguments") or {}
        if new and self.rpc() < 18 or new and "-" in method or not new and "_" in method:
            return as_json({"arguments": {}, "result": "method name not recognized"} if not new or self.rpc() < 18 else {"jsonrpc": "2.0", "id": ask.get("id"), "error": {"code": -32601, "message": "Method not found"}})
        given = {self.plain(k): v for k, v in given.items()}
        if "fields" in given:
            given["fields"] = [self.plain(f) for f in given["fields"]]
        try:
            handler = getattr(self, "do_" + method.replace("-", "_"), None)
            if handler is None:
                raise Wrong("method name not recognized")
            out = self.spell(handler(given) or {}, new, method.startswith("session") or method.startswith("free"))
        except Wrong as e:
            return as_json({"jsonrpc": "2.0", "id": ask.get("id"), "error": {"code": -32602, "message": str(e)}} if new else {"arguments": {}, "result": str(e)})
        return as_json({"jsonrpc": "2.0", "id": ask.get("id"), "result": out} if new else {"arguments": out, "result": "success", **({"tag": ask["tag"]} if "tag" in ask else {})})

    @staticmethod
    def plain(name):
        return re.sub(r"([A-Z])", lambda m: "_" + m.group(1).lower(), name).replace("-", "_")

    def spell(self, x, new, session=False):
        """Names the way whoever asked spells them."""
        if new:
            return x
        if isinstance(x, list):
            return [self.spell(i, new, session) for i in x]
        if not isinstance(x, dict):
            return x
        return {(k.replace("_", "-") if session or k in ("torrent_added", "torrent_duplicate") else camel(k) if k in CAMEL else k): self.spell(v, new, session) for k, v in x.items()}

    def chosen(self, given):
        ids = given.get("ids")
        if ids is None:
            return list(self.listed())
        ids = [str(i).lower() for i in (ids if isinstance(ids, list) else [ids])]
        return [s for s in self.shares if s.v1 in ids or str(s.number) in ids]

    def do_session_get(self, given):
        all = dict(self.prefs, version=self.version + " (0123456789)", rpc_version=self.rpc(), rpc_version_minimum=14, download_dir=self.theirs(self.folder), incomplete_dir=self.theirs(self.folder) + "/.incomplete")
        if self.rpc() >= 17:
            all["rpc_version_semver"] = "6.0.0" if self.rpc() >= 18 else "5.3.0"
        return {k: v for k, v in all.items() if not given.get("fields") or k in given["fields"]}

    def do_free_space(self, given):
        inside = self.ours(given.get("path", ""))
        return {"path": given.get("path"), "size_bytes": -1 if not inside else 3 * 1048576 if self.full else 431 * 10 ** 9, "total_size": 931 * 10 ** 9}

    def do_torrent_get(self, given):
        if not given.get("fields"):
            raise Wrong("no fields specified")
        return {"torrents": [{k: v for k, v in self.show(s).items() if k in given["fields"]} for s in self.chosen(given)]}

    def do_torrent_add(self, given):
        strange = sorted(set(given) - {"download_dir", "filename", "metainfo", "paused", "labels", "files_wanted", "files_unwanted", "peer_limit", "bandwidth_priority"})
        if strange:
            raise Wrong("not implemented in this mock server: " + ", ".join(strange))
        folder = self.ours(given.get("download_dir") or self.theirs(self.folder))
        if not folder:
            raise Wrong("download directory path is not absolute")
        made = self.add(base64.b64decode(given["metainfo"]) if given.get("metainfo") else b"", given.get("filename", ""), folder)
        if made is None:
            raise Wrong("invalid or corrupt torrent file")
        s, new = made
        if new:
            self.numbers += 1
            s.number, s.stopped = self.numbers, bool(given.get("paused"))
            if self.rpc() >= 17:
                s.tags = list(given.get("labels") or [])
            if self.prefs["incomplete_dir_enabled"]:
                s.folder = self.folder + "/.incomplete/" + s.v1[:8]
        return {"torrent_added" if new else "torrent_duplicate": {"id": s.number, "name": s.name, "hash_string": s.v1}}

    def do_torrent_set(self, given):
        for s in self.chosen(given):
            for k, on in (("files_wanted", True), ("files_unwanted", False)):
                if k in given and s.torrent:
                    for i in given[k] or range(len(s.wanted)):
                        s.wanted[i] = on
                    if not s.done():
                        s.done_at = None
            if "labels" in given:
                if self.rpc() < 16:
                    raise Wrong("no such field")
                if any("," in x or not x for x in given["labels"]):
                    raise Wrong("labels cannot contain comma (,) character")
                s.tags = list(given["labels"])
            if "seed_ratio_limit" in given:
                s.ratio_limit = float(given["seed_ratio_limit"])
            if "seed_ratio_mode" in given:
                s.ratio_mode = int(given["seed_ratio_mode"])

    def do_torrent_remove(self, given):
        for s in self.chosen(given):
            self.remove(s, bool(given.get("delete_local_data")))

    def do_torrent_start(self, given):
        for s in self.chosen(given):
            s.stopped, s.trouble, s.finished_by_itself = False, "", False
            if s.lost:
                s.stopped = True

    do_torrent_start_now = do_torrent_start

    def do_torrent_stop(self, given):
        for s in self.chosen(given):
            s.stopped = True

    def do_torrent_verify(self, given):
        for s in self.chosen(given):
            s.checking = 4.0

    # Showing ----------------------------------------------------------------------------------------------------

    def show(self, s):
        t, wanted = s.torrent, sum(n for n, w in zip(s.torrent.sizes, s.wanted) if w) if s.torrent else 0
        left = int(s.left()) if t else 0
        busy = t and not s.stopped and not s.done() and not self.queued(s) and t.seeds()
        status = 2 if s.checking > 0 else 0 if s.stopped or s.lost else 6 if s.done() else 3 if self.queued(s) else 4
        out = {"id": s.number, "hash_string": s.v1, "name": s.name, "status": status, "download_dir": self.theirs(s.final), "total_size": t.size if t else 0, "size_when_done": wanted, "left_until_done": left, "have_valid": int(sum(s.have)),
               "percent_done": (wanted - left) / wanted if wanted else 0, "metadata_percent_complete": 1 if t else 0, "error": 3 if s.trouble or s.lost else 0,
               "error_string": s.trouble or ("No data found! Ensure your drives are connected or use \"Set Location\". To re-download, remove the torrent and re-add it." if s.lost else ""),
               "upload_ratio": round(s.ratio(), 4), "seconds_seeding": int(s.seconds), "is_finished": bool(getattr(s, "finished_by_itself", False)), "is_stalled": False, "peers_connected": min(t.seeds(), 40) if t else 0, "peers_sending_to_us": 3 if busy else 0,
               "webseeds_sending_to_us": 0, "seed_ratio_limit": s.ratio_limit or 0, "seed_ratio_mode": getattr(s, "ratio_mode", 0), "added_date": int(s.added), "done_date": int(s.done_at or 0),
               "files": [{"name": n, "length": size, "bytes_completed": int(h)} for n, size, h in zip(t.files, t.sizes, s.have)] if t else [], "file_stats": [{"wanted": w, "bytes_completed": int(h), "priority": 0} for w, h in zip(s.wanted, s.have)]}
        if self.rpc() >= 16:
            out["labels"] = s.tags
        return out

    # For whoever runs the mock server --------------------------------------------------------------------------------

    def set(self, change):
        super().set(change)
        if "version" in change:
            if change["version"] not in VERSIONS:
                raise ValueError("there are {}".format(", ".join(VERSIONS)))
            self.version, self.session = change["version"], secrets.token_urlsafe(24)
        if "open" in change:
            self.open = str(change["open"]).lower() in ("1", "true")
        if str(change.get("signed_out", "")).lower() in ("1", "true"):
            self.session = secrets.token_urlsafe(24)
        for k in self.prefs:
            if k in change:
                self.prefs[k] = change[k]

    def about(self):
        return dict(super().about(), version=self.version, open=self.open, settings=self.prefs)
