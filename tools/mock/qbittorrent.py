"""A mock qBittorrent, after https://github.com/qbittorrent/qBittorrent/wiki/WebUI-API-(qBittorrent-5.0), the same page for 4.1, the
page about API keys, and WebAPI_Changelog.md.

It is 5.2 unless told otherwise (`version`), and its habits change with that:

* Signing in: "Fails." with a 200 before 5.2, a 401 since. Five wrong tries, and an address is locked out for an hour (403).
* Whoever is not signed in gets a 403 everywhere. A page of another site, going by its Referer, gets a 401.
* An API key, since 5.2, goes into every request and needs no signing in.
* What was "paused" is "stopped" since 5.0, in the states and in the names of the questions.
* What is added answers "Ok." or "Fails." before 5.2, and counts since. The same torrent twice is a failure.
* `sync/maindata` tells everything once, and then only what is different from the last answer to the same session.
* A torrent that reaches its limit is stopped, or taken out, whichever its owner has chosen for all of them.
* What it cannot write puts a torrent into the state "error", where it stays until somebody starts it again.
* An unfinished file has the name of the finished one, and its size.
"""
import json
import os
import secrets
import urllib.parse

from .serve import Reply, as_json
from .swarm import Client

USER, PASSWORD, KEY = "admin", "mock-qbittorrent-password", "qbt_MockMockMockMockMockMockMoc0"
APIS = {"4.2.5": "2.5.1", "4.6.7": "2.9.3", "5.0.4": "2.11.4", "5.2.0": "2.15.1", "5.3.0": "2.17.0"}
POSTS = {"add", "delete", "stop", "start", "pause", "resume", "addTags", "removeTags", "deleteTags", "createTags", "createCategory", "editCategory", "filePrio", "setShareLimits", "recheck", "login", "logout"}
ADDS = {"urls", "torrents", "savepath", "downloadPath", "useDownloadPath", "category", "tags", "skip_checking", "stopped", "paused", "stopCondition", "contentLayout", "rename", "ratioLimit", "seedingTimeLimit",
        "inactiveSeedingTimeLimit", "shareLimitsMode", "shareLimitAction", "autoTMM", "forced", "addToTopOfQueue"}


def number(version):
    return tuple(int(x) for x in version.split("."))


