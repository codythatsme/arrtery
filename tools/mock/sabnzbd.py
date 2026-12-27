"""A mock SABnzbd 5, after https://sabnzbd.org/wiki/configuration/5.3/api.

It really does keep a queue, take its time by the mock server's clock and leave files in a folder. Its habits:

* Numbers in the queue are strings ("mb": "1277.65"); in the history `bytes` is a number.
* When the last byte is in, a job leaves the queue. It turns up in the history a moment later (`gap`), and in
  between it is in neither.
* In the history it is Queued, then Verifying, Repairing, Extracting, Moving, and only then Completed or Failed.
* While unpacking, the folder is called _UNPACK_<name>; a failed one is called _FAILED_<name>.
* A second job of the same name gets a folder with ".1" on the end.
* Deleting a finished job from the history leaves its files. Deleting really means "to the archive".
* A wrong key is 403 with a line of plain text, not JSON.
* When the disk is full it pauses itself, and stays paused when there is room again unless "Auto resume" is on.
* It tries every password it was given: beside the NZB, and in as many <meta type="password"> as its head has.
* A category whose folder ends in * gives its jobs no folder of their own.
* A script may call a finished job a failure. Its files are in their place all the same.
"""
import html
import os
import random
import re
import shutil

from . import video
from .serve import Reply, as_json, as_xml, element

KEY, NZB_KEY = "mock-sabnzbd-key", "mock-sabnzbd-nzb-key"
VERSION = "5.2.0"
MB = 1048576
PRIORITIES = {2: "Force", 1: "High", 0: "Normal", -1: "Low", -2: "Paused"}
PHASES = [("Queued", 0.5), ("Verifying", 1.0), ("Extracting", 1.5), ("Moving", 0.5)]


# What each question may say, as far as this mock server knows what it means. Everything else is a gap in the mock server.
ALWAYS = {"mode", "name", "value", "apikey", "output"}
LISTS = {"start", "limit", "search", "cat", "category", "nzo_ids"}
ADDS = {"nzbname", "password", "cat", "priority", "pp", "script"}
UNDERSTOOD = {
    ("queue", ""): LISTS, ("queue", "delete"): {"del_files"}, ("queue", "purge"): {"search", "del_files"}, ("queue", "priority"): {"value2"}, ("queue", "rename"): {"value2", "value3"},
    ("history", ""): LISTS | {"failed_only", "status", "archive", "last_history_update"}, ("history", "delete"): {"search", "archive", "del_files"},
    "addfile": ADDS, "addurl": ADDS, "switch": {"value2"}, "change_cat": {"value2"}, "retry": {"password"}, "fullstatus": LISTS | {"skip_dashboard"}, "status": LISTS | {"skip_dashboard"},
    "get_config": {"section", "keyword"}, "set_config": {"section", "keyword", "dir", "pp", "script", "priority", "newzbin", "order"}, "translate": set(), "cancel_pp": set(),
}


class Job:
    def __init__(self, ident, name, nzb_name, post, cat, priority, password, pp, script, added):
        self.id, self.name, self.nzb_name, self.post, self.cat = ident, name, nzb_name, post, cat
        self.priority, self.password, self.pp, self.script, self.added = priority, password, pp, script, added
        self.bytes = self.left = post.bytes if post else 0
        self.paused, self.labels, self.grabbing = priority == -2, [], None
        self.status = "Queued"
        # After the queue:
        self.left_queue = None
        self.phase, self.failed, self.storage, self.completed = None, "", "", None
        self.archived, self.took = False, 0
        self.words = []         # passwords from the head of the NZB