class Qbittorrent(Client):
    def __init__(self, mock):
        super().__init__(mock, "qbittorrent")
        self.version = "5.2.0"
        self.open = False                       # it lets this machine in without asking
        self.sessions, self.told = set(), {}
        self.wrong, self.banned = 0, 0.0
        self.categories, self.tags = {}, []
        self.prefs = {"queueing_enabled": False, "max_active_downloads": 3, "max_active_torrents": 5, "max_active_uploads": 3, "dont_count_slow_torrents": False, "max_ratio_enabled": False, "max_ratio": -1,
                      "max_seeding_time_enabled": False, "max_seeding_time": -1, "max_ratio_act": 0, "temp_path_enabled": False, "incomplete_files_ext": False, "auto_tmm_enabled": False, "excluded_file_names_enabled": False,
                      "excluded_file_names": "", "web_ui_max_auth_fail_count": 5, "web_ui_ban_duration": 3600, "dht": True, "torrent_stop_condition": "None", "start_paused_enabled": False}
        self.temp = os.path.join(mock.home, "torrents", "qbittorrent-temp")

    def api(self):
        return number(APIS[self.version])

    # What it does by itself -----------------------------------------------------------------------------------

    def queued(self, s):
        if not self.prefs["queueing_enabled"] or getattr(s, "forced", False):
            return False
        before = [x for x in reversed(self.shares) if not x.done() and not x.stopped and not x.trouble]
        if self.prefs["dont_count_slow_torrents"]:
            before = [x for x in before if x is s or x.torrent is None or x.torrent.seeds()]
        return s in before and before.index(s) >= self.prefs["max_active_downloads"]

    def limits(self, s):
        ratio = self.prefs["max_ratio"] if s.ratio_limit in (None, -2) else s.ratio_limit
        minutes = self.prefs["max_seeding_time"] if s.time_limit in (None, -2) else s.time_limit
        if s.ratio_limit in (None, -2) and not self.prefs["max_ratio_enabled"]:
            ratio = -1
        if s.time_limit in (None, -2) and not self.prefs["max_seeding_time_enabled"]:
            minutes = -1
        return ratio if ratio >= 0 else None, minutes * 60 if minutes >= 0 else None, s.both

    def over(self, s):
        action = getattr(s, "action", "Default")
        if action == "Default":
            action = {1: "Remove", 3: "RemoveWithContent"}.get(self.prefs["max_ratio_act"], "Stop")
        if action.startswith("Remove"):
            return self.remove(s, action == "RemoveWithContent")
        super().over(s)

    # The API --------------------------------------------------------------------------------------------------

    def answer(self, r, refuse):
        if not r.path.startswith("/api/v2/"):
            return Reply(200, "<!DOCTYPE html><html><head><title>qBittorrent WebUI</title></head></html>", "text/html") if r.path == "/" else None
        group, _, name = r.path[len("/api/v2/"):].partition("/")
        for h in ("Referer", "Origin"):
            if r.header(h) and urllib.parse.urlparse(r.header(h)).netloc != r.header("Host"):
                return Reply(401, "Unauthorized")
        now = self.mock.now()
        if group == "auth" and name == "login":
            return self.sign_in(r, now, refuse)
        who = self.who(r, refuse)
        if isinstance(who, Reply):
            return who
        if (r.method == "POST") != (name in POSTS) and self.api() >= (2, 8, 5):
            return Reply(405, "Method Not Allowed")
        handler = getattr(self, "{}_{}".format(group, name), None)
        if handler is None or (name in ("stop", "start") and self.api() < (2, 11)) or (name in ("pause", "resume") and self.api() >= (2, 11)):
            return Reply(404, "Endpoint does not exist" if self.api() >= (2, 14) else "Not Found")
        out = handler(r, who)
        return Reply(204 if self.api() >= (2, 11, 8) else 200, "") if out is None else out

    def sign_in(self, r, now, refuse):
        new = self.api() >= (2, 14)
        if now < self.banned:
            return Reply(403, "Your IP address has been banned after too many failed authentication attempts.")
        if not self.open and (refuse or (r.arg("username"), r.arg("password")) != (USER, PASSWORD)):
            self.wrong += 1
            if self.wrong >= self.prefs["web_ui_max_auth_fail_count"]:
                self.wrong, self.banned = 0, now + self.prefs["web_ui_ban_duration"]
            return Reply(401, "Unauthorized") if new else Reply(200, "Fails.")
        self.wrong = 0
        session = secrets.token_urlsafe(24)
        self.sessions.add(session)
        cookie = "{}={}; HttpOnly; path=/".format(self.cookie(), session)
        return Reply(204 if new else 200, "" if new else "Ok.", headers=[("Set-Cookie", cookie)])

    def cookie(self):
        return "QBT_SID_8080" if self.api() >= (2, 14) else "SID"

    def who(self, r, refuse):
        """The name of a session, or the answer for somebody who has none."""
        bearer = r.header("Authorization")
        if bearer.startswith("Bearer ") and self.api() >= (2, 14, 1):
            if bearer[7:] == KEY and not refuse:
                return "by key {}".format(secrets.token_hex(4))         # every question stands for itself
            return Reply(401 if self.api() >= (2, 17) else 403, "Forbidden")
        if self.open:
            return "open"
        for pair in r.header("Cookie").split(";"):
            k, _, v = pair.strip().partition("=")
            if k == self.cookie() and v in self.sessions and not refuse:
                return v
        return Reply(403, "Forbidden")

    def app_version(self, r, who):
        return Reply(200, "v" + self.version)

    def app_webapiVersion(self, r, who):
        return Reply(200, APIS[self.version])

    def app_preferences(self, r, who):
        return as_json(dict(self.prefs, save_path=self.theirs(self.folder), temp_path=self.theirs(self.temp), locale="en"))

    def torrents_categories(self, r, who):
        return as_json({n: {"name": n, "savePath": p} for n, p in self.categories.items()})

    def torrents_createCategory(self, r, who):
        name = r.arg("category", "")
        if not name or name in self.categories:
            return Reply(409 if name else 400, "Category name is {}".format("invalid" if name else "empty"))
        self.categories[name] = r.arg("savePath", "")

    def chosen(self, r):
        wanted = (r.arg("hashes") or r.arg("hash") or "").lower()
        return [s for s in self.shares if wanted == "all" or s.v1 in wanted.split("|")]

    def torrents_info(self, r, who):
        found = self.chosen(r) if r.arg("hashes") else self.listed()
        for k in ("category", "tag"):
            if r.arg(k) is not None:
                found = [s for s in found if (s.category == r.arg(k) if k == "category" else r.arg(k) in s.tags)]
        return as_json([dict(self.show(s), hash=s.v1) for s in found])

    def torrents_files(self, r, who):
        found = self.chosen(r)
        if not found:
            return Reply(404, "Not Found")
        s = found[0]
        if not s.torrent:
            return as_json([])
        return as_json([{"index": i, "name": n, "size": size, "progress": s.have[i] / size if size else 1, "priority": 1 if s.wanted[i] else 0, "is_seed": s.done(), "piece_range": [0, 1], "availability": 1 if s.torrent.seeds() else 0}
                        for i, (n, size) in enumerate(zip(s.torrent.files, s.torrent.sizes))])

    def torrents_add(self, r, who):
        fields, files = r.form()
        strange = sorted({k for k, _ in fields} | set(files) - {"torrents"} - ADDS) if ({k for k, _ in fields} | set(files)) - ADDS else []
        if strange:
            return Reply(400, "not implemented in this mock server: {}".format(", ".join(strange)))
        body, magnet = files.get("torrents", ("", b""))[1], (r.arg("urls") or "").strip()
        category = r.arg("category") or ""
        if r.arg("autoTMM") == "true" or not r.arg("savepath"):
            folder = self.place_for(category)
        else:
            folder = self.ours(r.arg("savepath"))
        if not folder:
            return Reply(400, "that folder is not in this mock server: {}".format(r.arg("savepath")))
        made = self.add(body, magnet, folder)
        new = self.api() >= (2, 14)
        if made is None and not magnet:
            return Reply(415, "“{}” is not a valid torrent file.".format(files.get("torrents", ("",))[0]))
        if made is None or not made[1]:
            return as_json({"success_count": 0, "pending_count": 0, "failure_count": 1, "added_torrent_ids": []}, 409) if new else Reply(200, "Fails.")
        s = made[0]
        if self.prefs["temp_path_enabled"] and r.arg("useDownloadPath") != "false":
            s.folder = os.path.join(self.temp, os.path.basename(folder))
        # Somebody who has a category of that name gets the torrent put into it, and otherwise it is made on the way.
        if category:
            self.categories.setdefault(category, "")
            s.category = category
        if self.api() >= (2, 6, 2):
            self.tag(s, r.arg("tags") or "")
        # What nobody says goes by what its owner has set for all of them.
        said = r.arg("stopped" if self.api() >= (2, 11) else "paused")
        s.stopped = said == "true" if said is not None else self.prefs["start_paused_enabled"]
        if (r.arg("stopCondition") or self.prefs["torrent_stop_condition"]) != "None":
            s.stopped = True
        if self.api() >= (2, 8, 1):
            s.ratio_limit, s.time_limit = float(r.arg("ratioLimit", -2)), int(r.arg("seedingTimeLimit", -2))
        if self.api() >= (2, 12):
            s.action = r.arg("shareLimitAction", "Default")
        s.both = self.api() >= (2, 16, 2) and r.arg("shareLimitsMode") == "MatchAll"
        return as_json({"success_count": 1, "pending_count": 0, "failure_count": 0, "added_torrent_ids": [s.v1]}) if new else Reply(200, "Ok.")

    def place_for(self, category):
        path = self.categories.get(category, "")
        return self.ours(path) if path.startswith("/") else os.path.join(self.folder, path or category)

    def torrents_delete(self, r, who):
        for s in self.chosen(r):
            self.remove(s, r.arg("deleteFiles") == "true")

    def torrents_stop(self, r, who):
        for s in self.chosen(r):
            s.stopped = True

    def torrents_start(self, r, who):
        for s in self.chosen(r):
            s.stopped, s.trouble = False, ""

    torrents_pause, torrents_resume = torrents_stop, torrents_start

    def torrents_recheck(self, r, who):
        for s in self.chosen(r):
            if s.torrent:
                s.checking = 4.0
                if s.lost:
                    s.lost, s.have, s.done_at = False, [0.0] * len(s.have), None

    def tag(self, s, tags):
        for t in (t.strip() for t in tags.split(",")):
            if t and t not in s.tags:
                s.tags.append(t)
            if t and t not in self.tags:
                self.tags.append(t)

    def torrents_addTags(self, r, who):
        for s in self.chosen(r):
            self.tag(s, r.arg("tags") or "")

    def torrents_removeTags(self, r, who):
        gone = [t.strip() for t in (r.arg("tags") or "").split(",") if t.strip()]
        for s in self.chosen(r):
            s.tags = [t for t in s.tags if gone and t not in gone]

    def torrents_deleteTags(self, r, who):
        gone = [t.strip() for t in (r.arg("tags") or "").split(",")]
        self.tags = [t for t in self.tags if t not in gone]
        for s in self.shares:
            s.tags = [t for t in s.tags if t not in gone]

    def torrents_filePrio(self, r, who):
        found = self.chosen(r)
        if not found:
            return Reply(404, "Not Found")
        if not found[0].torrent:
            return Reply(409, "Torrent's metadata has not yet downloaded")
        for i in (r.arg("id") or "").split("|"):
            if not i.isdigit() or int(i) >= len(found[0].wanted):
                return Reply(409 if i.isdigit() else 400, "File IDs must be integers" if not i.isdigit() else "File ID is not valid")
            found[0].wanted[int(i)] = r.arg("priority") != "0"
            if r.arg("priority") != "0" and not found[0].done():
                found[0].done_at = None

    def torrents_setShareLimits(self, r, who):
        needs = ["hashes", "ratioLimit", "seedingTimeLimit", "inactiveSeedingTimeLimit"] + ["shareLimitAction"] * (self.api() >= (2, 12)) + ["shareLimitsMode"] * (self.api() >= (2, 15, 3))
        if any(r.arg(n) is None for n in needs):
            return Reply(400, "Missing required parameters")
        for s in self.chosen(r):
            s.ratio_limit, s.time_limit, s.action, s.both = float(r.arg("ratioLimit")), int(r.arg("seedingTimeLimit")), r.arg("shareLimitAction", "Default"), r.arg("shareLimitsMode") == "MatchAll"

    def sync_maindata(self, r, who):
        torrents = {s.v1: self.show(s) for s in self.listed()}
        categories = {n: {"name": n, "savePath": p} for n, p in self.categories.items()}
        rid, last = self.told.get(who, (0, None))
        state = {"connection_status": "connected", "dht_nodes": 321, "dl_info_speed": 0, "up_info_speed": 0, "free_space_on_disk": 3 * 1048576 if self.full else 431 * 10 ** 9, "queueing": self.prefs["queueing_enabled"],
                 "use_alt_speed_limits": False, "refresh_interval": 1500}
        self.told[who] = (rid + 1, json.loads(json.dumps((torrents, categories, self.tags))))
        if len(self.told) > 50:
            self.told.pop(next(iter(self.told)))
        if last is None or r.number("rid") != rid or rid == 0:
            return as_json({"rid": rid + 1, "full_update": True, "torrents": torrents, "categories": categories, "tags": self.tags, "server_state": state})
        out = {"rid": rid + 1, "server_state": {"dl_info_speed": 0} if state["free_space_on_disk"] > 10 ** 9 and not self.full else state}
        out["server_state"]["free_space_on_disk"] = state["free_space_on_disk"]
        changed = {h: {k: v for k, v in t.items() if h not in last[0] or last[0][h].get(k) != v} for h, t in torrents.items()}
        for key, value in (("torrents", {h: t for h, t in changed.items() if t}), ("torrents_removed", [h for h in last[0] if h not in torrents]),
                           ("categories", {n: c for n, c in categories.items() if last[1].get(n) != c}), ("categories_removed", [n for n in last[1] if n not in categories]),
                           ("tags", [t for t in self.tags if t not in last[2]]), ("tags_removed", [t for t in last[2] if t not in self.tags])):
            if value:
                out[key] = value
        return as_json(out)

    # Showing ----------------------------------------------------------------------------------------------------

    def state(self, s):
        end = "UP" if s.done() else "DL"
        if s.lost:
            return "missingFiles"
        if s.trouble:
            return "error"
        if s.stopped:
            return ("stopped" if self.api() >= (2, 11) else "paused") + end
        if s.checking > 0:
            return "checking" + end
        if s.moving > 0:
            return "moving"
        if s.torrent is None:
            return "metaDL"
        if s.done():
            return "stalledUP" if s.v1 < "8" else "uploading"
        if self.queued(s):
            return "queuedDL"
        return "downloading" if s.torrent.seeds() else "stalledDL"

    def show(self, s):
        wanted = sum(n for n, w in zip(s.torrent.sizes, s.wanted) if w) if s.torrent else 0
        have = sum(h for h, w in zip(s.have, s.wanted) if w)
        ratio, seconds, _ = self.limits(s)
        seeds = s.torrent.seeds() if s.torrent else 0
        out = {"name": s.name, "state": self.state(s), "category": s.category, "tags": ", ".join(s.tags), "save_path": self.theirs(s.final), "content_path": self.theirs(os.path.join(s.folder, s.torrent.files[0].split("/")[0])) if s.torrent else "",
               "size": wanted, "total_size": s.torrent.size if s.torrent else -1, "amount_left": int(wanted - have), "completed": int(have), "progress": have / wanted if wanted else 0, "ratio": round(s.ratio(), 4),
               "ratio_limit": s.ratio_limit if s.ratio_limit is not None else -2, "seeding_time_limit": s.time_limit if s.time_limit is not None else -2, "max_ratio": -1 if ratio is None else ratio,
               "max_seeding_time": -1 if seconds is None else seconds // 60, "seeding_time": int(s.seconds), "num_seeds": min(seeds, 40), "num_complete": seeds, "num_leechs": 0, "num_incomplete": 2, "added_on": int(s.added),
               "completion_on": int(s.done_at) if s.done_at else -1, "auto_tmm": False, "dlspeed": 0, "upspeed": 0, "eta": 8640000, "magnet_uri": "magnet:?xt=urn:btih:" + s.v1, "tracker": ""}
        if self.api() >= (2, 8, 4):
            out.update(infohash_v1=s.v1, infohash_v2=s.torrent.v2 if s.torrent else "", download_path=self.theirs(s.folder) if s.folder != s.final else "")
        if self.api() < (2, 8, 1):
            del out["seeding_time"]
        if self.api() < (2, 6, 1):
            del out["content_path"]
        if self.api() >= (2, 17):
            out["error"] = s.trouble
        return out

    # For whoever runs the mock server --------------------------------------------------------------------------------

    def set(self, change):
        super().set(change)
        if "version" in change:
            if change["version"] not in APIS:
                raise ValueError("there are {}".format(", ".join(APIS)))
            self.version = change["version"]
            self.sessions, self.told = set(), {}
        if "open" in change:
            self.open = str(change["open"]).lower() in ("1", "true")
        if str(change.get("signed_out", "")).lower() in ("1", "true") or self.starting:
            self.sessions = set()
        for k in self.prefs:
            if k in change:
                self.prefs[k] = change[k]
        for name, folder in change.get("categories", {}).items():
            self.categories[name] = folder

    def about(self):
        return dict(super().about(), version=self.version, open=self.open, settings=self.prefs, categories=self.categories, tags=self.tags)