class Sabnzbd:
    def __init__(self, mock):
        self.mock = mock
        self.queue, self.history = [], []       # history: newest first, including what is still being unpacked
        self.paused, self.full = False, False
        self.seconds = 20.0                     # how long a post takes to download, whatever its size
        self.gap = 1.5
        self.at = mock.now()                   # how far the simulation has got
        self.changed = 1
        self.warnings = []
        self.luck = random.Random("sabnzbd")
        self.complete = os.path.join(mock.home, "downloads", "complete")
        self.incomplete = os.path.join(mock.home, "downloads", "incomplete")
        self.complete_as = None                 # what it calls that folder, when it runs in a container
        self.categories = {"*": "", "movies": "movies", "tv": "tv"}
        self.sorters = []                       # [{name, is_active, sort_cats}]
        self.script_fails = self.locked = False
        self.sentences = {}                     # what `translate` answers, when it does not speak English
        self.misc = {"language": "en", "fulldisk_autoresume": 0, "history_retention_option": "all", "history_retention_number": 1, "pause_on_pwrar": 1, "no_dupes": 0, "no_smart_dupes": 0, "enable_tv_sorting": 0, "auto_sort": "", "pre_check": 0,
                     "fail_hopeless_jobs": 1, "action_on_unwanted_extensions": 0, "deobfuscate_final_filenames": 1,
                     "propagation_delay": 0, "top_only": 0, "direct_unpack": 0, "bandwidth_max": ""}
        for d in (self.complete, self.incomplete):
            os.makedirs(d, exist_ok=True)

    # The simulation ---------------------------------------------------------------------------------------

    def tick(self):
        now = self.mock.now()
        if now < self.at:           # somebody turned the clock back
            self.at = now
        for j in self.queue:
            if j.grabbing is not None and now >= j.grabbing:
                j.grabbing = None
        while self.at < now:
            job = next((j for j in self.queue if self.runs(j)), None)
            if job is None:
                self.at = now
                break
            stop, why = self.obstacle(job)
            speed = job.bytes / (self.seconds * (30 if job.post.trouble == "slow" else 1))
            need = max(0.0, (job.left - stop) / speed)
            if self.at + need > now:
                job.left -= (now - self.at) * speed
                job.took += now - self.at
                self.at = now
                break
            self.at += need
            job.took += need
            job.left = stop
            if why == "locked":
                job.paused, job.labels = True, ["ENCRYPTED"]
            else:
                self.leave(job, self.at, why)
        for job in self.history:
            if job.completed is None:
                self.process(job, now)

    def clock_set(self, by):
        """Somebody set the clock, and no time has passed."""
        self.at += by
        for j in self.history:
            j.left_queue += by

    def runs(self, j):
        if j.paused or j.grabbing is not None or self.full:
            return False
        return j.priority == 2 or not self.paused

    def obstacle(self, job):
        """How many bytes will be left when something happens to this job, and what."""
        trouble = job.post.trouble
        if trouble == "dead":
            return int(job.bytes * 0.65), "Aborted, cannot be completed - https://sabnzbd.org/not-complete"
        if (trouble == "locked" or job.post.password) and not self.opens(job):
            if self.misc["pause_on_pwrar"] == 1 and not job.labels:
                return int(job.bytes * 0.95), "locked"
            if self.misc["pause_on_pwrar"] == 2:
                return int(job.bytes * 0.95), "Aborted, encryption detected"
        return 0, ""

    def opens(self, job):
        return bool(job.post.password) and job.post.password in [job.password] + job.words

    def leave(self, job, at, failed=""):
        self.queue.remove(job)
        job.left_queue, job.failed, job.labels = at, failed, []
        self.history.insert(0, job)
        self.changed += 1

    def process(self, job, now):
        since = now - job.left_queue - self.gap
        if since < 0:
            return
        if job.failed and job.phase is None:        # gave up while downloading: straight to Failed
            return self.end(job, job.left_queue + self.gap, "_FAILED_")
        if self.full:                               # nothing can be unpacked. It waits where it is.
            job.left_queue += max(0, since - sum(t for _, t in PHASES[:2]))
            job.phase = "Verifying"
            return
        phases = list(PHASES)
        if job.post.trouble == "damaged":
            phases = [("Queued", 0.5), ("Verifying", 1.0), ("Repairing", 4.0)]
        for name, t in phases:
            if since < t:
                if name != job.phase:
                    job.phase, self.changed = name, self.changed + 1
                if name in ("Extracting", "Moving"):
                    self.unpack(job)
                return
            since -= t
        at = job.left_queue + self.gap + sum(t for _, t in phases)
        if job.post.trouble == "damaged":
            job.failed = "Repair failed, not enough repair blocks (212 short)"
        elif (job.post.trouble == "locked" or job.post.password) and not self.opens(job):
            job.failed = "Unpacking failed, archive requires a password"
        if job.failed:
            return self.end(job, at, "_FAILED_")
        self.unpack(job)
        self.end(job, at, "")
        if self.script_fails:
            job.phase, job.failed = "Failed", "Script exit code is 1"

    def folder(self, job, prefix=""):
        return os.path.join(self.complete, self.categories.get(job.cat, "").rstrip("*"), prefix + job.name)

    def unpack(self, job):
        there = self.folder(job, "_UNPACK_")
        if os.path.isdir(there):
            return
        sizes = job.post.sizes()
        for name, data in job.post.files():
            at = os.path.join(there, name)
            os.makedirs(os.path.dirname(at), exist_ok=True)
            with open(at, "wb") as f:
                f.write(data)
            video.grow(at, sizes.get(name, 0))

    def end(self, job, at, prefix):
        there, final = self.folder(job, "_UNPACK_"), self.folder(job, prefix)
        n, plain = 1, final
        while os.path.exists(final):
            final, n = "{}.{}".format(plain, n), n + 1
        if job.failed:
            os.makedirs(final)
            with open(os.path.join(final, "leftover.part01.rar"), "wb") as f:
                f.write(b"not much of a file\n")
        else:
            os.replace(there, final)
            if self.misc["deobfuscate_final_filenames"]:
                videos = [f for f in os.listdir(final) if re.fullmatch(r"[0-9a-f]{32}\.mkv", f)]
                if len(videos) == 1:
                    os.replace(os.path.join(final, videos[0]), os.path.join(final, job.name + ".mkv"))
            if self.categories.get(job.cat, "").endswith("*"):
                shared = os.path.dirname(final)
                for f in os.listdir(final):
                    os.replace(os.path.join(final, f), os.path.join(shared, f))
                os.rmdir(final)
                final = shared
        job.storage, job.completed, job.phase = final, at, "Failed" if job.failed else "Completed"
        self.changed += 1

    # The API ------------------------------------------------------------------------------------------------

    def answer(self, r, refuse):
        if r.path.rstrip("/") not in ("/api", "/sabnzbd/api"):
            return None
        mode = r.arg("mode", "")
        out = self.reply(r, mode, refuse)
        if isinstance(out, dict) and r.arg("output") == "xml":
            key, value = next(iter(out.items()))
            return as_xml(element(key, value if isinstance(value, dict) else {"value": value}))
        return as_json(out) if isinstance(out, dict) else out

    def reply(self, r, mode, refuse):
        if mode == "version":
            return {"version": VERSION}
        if mode == "auth":
            return {"auth": "apikey"}
        key = r.arg("apikey")
        if not key:
            return Reply(403, "API Key Required")
        if refuse or (key != KEY and not (key == NZB_KEY and mode in ("addurl", "addfile", "addlocalfile"))):
            return Reply(403, "API Key Incorrect")
        name, value = r.arg("name", ""), r.arg("value", "")
        # A real one passes over what it does not know. Here it would hide that this mock server lacks something.
        strange = sorted({k for k, _ in r.query + r.form()[0]} - ALWAYS - UNDERSTOOD.get((mode, name), UNDERSTOOD.get(mode, set())))
        if strange:
            return {"status": False, "error": "not implemented in this mock server: {}".format(", ".join(strange))}
        words = (r.arg("search") or "").lower()
        which = [v for v in value.split(",") if v]
        if mode == "queue":
            if name == "delete":
                gone = [j for j in self.queue if value == "all" or j.id in which]
                self.queue = [j for j in self.queue if j not in gone]
                return {"status": bool(gone), "nzo_ids": [j.id for j in gone]}
            if name == "purge":
                gone = [j for j in self.queue if words in j.name.lower()]
                self.queue = [j for j in self.queue if j not in gone]
                return {"status": True, "nzo_ids": [j.id for j in gone]}
            if name in ("pause", "resume"):
                hit = [j for j in self.queue if j.id in which]
                for j in hit:
                    j.paused = name == "pause"
                return {"status": bool(hit), "nzo_ids": [j.id for j in hit]}
            if name == "priority":
                hit = [j for j in self.queue if j.id in which]
                for j in hit:
                    j.priority = self.priority(r.arg("value2"))
                    self.queue.remove(j)
                    self.place(j)
                return {"position": self.queue.index(hit[0]) if hit else -1}
            if name == "rename":
                hit = [j for j in self.queue if j.id == value]
                for j in hit:
                    j.name, j.password = self.named(r.arg("value2") or j.name, r.arg("value3") or j.password)
                return {"status": bool(hit)}
            if name:
                return {"status": False, "error": "not implemented"}
            return {"queue": self.show_queue(r)}
        if mode == "history":
            if name == "delete":
                def goes(j):
                    kind = value == "all" or (value == "failed" and j.failed) or (value == "completed" and not j.failed)
                    return j.completed is not None and (j.id in which or (kind and words in j.name.lower()))
                gone = [j for j in self.history if goes(j)]
                for j in gone:
                    if j.failed and r.arg("del_files") == "1":
                        shutil.rmtree(j.storage, ignore_errors=True)
                    j.archived = True
                if r.arg("archive", "1") == "0":
                    self.history = [j for j in self.history if j not in gone]
                self.changed += 1
                return {"status": True}
            if name:
                return {"status": False, "error": "not implemented"}
            return self.show_history(r)
        if mode in ("addfile", "addurl"):
            return self.add_file(r) if mode == "addfile" else self.add_url(r)
        if mode in ("pause", "resume"):
            self.paused = mode == "pause"
            if mode == "resume" and self.full:
                self.paused = True      # it notices again at once
            return {"status": True}
        if mode == "switch":
            a = next((j for j in self.queue if j.id == value), None)
            to = r.arg("value2", "0")
            if not a:
                return {"result": {"position": -1, "priority": 0}}
            rest = [j for j in self.queue if j is not a]
            at = int(to) if to.isdigit() else next((i for i, j in enumerate(rest) if j.id == to), 0)
            rest.insert(at, a)
            self.queue = rest
            return {"result": {"position": rest.index(a), "priority": a.priority}}
        if mode == "change_cat":
            hit = [j for j in self.queue if j.id in which]
            for j in hit:
                j.cat = r.arg("value2") if r.arg("value2") in self.categories else "*"
            return {"status": bool(hit)}
        if mode == "retry":
            job = next((j for j in self.history if j.id == value and j.failed), None)
            if not job:
                return {"status": False}
            self.history.remove(job)
            shutil.rmtree(job.storage, ignore_errors=True)
            job.password = r.arg("password") or job.password
            job.left, job.left_queue, job.phase, job.failed, job.storage, job.completed = job.bytes, None, None, "", "", None
            job.archived = False
            self.place(job)
            return {"status": True, "nzo_id": job.id}
        if mode in ("fullstatus", "status"):
            return {"status": self.show_status(r)}
        if mode == "get_cats":
            return {"categories": list(self.categories)}
        if mode == "get_scripts":
            return {"scripts": ["None"]}
        if mode == "get_config":
            return {"config": self.show_config(r)}
        if mode == "set_config":
            if self.locked:
                return {"status": False, "error": "Configuration locked"}
            if r.arg("section") == "categories" and name:
                self.categories[name] = r.arg("dir", self.categories.get(name, ""))
                return {"config": {"categories": [c for c in self.show_config(r)["categories"] if c["name"] == name]}}
            if r.arg("section") == "misc" and r.arg("keyword") in self.misc:
                self.misc[r.arg("keyword")] = value
                return {"config": {"misc": {r.arg("keyword"): value}}}
            return {"status": False, "error": "not implemented"}
        if mode == "translate":
            return {"value": self.sentences.get(value, value)}
        if mode == "cancel_pp":
            hit = [j for j in self.history if j.id in which and j.completed is None]
            for j in hit:
                j.failed, j.left_queue = "Post-processing was aborted", min(j.left_queue, self.mock.now() - self.gap)
                self.end(j, self.mock.now(), "_FAILED_")
            return {"status": True, "nzo_ids": which} if hit else {"status": False, "error": "item does not exist"}
        if mode == "warnings":
            if name == "clear":
                self.warnings = []
                return {"status": True}
            return {"warnings": self.warnings}
        if mode == "get_files":
            job = next((j for j in self.queue if j.id == value), None)
            return {"files": [] if not job else [{"status": "finished" if job.left == 0 else "active", "mbleft": mb(job.left), "mb": mb(job.bytes),
                    "age": "1d", "bytes": "{:.2f}".format(job.bytes), "filename": job.nzb_name + ".part01.rar", "nzf_id": "SABnzbd_nzf_" + job.id[-8:]}]}
        if mode == "server_stats":
            done = sum(j.bytes for j in self.history)
            return {"day": done, "week": done, "month": done, "total": done, "servers": {}}
        return {"status": False, "error": "not implemented"}

    # Adding ---------------------------------------------------------------------------------------------------

    def priority(self, text):
        try:
            n = int(text)
        except (TypeError, ValueError):
            n = -100
        return n if n in PRIORITIES else 0

    def named(self, name, password=""):
        """"Name{{secret}}" carries a password. Characters no file system likes are replaced."""
        m = re.fullmatch(r"(.*?)\{\{(.*)\}\}", name)
        if m:
            name, password = m.group(1), password or m.group(2)
        name = re.sub(r"\.nzb$", "", name, flags=re.I)
        return re.sub(r'[\\/<>?*|":\x00-\x1f]', "_", name).strip(" .") or "unknown", password

    def place(self, job):
        """Behind everything as urgent, before everything less so."""
        at = next((i for i, j in enumerate(self.queue) if j.priority < job.priority), len(self.queue))
        self.queue.insert(at, job)

    def new(self, r, nzb_name, post, password):
        ident = "SABnzbd_nzo_" + "".join(self.luck.choice("abcdefghijklmnopqrstuvwxyz0123456789_") for _ in range(8))
        name, secret = self.named(r.arg("nzbname") or nzb_name, r.arg("password") or "")
        cat = r.arg("cat") or "*"
        job = Job(ident, name, nzb_name, post, cat if cat in self.categories else "*", self.priority(r.arg("priority")), secret or password,
                  r.arg("pp") or "-1", "None", self.mock.now())
        if post and any(j.post is post for j in self.queue + self.history if not j.failed):
            if self.misc["no_dupes"] == 1:
                return None
            if self.misc["no_dupes"] == 2:
                job.paused, job.labels = True, ["DUPLICATE"]
        self.place(job)
        return job

    def add_file(self, r):
        files = r.form()[1]
        got = files.get("name") or files.get("nzbfile")
        if not got:
            return {"status": False, "error": "expects one parameter"}
        post, words = self.read(got[1])
        if not post:
            return {"status": False, "nzo_ids": []}
        job = self.new(r, re.sub(r"\.nzb$", "", os.path.basename(got[0]), flags=re.I), post, words[0] if words else "")
        if job:
            job.words = words
        return {"status": bool(job), "nzo_ids": [job.id] if job else []}

    def add_url(self, r):
        """It answers at once and fetches afterwards, so a bad address only shows up later, as a failed job."""
        url = r.arg("name", "")
        if not url.startswith("http"):
            return {"status": False, "nzo_ids": []}
        post = self.mock.post_at(url)
        job = self.new(r, post.name if post else url, post, "")
        if not job:
            return {"status": True, "nzo_ids": []}
        job.grabbing = self.mock.now() + 1.0
        if not post:
            job.failed = "URL Fetching failed; Server name does not resolve"
            self.queue.remove(job)
            job.left_queue = self.mock.now()
            self.history.insert(0, job)
        return {"status": True, "nzo_ids": [job.id]}

    def read(self, nzb):
        """Which post an NZB describes: the message ids say so."""
        text = nzb.decode("utf-8", "replace")
        m = re.search(r">([0-9a-f]{20})\.01\.1@mock\.example<", text)
        words = [html.unescape(w) for w in re.findall(r'<meta type="password">([^<]*)</meta>', text)]
        return (self.mock.post(m.group(1)) if m else None), words

    # Showing ----------------------------------------------------------------------------------------------------

    def rate(self):
        job = next((j for j in self.queue if self.runs(j)), None)
        return job.bytes / (self.seconds * (30 if job.post.trouble == "slow" else 1)) if job else 0.0

    def show_queue(self, r):
        now, speed = self.mock.now(), self.rate()
        jobs = list(self.queue)
        if r.arg("search"):
            jobs = [j for j in jobs if r.arg("search").lower() in j.name.lower()]
        for name in ("cat", "category"):
            if r.arg(name):
                jobs = [j for j in jobs if j.cat in r.arg(name).split(",")]
        if r.arg("nzo_ids"):
            jobs = [j for j in jobs if j.id in r.arg("nzo_ids").split(",")]
        start, limit = r.number("start"), r.number("limit")
        shown = jobs[start:start + limit] if limit else jobs[start:]
        slots, before, running = [], 0, next((j for j in self.queue if self.runs(j)), None)
        for j in self.queue:
            before += j.left
            if j not in shown:
                continue
            status = "Grabbing" if j.grabbing is not None else "Paused" if j.paused else "Downloading" if j is running else "Queued"
            slots.append({
                "status": status, "index": self.queue.index(j), "password": j.password, "avg_age": age(now - j.post.posted) if j.post else "-", "time_added": int(j.added),
                "script": j.script, "direct_unpack": None, "mb": mb(j.bytes), "mbleft": mb(j.left), "mbmissing": mb(j.bytes * 0.3) if j.post and j.post.trouble == "dead" and j.left < j.bytes else "0.0",
                "size": size(j.bytes), "sizeleft": size(j.left),
                "filename": j.name if j.grabbing is None else "Trying to fetch NZB from {}".format(j.nzb_name), "labels": j.labels,
                "priority": PRIORITIES[j.priority], "cat": j.cat, "timeleft": clock(before / speed) if speed and not j.paused else "0:00:00",
                "percentage": str(int(100 * (j.bytes - j.left) / j.bytes + 1e-6)) if j.bytes else "0", "nzo_id": j.id, "unpackopts": "3"})
        total, left = sum(j.bytes for j in self.queue), sum(j.left for j in self.queue)
        free = 0.0 if self.full else 431.77
        return {"version": VERSION, "paused": self.paused, "pause_int": "0", "paused_all": False, "diskspace1": "{:.2f}".format(free), "diskspace2": "{:.2f}".format(free),
                "diskspace1_norm": "{:.1f} G".format(free), "diskspace2_norm": "{:.1f} G".format(free), "diskspacetotal1": "931.51", "diskspacetotal2": "931.51",
                "speedlimit": "100", "speedlimit_abs": "", "have_warnings": str(len(self.warnings)), "finishaction": None, "quota": "0 ", "have_quota": False, "left_quota": "0 ",
                "cache_art": "0", "cache_size": "0 B", "kbpersec": "{:.2f}".format(speed / 1024), "speed": size(speed).replace("B", "").strip() if speed else "0 ",
                "mbleft": mb(left), "mb": mb(total), "sizeleft": size(left), "size": size(total), "noofslots_total": len(self.queue), "noofslots": len(jobs), "start": start, "limit": limit,
                "finish": len(shown), "status": "Paused" if self.paused else "Downloading" if running else "Idle", "timeleft": clock(left / speed) if speed else "0:00:00", "slots": slots}

    def show_history(self, r):
        now = self.mock.now()
        if r.arg("last_history_update") == str(self.changed):
            return {"history": False}
        seen = [j for j in self.history if now >= j.left_queue + self.gap and j.archived == (r.arg("archive") == "1" and not r.arg("name"))]
        if r.arg("search"):
            seen = [j for j in seen if r.arg("search").lower() in j.name.lower()]
        for name in ("cat", "category"):
            if r.arg(name):
                seen = [j for j in seen if j.cat in r.arg(name).split(",")]
        if r.arg("nzo_ids"):
            seen = [j for j in seen if j.id in r.arg("nzo_ids").split(",")]
        if r.arg("failed_only") == "1":
            seen = [j for j in seen if j.phase == "Failed"]
        if r.arg("status"):
            seen = [j for j in seen if j.phase in r.arg("status").split(",")]
        start, limit = r.number("start"), r.number("limit")
        shown = seen[start:start + limit] if limit else seen[start:]
        slots = [{
            "action_line": "Unpacking: {}".format(j.name) if j.phase == "Extracting" else "", "duplicate_key": "", "fail_message": j.failed if j.phase == "Failed" else "",
            "loaded": j.completed is None, "size": size(j.bytes), "category": j.cat, "pp": "D", "retry": bool(j.failed and j.completed), "script": "None",
            "nzb_name": j.nzb_name + ".nzb", "download_time": int(j.took), "storage": self.theirs(j.storage) if j.storage and not (j.failed and j.completed is None) else "",
            "status": j.phase or "Queued", "script_line": "", "completed": int(j.completed or now), "time_added": int(j.added), "nzo_id": j.id,
            "downloaded": int(j.bytes - j.left), "report": "", "password": j.password, "path": self.theirs(os.path.join(self.incomplete, j.name)),
            "postproc_time": int(j.completed - j.left_queue) if j.completed else 0, "name": j.name, "url": j.nzb_name + ".nzb", "md5sum": j.post.id if j.post else "",
            "archive": j.archived, "bytes": j.bytes, "url_info": "",
            "stage_log": [{"name": "Source", "actions": [j.nzb_name + ".nzb"]}] + ([{"name": "Unpack", "actions": [j.failed or "Unpacked {} files/folders in 1 second".format(len(j.post.files()))]}] if j.completed and j.post else [])}
            for j in shown]
        done = sum(j.bytes for j in self.history if j.completed)
        return {"history": {"noofslots": len(seen), "ppslots": sum(j.completed is None for j in self.history), "day_size": size(done), "week_size": size(done), "month_size": size(done),
                            "total_size": size(done), "last_history_update": self.changed, "version": VERSION, "slots": slots}}

    def show_status(self, r):
        out = self.show_queue(r)
        out.update({"localipv4": "192.0.2.10", "publicipv4": None if r.arg("skip_dashboard") == "1" else "198.51.100.10", "ipv6": None, "dnslookup": "OK",
                    "folders": [], "pystone": 90000, "loadavg": "0.42 | 0.40 | 0.38", "downloaddir": self.theirs(self.incomplete), "downloaddirspeed": 0,
                    "completedir": self.theirs(self.complete), "completedirspeed": 0, "loglevel": "1", "logfile": "/config/logs/sabnzbd.log", "configfn": "/config/sabnzbd.ini",
                    "windows": False, "macos": False, "uptime": "3h", "color_scheme": "Auto", "webdir": "", "active_lang": "en", "power_options": False, "pp_pause_event": False,
                    "pid": 1, "weblogfile": None, "new_release": False, "new_rel_url": None, "warnings": self.warnings,
                    "servers": [{"servername": "News One", "servertotalconn": 20, "serverssl": 1, "serveractiveconn": 20 if self.rate() else 0, "serveroptional": 0, "serveractive": True,
                                 "servererror": "", "serverpriority": 0, "serverbps": size(self.rate()), "serverconnections": []}]})
        return out

    def show_config(self, r):
        misc = dict(self.misc, download_dir=self.theirs(self.incomplete), complete_dir=self.theirs(self.complete), api_key="*" * 10, nzb_key="*" * 10, host="127.0.0.1", port="8080")
        cats = [{"name": n, "order": i, "pp": "3" if n == "*" else "", "script": "None" if n == "*" else "Default", "dir": d, "newzbin": "", "priority": 0 if n == "*" else -100}
                for i, (n, d) in enumerate(self.categories.items())]
        everything = {"misc": misc, "categories": cats, "sorters": self.sorters, "servers": [{"name": "News One", "displayname": "News One", "host": "news.example", "port": 563, "connections": 20, "ssl": 1, "enable": 1,
                                                                    "username": "someone", "password": "*" * 10, "retention": 0, "priority": 0}]}
        section, keyword = r.arg("section"), r.arg("keyword")
        if not section:
            return everything
        part = everything.get(section, {})
        if keyword:
            part = {keyword: part.get(keyword)} if isinstance(part, dict) else [x for x in part if x["name"] == keyword]
        return {section: part}

    def theirs(self, path):
        """The path as it sees it from inside its container."""
        top = os.path.join(self.mock.home, "downloads")
        return self.complete_as.rstrip("/") + path[len(top):] if self.complete_as and path.startswith(top) else path

    # For whoever runs the mock server --------------------------------------------------------------------------------

    def set(self, change):
        if "full" in change:
            self.full = bool(change["full"])
            if not self.full and self.misc["fulldisk_autoresume"]:
                self.paused = False
            if self.full:
                self.paused = True
                self.warnings.append({"type": "ERROR", "text": "Disk full! Forcing Pause", "time": int(self.mock.now()), "origin": "sabnzbd"})
        if "paused" in change:
            self.paused = bool(change["paused"])
        if change.get("forget"):
            # As when its own folder was lost, or put back to an older day: it is well, and knows of nothing. What it had
            # finished stays where it is.
            self.queue, self.history = [], []
            self.changed += 1
        for k in ("seconds", "gap"):
            if k in change:
                setattr(self, k, float(change[k]))
        for k in ("script_fails", "locked"):
            if k in change:
                setattr(self, k, str(change[k]).lower() in ("1", "true"))
        for k in ("sorters", "sentences"):
            if k in change:
                setattr(self, k, change[k])
        if "downloads_as" in change:
            self.complete_as = change["downloads_as"]
        for k in self.misc:
            if k in change:
                self.misc[k] = change[k]
        for name in change.get("remove_categories", []):
            self.categories.pop(name, None)
        for name, folder in change.get("categories", {}).items():
            self.categories[name] = folder

    def about(self):
        return {"paused": self.paused, "full": self.full, "seconds": self.seconds, "gap": self.gap, "folder": self.complete, "downloads_as": self.complete_as,
                "queue": [{"id": j.id, "name": j.name, "left": int(j.left), "bytes": j.bytes, "paused": j.paused, "post": j.post.id if j.post else None} for j in self.queue],
                "history": [{"id": j.id, "name": j.name, "status": j.phase, "said": j.failed, "folder": j.storage, "post": j.post.id if j.post else None} for j in self.history],
                "settings": self.misc}


def mb(n):
    return "{:.2f}".format(n / MB)


def size(n):
    for unit in ("B", "KB", "MB", "GB", "TB"):
        if n < 1024 or unit == "TB":
            return "{:.1f} {}".format(n, unit) if unit != "B" else "{} B".format(int(n))
        n /= 1024


def clock(seconds):
    s = int(seconds)
    return "{}:{:02d}:{:02d}".format(s // 3600, s // 60 % 60, s % 60)


def age(seconds):
    return "{}d".format(int(seconds // 86400)) if seconds >= 86400 else "{}h".format(int(seconds // 3600)) if seconds >= 3600 else "{}m".format(max(1, int(seconds // 60)))
