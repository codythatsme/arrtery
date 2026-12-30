#!/usr/bin/env python3
"""Serve the browser app with a mock server behind it that answers from contract/.

    ui/serve.py [--port N] [--web DIR] [--fresh] [--cut]        ./dev look builds the app and runs this

For looking at the app without the real server. It remembers just enough to walk through setup: --fresh
starts before there is an owner, and after setup the first day passes in half a minute. A password or key that says "wrong" is refused. --cut breaks the line in
the middle of the app the first time, as a busy machine or a bad network does. It only answers this machine. `POST /dev/changed` with a list of names sends that event; `POST /dev/drop` cuts every event line.
"""
import argparse
import datetime
import hashlib
import http.server
import json
import mimetypes
import os
import pathlib
import queue
import re
import socketserver
import sys
import threading
import time
import traceback
import urllib.parse

REPO = pathlib.Path(__file__).resolve().parent.parent
CONTRACT = REPO / "contract"
LOCK = threading.Lock()


# The moment the examples are about, and how long ago that was. The app goes by the real clock, so they move along.
SINCE = int(time.time()) - 1798141200
MOMENTS = {"at", "until", "next_try", "since", "added", "made", "used", "posted", "began", "ended", "last", "looked", "next"}
DAYS = {"day", "airs", "out", "from"}


def moved(value, key=""):
    if isinstance(value, dict):
        return {k: moved(v, k) for k, v in value.items()}
    if isinstance(value, list):
        return [moved(v, key) for v in value]
    if key in MOMENTS and isinstance(value, int) and not isinstance(value, bool):      # a show has `ended`, too
        return value + SINCE
    if key in DAYS and isinstance(value, str):
        return str(datetime.date.fromisoformat(value) + datetime.timedelta(days=round(SINCE / 86400)))
    return value


def example(name):
    return moved(json.loads((CONTRACT / name).read_text()))


class MockServer:
    """What the mock server knows."""

    def __init__(self, fresh):
        self.setup = "owner" if fresh else "done"
        self.signed_in = not fresh
        self.checked = {}
        self.connected = [] if fresh else example("connections.json")["connections"]
        self.folders = example("folders.empty.json" if fresh else "folders.json")
        self.made = {}      # folders that somebody made here, by the one they are in
        self.requests = example("requests.json")["requests"]
        self.naming = example("naming.json")
        self.quality = example("quality.json")
        self.languages = dict(example("languages.json"), subtitles=["en"]) if fresh else example("languages.json")
        self.advanced = example("advanced.json")
        self.cleanup = example("cleanup.json")
        self.backups = example("backups.none.json" if fresh else "backups.json")
        self.updates = example("updates.json")
        self.people = example("requesters.json")["requesters"]
        self.keys = example("keys.json")["keys"]
        self.blocks = example("blocklist.json")["blocks"]
        self.downloads = example("downloads.json")
        self.untracked_downloads = example("untracked-downloads.json")["untracked_downloads"]
        self.suggestions = example("suggestions.json")["suggestions"]
        self.questions = [] if fresh else example("questions.json")["questions"]
        self.cards = example("titles.json")
        self.monitoring = {}
        self.tags = {t["id"]: t["name"] for t in example("tags.json")["tags"]}
        self.next_tag = max(self.tags, default=0) + 1
        self.assigned = {p["id"]: {t["id"] for t in p["tags"]} for p in (example("title.json"), example("title.film.json"))}
        self.unclear = [] if not fresh else example("recognition.first.json")["unclear"]
        self.day_one = None
        self.dry = example("dry-run.json")
        self.address = example("address.json")
        self.theme = example("theme.json")
        self.imports = {}
        self.knocks = 0
        self.sure = False
        self.settled = set()                    # the videos of which somebody said what they are
        self.asked = []
        self.ears = []

    def tell(self, *what):
        for ear in list(self.ears):
            ear.put(json.dumps({"what": what}))

    def monitor(self, title, ask):
        mode = ask["monitor"]
        partial = "unit" in ask or "season" in ask
        if not partial:
            title["monitor"] = mode
        elif mode != "none" and title["monitor"] == "none":
            title["monitor"] = "some"
        for season in title["seasons"]:
            if "season" in ask and season["number"] != ask["season"]:
                continue
            for unit in season["units"]:
                if not unit["listed"] or "unit" in ask and unit["id"] != ask["unit"]:
                    continue
                upcoming = unit["status"] == "not_out"
                enabled = mode != "none" and (mode != "new" or upcoming)
                unit["monitored"] = enabled
                if not unit["file"] and not upcoming:
                    unit.update(status="wanted" if enabled else "unwanted", said=None, got=None, bytes=None)

    def tag_named(self, name):
        for number, label in self.tags.items():
            if label.lower() == name.lower():
                return number
        return None

    def add_tag(self, name):
        number = self.tag_named(name)
        if number is None:
            number = self.next_tag
            self.next_tag += 1
            self.tags[number] = name
        return number

    def connect(self, part, name, settings):
        item = next(p for p in example("parts.json")["parts"] if p["id"] == part)
        connection = dict(id=max([0] + [c["id"] for c in self.connected]) + 1, part=part, name=name or item["name"],
                          role=item["role"], settings=settings, problem=None, hints=[], found={}, list=None)
        self.connected.append(connection)
        return connection

    def begin_day_one(self):
        """Everything in the folders is recognised, a few more each second."""
        self.day_one = time.monotonic()

        def pass_by():
            while self.recognition()["busy"]:
                time.sleep(1)
                self.tell("recognition")
        threading.Thread(target=pass_by, daemon=True).start()

    def recognition(self):
        now = example("recognition.json")
        if self.day_one is not None:
            whole = example("recognition.first.json")
            part = min(1, (time.monotonic() - self.day_one) / 30)
            some = len(whole["fresh"]) * part
            now = dict(whole, first=part < 1, busy=part < 1, known=int(whole["of"] * part), left_s=int(30 * (1 - part)) if part < 1 else None,
                       fresh=whole["fresh"][len(whole["fresh"]) - int(some):])
        seasons = {d["season"]: len(d["videos"]) for d in self.still_unsure(example("title.unsure.json"))}
        episodes = [dict(e, videos=seasons[e["season"]]) for e in now["episodes"] if e["title"]["id"] == 24 and e["season"] in seasons]
        return dict(now, unclear=self.unclear, more=0, episodes=episodes, titles=len(self.unclear) + bool(episodes))

    def still_unsure(self, page):
        left = [dict(d, videos=[v for v in d["videos"] if v["name"] not in self.settled]) for d in page["unsure"]]
        return [d for d in left if d["videos"]]

    def health(self):
        kept = ("id", "part", "name", "role", "problem")
        roots = [{"id": k, "path": f["path"], "there": True, "free_bytes": f["free_bytes"], "problem": None} for k, f in self.folders.items() if f]
        return {"connections": [{k: c[k] for k in kept} for c in self.connected], "roots": roots, "backups": {k: self.backups[k] for k in ("last", "problem")}}

    def find(self, words, kind):
        """What there is by these words: the examples, and whatever else is in the library."""
        have = {c["title"]: c for c in self.cards["titles"]}
        out = []
        for f in example("find.json")["found"]:
            card = have.get(f["title"])
            out.append(dict(f, id=card["id"] if card else None, status=card["status"] if card else None))
        named = {f["title"] for f in out}
        out += [dict(kind=c["kind"], ids=[{"key": "tmdb", "value": str(c["id"])}], title=c["title"], year=c["year"], poster=c["poster"], about="", out=None, id=c["id"], status=c["status"]) for c in have.values() if c["title"] not in named]
        if words == "letters":
            # Titles in the letters of the world, to look at. Searching for "letters" shows them.
            rows = json.loads((REPO / "ui" / "letters.json").read_text())
            return [dict(row, ids=[{"key": "tmdb", "value": str(9900 + i)}], poster=None, about="", out=None, id=None, status=None) for i, row in enumerate(rows)]
        words = words.lower().split()
        return [f for f in out if kind in (None, f["kind"]) and all(w in f["title"].lower() for w in words)]


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    mock = None
    web = None
    scripts = []
    pages = []
    files = set()
    cut = False

    def log_message(self, *args):
        pass

    def send(self, status, body, kind="application/json", **headers):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        for key, value in headers.items():
            self.send_header(key.replace("_", "-"), value)
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def json(self, value, status=200):
        body = json.dumps(value).encode()
        self.send(status, body, Cache_Control="no-store", X_Arrtery_Revision=hashlib.sha256(body).hexdigest())

    def refuse(self, status, code, said, field=None):
        self.json({"error": {"code": code, "said": said, "field": field}}, status)

    def any(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        url = urllib.parse.urlsplit(self.path)
        if not url.path.startswith(("/api/", "/dev/")):
            return self.file(url.path)
        ask = json.loads(body) if body else {}
        bits = url.path.strip("/").split("/")
        if bits[0] == "dev":
            if bits[1] == "changed":
                self.mock.tell(*ask)
            elif bits[1] == "drop":
                for ear in list(self.mock.ears):
                    ear.put(None)
            return self.json(self.mock.asked)
        if bits[1] == "events":
            return self.events()
        if self.command != "GET" and self.headers.get("X-Arrtery") != "1":
            return self.refuse(403, "no_header", "Not from the app")
        with LOCK:
            self.mock.asked.append(f"{self.command} {self.path}")
            self.api(bits[1:], dict(urllib.parse.parse_qsl(url.query)), ask)

    do_GET = do_POST = do_PUT = do_DELETE = any

    def file(self, path):
        if self.command != "GET":
            return self.send(405, b"method not allowed", "text/plain")
        page = path == "/" or any(pattern.fullmatch(path) for pattern in self.pages)
        name = "index.html" if page else urllib.parse.unquote(path[1:])
        if name not in self.files:
            return self.send(404, b"not here", "text/plain")
        place = (self.web / name).resolve()
        if self.web not in place.parents or not place.is_file():
            return self.send(404, b"not here", "text/plain")
        kind = "application/manifest+json" if place.suffix == ".webmanifest" else mimetypes.guess_type(name)[0] or "application/octet-stream"
        headers = {"Vary": "Accept-Encoding"}
        for way, end in (("br", ".br"), ("gzip", ".gz")):
            small = place.with_name(place.name + end)
            if way in self.headers.get("Accept-Encoding", "") and small.exists():
                headers["Content_Encoding"], place = way, small
                break
        if name == "index.html":
            headers["Cache_Control"] = "no-cache"
            allowed = " ".join(f"'{s}'" for s in self.scripts)
            headers["Content_Security_Policy"] = (
                f"default-src 'self'; script-src 'self' {allowed}; style-src 'self' 'unsafe-inline'; "
                "img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
            )
        elif name in ("app.webmanifest", "licences.txt"):
            headers["Cache_Control"] = "no-cache"
        else:
            headers["Cache_Control"] = "public, max-age=31536000, immutable"
        if self.cut and name.endswith(".js"):
            type(self).cut = False
            body = place.read_bytes()
            self.send_response(200)
            for key, value in {"Content-Type": kind, "Content-Length": str(len(body)), **{k.replace("_", "-"): v for k, v in headers.items()}}.items():
                self.send_header(key, value)
            self.end_headers()
            self.wfile.write(body[:len(body) // 2])
            self.close_connection = True
            return None
        self.send(200, place.read_bytes(), kind, **headers)

    def events(self):
        ear = queue.Queue()
        self.mock.ears.append(ear)
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        self.close_connection = True
        try:
            self.wfile.write(b": hello\n\n")
            self.wfile.flush()
            while True:
                try:
                    said = ear.get(timeout=15)
                except queue.Empty:
                    self.wfile.write(b": still here\n\n")
                    self.wfile.flush()
                    continue
                if said is None:
                    return
                self.wfile.write(f"event: changed\ndata: {said}\n\n".encode())
                self.wfile.flush()
        except OSError:
            pass
        finally:
            self.mock.ears.remove(ear)

    def api(self, bits, query, ask):
        w, way = self.mock, self.command
        if bits == ["state"]:
            return self.json(dict(example("state.json" if w.signed_in else "state.signed_out.json"), setup=w.setup, dry_run=w.dry["only"] if w.signed_in else None))
        if bits == ["setup", "owner"]:
            if w.setup != "owner":
                return self.refuse(409, "owned", "Already set up")
            w.setup, w.signed_in = "folders", True
            return self.json({"name": ask["name"]})
        if bits == ["session"]:
            if way == "DELETE":
                w.signed_in = False
                return self.json({})
            if "wrong" in ask["password"]:
                return self.json(example("error.json"), 401)
            w.signed_in = True
            return self.json({"name": ask["name"]})
        if not w.signed_in:
            return self.refuse(401, "signed_out", "Not signed in")
        if bits == ["reviews"]:
            effects, changes, deferred, review = [], [], [], None
            op, data = ask["operation"], ask["input"] or {}
            if op == "PUT folders":
                for root, old in w.folders.items():
                    path = old and old["path"]
                    replaced = root in data.get("anew", [])
                    trust = root in data.get("sure", [])
                    if path != data[root]:
                        changes.append({"path": root, "before": path, "after": data[root]})
                    if replaced or trust or (old and path != data[root]):
                        effects.append({"kind": "change_folder", "root": root, "path": path, "videos": old and old["videos"],
                                        "replaced": replaced, "trust_type": trust})
                deferred.append("Check the disk, detected media type and write access when saving.")
            if op == "PUT cleanup" and data.get("reviewed"):
                effects.append({"kind": "cleanup", "root": data["root"], "recycle": data["recycle"], "purge": data["purge"], "days": data["days"]})
            if op == "DELETE tags/:id":
                tag = int(ask["target"])
                ids = [title for title, assigned in w.assigned.items() if tag in assigned]
                effects.append({"kind": "remove_tag", "id": tag, "name": w.tags[tag], "titles": len(ids), "affected_titles": ids})
                effects.append({"kind": "keep", "said": "Keep the titles and their media files."})
            if op == "PUT quality" and self.headers.get("X-Arrtery-Revision") != hashlib.sha256(json.dumps(w.quality).encode()).hexdigest():
                return self.refuse(409, "changed", "This changed while you were editing. Read it again before saving.")
            if op == "POST setup/step" and data.get("at") == "done" and w.setup != "done":
                changes.append({"path": "setup", "before": w.setup, "after": "done"})
                effects.append({"kind": "close_imports", "said": "Finishing setup permanently closes imports."})
            if op == "POST setup/import":
                for choice in data["choices"]:
                    app = choice["ticket"]
                    titles = [t for t in w.imports[app]["titles"] if t["root"] == choice["root"]]
                    effects.append(dict(kind="import", app=app, dry_run=True, titles=len(titles),
                                        local=choice["local"], root=choice["root"], blocks=choice["blocks"],
                                        naming=choice["naming"], history=choice["history"], links=choice["links"],
                                        paused_destinations=choice.get("notifications", []),
                                        missing_releases=sum(t["missing"] for t in titles if t["id"] in choice["missing"]),
                                        held=[t["id"] for t in titles if choice["quality"] and t["warnings"]
                                              and t["id"] not in choice["relaxed"]]))
                deferred.append("Check credentials, folder conflicts and local edits when applying. Dry run stays on.")
            if op == "PUT dry-run" and not data.get("only"):
                effects.append({"kind": "resume", "said": "File changes and downloads can start immediately."})
            if op == "PUT owner" or (op == "POST keys" and not data.get("read_only")) or effects:
                review = example("review.json")["review"]
            return self.json({"effects": effects, "review": review, "changes": changes, "deferred": deferred})
        if bits == ["dry-run"]:
            if way == "PUT":
                w.dry = example("dry-run.on.json" if ask["only"] else "dry-run.json")
            return self.json(w.dry)
        if bits == ["theme"]:
            if way == "PUT":
                if browser := ask.get("browser"):
                    w.theme["browsers"] = [b for b in w.theme["browsers"] if b["id"] != browser]
                    w.theme["browsers"].append(dict(id=browser, theme=None if ask["theme"] == "inherit" else ask["theme"]))
                else:
                    w.theme["theme"] = ask["theme"]
            return self.json(w.theme)
        if bits == ["address"]:
            if way == "PUT":
                w.address.update(ask)
            return self.json(w.address)
        if bits == ["setup", "import"]:
            action = ask["action"]
            page = example("import.json")
            if not ask.get("history") or ask.get("app") not in ("sonarr", "radarr"):
                page["history"] = None
            else:
                page["history"]["first"] += SINCE
            if action in ("find", "read"):
                ticket = ask["app"]
                if ticket == "radarr":
                    page["roots"] = ["/media/films"]
                    page["titles"][0].update(name="Paper Lanterns", root="/media/films", seasons=[], present=1,
                                             future=False, missing=0, upcoming=0)
                    page["blocks"][0]["release"] = "Paper.Lanterns.2024.1080p.WEB-GULL"
                    page["blocks"][1]["release"] = "Paper.Lanterns.2024.720p.WEB-SAIL"
                    page["naming"] = dict(films=dict(folder="tmdb", year=True, resolution=False, separator="dash"), series=None,
                                          included=["Film folders", "Film files"], notes=["Clean titles use arrtery’s punctuation rules."])
                if ticket == "prowlarr":
                    page.update(roots=[], titles=[], profiles=[], notifications=[], naming=None, retention=None,
                                omissions=[], links=[dict(part="newznab", name="Example Index", user="", category="",
                                                          address="https://index.example", needs_key=True)])
                if not ask.get("blocklist") or ticket == "prowlarr":
                    page.update(blocks=[], block_notice="")
                if action == "find":
                    page.update(addresses=["http://media.example"])
                w.imports[ticket] = dict(page, ticket=ticket)
                return self.json(dict(page, ticket=ticket, state="reading"))
            if action == "poll":
                if ask["ticket"] not in w.imports:
                    return self.refuse(400, "expired", "Reconnect the app and try again.")
                return self.json(w.imports[ask["ticket"]])
            if action == "discard":
                w.imports.pop(ask.get("ticket"), None)
                return self.json(dict(page, state="discarded"))
            for choice in ask["choices"]:
                preview = w.imports[choice["ticket"]]
                for selected in choice["links"]:
                    link = preview["links"][selected["index"]]
                    address = selected.get("address") or link["address"]
                    w.connect(link["part"], link["name"], {"address": address, "key": {"set": True}})
                if choice["naming"]:
                    proposal = preview["naming"]
                    for kind in ("series", "films"):
                        if proposal[kind]:
                            w.naming[kind] = proposal[kind]
            w.imports.clear()
            return self.json(dict(page, state="applied"))
        if bits == ["setup", "step"]:
            w.setup = ask["at"]
            if w.setup == "done":
                w.begin_day_one()
            return self.json({})
        if bits == ["owner"]:
            if way == "PUT" and "wrong" in ask["password"]:
                return self.refuse(422, "wrong_password", "Wrong current password", "password")
            if way == "PUT":
                w.keys = [] if ask.get("end_keys") else w.keys
                return self.json({"name": "Robin", "keys": len(w.keys)})
            return self.json({"name": "Robin"})
        if bits[0] == "keys":
            if way == "POST":
                w.keys.append({"id": len(w.keys) + 10, "name": ask["name"], "made": int(time.time()), "used": None, "read_only": bool(ask.get("read_only"))})
                return self.json(dict(example("key.json"), id=w.keys[-1]["id"], name=ask["name"]))
            if way == "DELETE":
                w.keys = [k for k in w.keys if str(k["id"]) != bits[1]]
                return self.json({})
            return self.json({"keys": w.keys})
        if bits == ["naming"]:
            if way == "PUT":
                w.naming = ask
            return self.json(w.naming)
        if bits == ["cleanup"]:
            if way == "PUT":
                for library in w.cleanup["libraries"]:
                    if library["root"] == ask["root"]:
                        library.update(recycle=ask["recycle"], purge=ask["purge"], days=ask["days"],
                                       revision=library["revision"] + 1, scheduled=0)
            return self.json(w.cleanup)
        if bits == ["advanced"]:
            if way == "PUT":
                w.advanced = ask
            return self.json(w.advanced)
        if bits == ["backups"]:
            if way == "PUT":
                w.backups.update(folder=ask["folder"] or "/config/backups", named=bool(ask["folder"]), keep=ask["keep"])
            if way == "POST":
                now = int(time.time())
                w.backups["backups"].insert(0, {"name": time.strftime("arrtery-%Y-%m-%d-%H%M%S.db"), "at": now, "bytes": 21430272})
                w.backups["last"] = now
            return self.json(w.backups)
        if bits == ["updates"]:
            if way == "PUT":
                w.updates = example("updates.newer.json") if ask["tell"] else example("updates.json")
            if way == "POST":
                w.updates = example("updates.downloading.json")
            return self.json(w.updates)
        if bits[0] == "requesters":
            if way == "PUT":
                if "same_as" in ask:
                    w.people = [p for p in w.people if str(p["id"]) != bits[1]]
                else:
                    next(p for p in w.people if str(p["id"]) == bits[1])["approve"] = ask["approve"]
                return self.json({})
            return self.json({"requesters": w.people})
        if bits == ["health"]:
            return self.json(w.health())
        if bits == ["recognition"] and way == "POST":
            return self.json({})
        if bits[0] == "recognition":
            if way == "POST":
                whole = [u["folder"] for u in w.unclear if str(u["id"]) == bits[1] and ask.get("folder")]
                w.unclear = [u for u in w.unclear if str(u["id"]) != bits[1] and u["folder"] not in whole]
                return self.json({})
            return self.json(w.recognition())
        if way == "POST" and bits[0] == "titles" and bits[2:] == ["not-it"]:
            page = example("title.film.json" if bits[1] == "14" else "title.json")
            w.unclear = [{"id": 90, "kind": page["kind"], "name": ask["path"].rsplit("/", 1)[-1], "path": ask["path"], "videos": next(f["videos"] for f in page["folders"] if f["path"] == ask["path"]), "files": [], "folder": None,
                          "said": "Marked as not {} ({})".format(page["title"], page["year"]), "guesses": w.find("moth", page["kind"])}]
            return self.json({"id": 90})
        if bits == ["find"]:
            return self.json({"looking": False, "found": w.find(query.get("words", ""), query.get("kind")), "problem": None})
        if bits[0] == "find":
            page, key = example("found.film.json" if bits[1] == "film" else "found.json"), urllib.parse.unquote(bits[2])
            for f in w.find("", None) + w.find("letters", None):
                if f"{f['ids'][0]['key']}:{f['ids'][0]['value']}" == key:
                    page.update(f)
            return self.json(page)
        if bits == ["folders"]:
            if way == "PUT":
                found = example("folders.json")
                w.folders = {k: dict(found[k], path=ask[k]) if ask.get(k) else None for k in ("tv", "films")}
            return self.json(w.folders)
        if bits == ["browse"] and way == "POST":
            made = [n.strip() for n in ask["names"]]
            if any("/" in n or n.startswith(".") for n in made):
                return self.refuse(422, "bad_name", f"“{made[0]}” is not a valid folder name", "names")
            w.made.setdefault(ask["path"], []).extend(n for n in made if n not in w.made.get(ask["path"], []))
            query = {"path": ask["path"]}
        if bits == ["browse"]:
            path = query.get("path") or "/"
            made = [{"name": n, "path": str(pathlib.PurePosixPath(path) / n)} for n in sorted(w.made.get(path, []))]
            if path == "/":
                return self.json({"path": "/", "up": None, "folders": [{"name": "media", "path": "/media"}] + made})
            if path == "/media":
                page = example("browse.json")
                return self.json(dict(page, folders=page["folders"] + made))
            return self.json({"path": path, "up": str(pathlib.PurePosixPath(path).parent), "folders": made})
        if bits[0] == "connections":
            return self.connections(bits[1:], ask)
        if bits == ["quality"]:
            if way == "PUT":
                held = w.quality["holds"]
                if ask.get("resume_scores"):
                    if ask["resume_scores"] != held["shows"] + held["films"]:
                        return self.refuse(409, "changed", "Reload Quality and review the new counts.")
                    held.update(shows=0, films=0)
                w.quality.update(tv=ask["tv"], films=ask["films"], exclude=ask.get("exclude", w.quality["exclude"]))
            return self.json(w.quality)
        if bits == ["languages"]:
            if way == "PUT":
                w.languages = ask
            return self.json(w.languages)
        if bits[0] == "tags":
            if way == "GET":
                return self.json({"tags": [dict(id=i, name=w.tags[i], titles=sum(i in ids for ids in w.assigned.values()))
                                           for i in sorted(w.tags, key=lambda i: w.tags[i].lower())]})
            tag = int(bits[1]) if len(bits) > 1 else None
            if tag is not None and tag not in w.tags:
                return self.refuse(404, "nothing", "Tag no longer available. Refresh the list and try again.")
            if way == "DELETE":
                w.tags.pop(tag, None)
                for ids in w.assigned.values():
                    ids.discard(tag)
            else:
                name = ask["name"].strip()
                if not name or len(name.encode()) > 160 or len(name.splitlines()) != 1:
                    return self.refuse(400, "bad_input", "Enter a shorter name on one line.", "name")
                existing = w.tag_named(name)
                if existing is not None and existing != tag:
                    return self.refuse(400, "bad_input", "That tag already exists. Choose another name.", "name")
                if tag is None:
                    w.add_tag(name)
                else:
                    w.tags[tag] = name
            w.tell("tags")
            return self.json({})
        if bits == ["titles"] and way == "POST":
            new = next(f for f in w.find("", None) if f["ids"] == ask["ids"])
            card = dict(w.cards["titles"][0], id=900 + len(w.cards["titles"]), status="wanted", said="Searching", here=0, **{k: new[k] for k in ("kind", "title", "year", "poster")})
            w.cards["titles"].insert(0, card)
            w.cards["total"] += 1
            return self.json({"id": card["id"]})
        if bits == ["titles"]:
            page = json.loads(json.dumps(w.cards))
            words = query.get("words", "").lower()
            page["titles"] = [t for t in page["titles"] if query.get("kind") in (None, t["kind"]) and words in t["title"].lower()]
            if "tag" in query:
                page["titles"] = [t for t in page["titles"] if int(query["tag"]) in w.assigned.get(t["id"], ())]
                page.update(unknown=0, unnamed=[])
            if "after" in query:
                page["titles"] = []
            if query.get("status") == "missing":
                page["titles"] = [t for t in page["titles"] if t["status"] in ("wanted", "ordered", "fetching", "filing")]
            elif query.get("status"):
                page["titles"] = [t for t in page["titles"] if t["status"] == query["status"]]
            if query.get("sort") in ("added", "year"):
                page["titles"].sort(key=lambda t: -(t[query["sort"]] or 0))
            if words or "kind" in query or "after" in query or "status" in query or "tag" in query:
                page.update(total=len(page["titles"]), here=sum(t["here"] > 0 for t in page["titles"]), next=None)
            return self.json(page)
        if bits[0] == "titles" and way == "DELETE":
            w.assigned.pop(int(bits[1]), None)
            w.cards["titles"] = [c for c in w.cards["titles"] if str(c["id"]) != bits[1]]
            w.cards["total"] -= 1
            w.tell("tags", "titles")
            return self.json({})
        if bits[0] == "titles" and way != "GET":
            if bits[2] == "monitor" and bits[1] in w.monitoring:
                w.monitor(w.monitoring[bits[1]], ask)
            if bits[2] == "tags":
                if any(i not in w.tags for i in ask["tags"]):
                    return self.refuse(404, "nothing", "Tag no longer available. Refresh the list and try again.")
                w.assigned[int(bits[1])] = set(ask["tags"]) | {w.add_tag(name) for name in ask["create"]}
                w.tell("tags")
            if bits[2] == "match":
                w.sure = w.sure or bits[1] != "24"
                w.settled.update(a["name"] for a in ask.get("all", [ask]))
            return self.json({})
        if bits[0] == "titles":
            card = next((c for c in w.cards["titles"] if str(c["id"]) == bits[1]), None)
            new = card and card["id"] >= 900
            page = example("title.film.json" if bits[1] == "14" else "title.wanted.json" if bits[1] == "31" or new and card["kind"] == "film" else "title.unsure.json" if bits[1] == "24" else "title.json")
            page["unsure"] = w.still_unsure(page)
            page["tags"] = [dict(id=i, name=w.tags[i]) for i in sorted(w.assigned.get(int(bits[1]), ()), key=lambda i: w.tags[i].lower())]
            if card:
                page.update({k: card[k] for k in ("id", "title", "year", "poster")})
            if new:
                page.update({k: card[k] for k in ("status", "said", "here")}, bytes=0, asked_by=[])
                for unit in [u for s in page["seasons"] for u in s["units"]]:
                    unit.update(status="wanted" if unit["status"] != "not_out" else "not_out", said=None, file=None, got=None, bytes=None, watched_by=[])
                for season in page["seasons"]:
                    season["here"] = 0
            if w.sure or new:
                page["unsure"] = []
            page.update(w.monitoring.setdefault(bits[1], dict(monitor=page["monitor"], seasons=page["seasons"])))
            return self.json(page)
        if bits[0] == "units" and bits[2] == "subtitles":
            if way == "POST":
                return self.json({})
            page = example("subtitles.json" if bits[1] == "1400" else "subtitles.looking.json")
            return self.json(dict(page, unit=int(bits[1]), language=query.get("language", page["language"])))
        if bits == ["languages", "outlook"]:
            known = query.get("subtitles", "").split(",")
            return self.json(example("outlook.json") if set(known) - {"en", ""} else {"files": 0, "texts": 0, "unseen": 0, "per_day": 20, "said": ""})
        if bits[0] == "tracks":
            return self.json({})
        if bits[0] == "blocklist":
            if way == "GET":
                words = query.get("words", "").casefold()
                return self.json(dict(blocks=[b for b in w.blocks if any(words in str(v).casefold() for v in b.values())], next=None))
            if way == "DELETE":
                w.blocks = [b for b in w.blocks if b["id"] != int(bits[1])]
            else:
                o = next(x for x in example("offers.json")["offers"] if x["id"] == ask["offer"])
                w.blocks.insert(0, dict(id=max((b["id"] for b in w.blocks), default=0) + 1, title=31, name="Moth Season",
                                        release=o["name"], reason=ask["reason"], origin="owner", at=int(time.time()), way=o["way"], site=o["source"]))
            return self.json({})
        if bits[0] == "units":
            page = example("offers.json")
            for o in page["offers"]:
                block = next((b for b in w.blocks if b["release"] == o["name"]), None)
                if block:
                    o.update(block=block["id"], verdict="blocked", said=block["reason"])
                elif o["block"]:
                    o.update(block=None, verdict="no", said="Cam recording")
            return self.json(dict(page, unit=int(bits[1])) if way == "GET" else {})
        if bits == ["downloads"] and way == "POST":
            return self.json({})
        if bits[0] == "posters":
            picture = CONTRACT / "posters" / f"{int(bits[1])}.webp"
            if not picture.exists():
                return self.refuse(404, "no_poster", "No poster")
            return self.send(200, picture.read_bytes(), "image/webp", Cache_Control="private, max-age=86400")
        if bits == ["requests"]:
            return self.json({"requests": [x for x in w.requests if not query.get("state") or x["state"] == query["state"]]})
        if bits[0] == "requests":
            for x in w.requests:
                if str(x["id"]) == bits[1]:
                    x["state"] = "approved" if ask["do"] == "approve" else "declined"
            return self.json({})
        if bits == ["downloads"]:
            return self.json(w.downloads)
        if bits[0] == "downloads" and way == "DELETE":
            w.downloads["now"] = [o for o in w.downloads["now"] if o["id"] != bits[1]]
            w.questions = [q for q in w.questions if q["download"] != bits[1]]
            return self.json({})
        if bits[0] in ("untracked-downloads", "questions", "suggestions"):
            name = bits[0].replace("-", "_")
            all = getattr(w, name)
            if way == "POST":
                all[:] = [x for x in all if str(x["id"]) != urllib.parse.unquote(bits[1])]
                return self.json({})
            return self.json({name: all})
        if bits == ["plays"] and "after" in query:
            # There is a second page, and then no more.
            old = example("plays.json")["plays"]
            return self.json({"plays": [dict(p, id=p["id"] - 100, began=p["began"] - 21 * 86400) for p in old] if query["after"].endswith("-5507") else [], "next": None})
        if bits == ["plays"]:
            page = example("plays.json")
            page["plays"] = [p for p in page["plays"] if query.get("who") in (None, str(p["who"]["id"])) and query.get("title") in (None, str(p["title"]["id"]))]
            return self.json(page if "title" not in query else dict(page, next=None))
        if bits == ["plays", "totals"]:
            all = example("plays.totals.json")
            mine = [p for p in all["people"] if query.get("who") in (None, str(p["who"]["id"]))]
            part = sum(p["minutes"] for p in mine) / all["minutes"]
            for few in [all["days"], all["titles"]] if part < 1 else []:
                for x in few:
                    x["minutes"] = round(x["minutes"] * part)
            return self.json(dict(all, people=mine, minutes=sum(p["minutes"] for p in mine), plays=sum(p["plays"] for p in mine)))
        if bits[0] == "traces":
            page = example("trace.json")
            page["trace"]["retry_at"] += SINCE
            return self.json(page if urllib.parse.unquote(bits[-1]) == page["trace"]["id"] else dict(trace=None))
        if bits == ["history"]:
            base = example("history.json")["events"][0]
            rows = [
                dict(base, id=46, at=1798130600 + SINCE, action="download.submit", outcome="failure", duration_ms=1085,
                     said="Send to downloader · connection #2 · offline · attempt 2 · Salt and Satellites", trace="run:reed"),
                dict(base, id=45, at=1798130597 + SINCE, action="import.completed", said="Download imported · The Lantern Keepers",
                     title=12, trace="download:6", job="download:6"),
                dict(base, id=44, at=1798130544 + SINCE, action="scan.completed", duration_ms=5320, title=None,
                     said="Scan completed · TV shows", job="scan:tv", trace="scan:tv:1"),
                dict(base, id=43, at=1798130500 + SINCE, action="download.submit", outcome="failure", duration_ms=75,
                     said="Send to downloader · connection #2 · offline · Salt and Satellites", trace="run:brook"),
                dict(base, said="Queued with downloader · Salt and Satellites"),
                dict(base, id=41, at=1798130398 + SINCE, action="request.created", outcome="pending", title=12,
                     said="Approval needed · The Lantern Keepers", job="request:8", trace="request:8"),
                dict(base, id=40, at=1798022210 + SINCE, source="sonarr", historical=True, action="file.renamed",
                     said="Renamed file · Series #9 · The Lantern Keepers", title=12, job="sonarr:20", trace=""),
            ]
            rows.extend(dict(base, id=i, at=1798022210 + SINCE - 900 * i, source="radarr", historical=True, title=None,
                             said="Grabbed release · Movie #7", job=f"radarr:{i}", trace="") for i in range(1,40))
            before = tuple(map(int, query.get("before", "253402300799:1").split(":")))
            exact = ("source", "action", "outcome", "job", "trace", "title", "id")
            rows = [r for r in rows if not any(k in query and query[k] != str(r[k]) for k in exact)
                    and (r["at"], r["id"]) < before
                    and int(query.get("since", 0)) <= r["at"] < int(query.get("until", 253402300799))
                    and query.get("q", "").lower() in " ".join(r[k] for k in ("said", "source", "action", "job", "trace")).lower()]
            limit = int(query.get("limit", 50))
            cursor = "{at}:{id}".format(**rows[limit - 1]) if len(rows) > limit else None
            return self.json(dict(events=rows[:limit], next=cursor))
        if bits == ["news"] and "after" in query:
            return self.json({"news": [], "next": None})
        for row in example("index.json"):
            if "when" not in row and row["ask"].split("?")[0] == f"{way} /api/{'/'.join(bits)}":
                return self.json(example(row["answer"]))
        self.refuse(404, "nothing", "Not found")

    def connections(self, bits, ask):
        w = self.mock
        if not bits and self.command == "GET":
            return self.json({"connections": w.connected})
        if bits == ["try"]:
            given = ask["settings"]
            if any("wrong" in str(v) for v in given.values()):
                return self.json(example("try.failed.json"))
            part = next(p for p in example("parts.json")["parts"] if p["id"] == ask["part"])
            receipt = example("try.json")["test"]
            w.checked[receipt["id"]] = ask
            return self.json({"test": receipt, "ok": True, "said": "Connected", "hints": [], "field": None, "list": None, "waits": None, "name": "Example Index" if part["role"] == "source" else None})
        if bits == ["door"]:
            w.knocks = 0
            return self.json(example("door.json"))
        if bits[:1] == ["door"]:
            w.knocks += 1
            return self.json(example("door.passed.json" if w.knocks > 1 else "door.waiting.json"))
        if bits == ["order"]:
            first = sorted((c for c in w.connected if c["id"] in ask["ids"]), key=lambda c: ask["ids"].index(c["id"]))
            w.connected = [first.pop(0) if c["id"] in ask["ids"] else c for c in w.connected]
            return self.json({})
        if self.command == "DELETE":
            w.connected = [c for c in w.connected if str(c["id"]) != bits[0]]
            return self.json({})
        tested = w.checked.pop(ask.get("test"), None)
        if not tested or (bits and str(tested.get("id")) != bits[0]):
            return self.refuse(410, "gone", "Test the connection again.")
        ask = {**tested, **ask}
        was = next((c for c in w.connected if bits and str(c["id"]) == bits[0]), None)
        part = next(p for p in example("parts.json")["parts"] if p["id"] == ask["part"])
        secret = {s["key"] for s in part["settings"] if s["input"] == "secret"}
        settings = {k: {"set": True} if k in secret else v for k, v in ask["settings"].items() if v is not None}
        if ask.get("ticket"):
            settings["token"] = {"set": True}
        if was:
            was.update(settings={**{k: v for k, v in was["settings"].items() if k in secret and k not in ask["settings"]}, **settings}, problem=None, name=ask.get("name") or was["name"])
            return self.json(was)
        return self.json(w.connect(part["id"], ask.get("name"), settings))


class Server(socketserver.ThreadingTCPServer):
    """Not Python's own HTTPServer: it asks for the full name of this machine, which can take half a minute on a Mac."""
    allow_reuse_address = daemon_threads = True

    def handle_error(self, request, client_address):
        """Python's own prints through sys.stderr from a thread that nobody waits for. When the program ends in the middle of
        that, Python aborts, and a Mac says "Python quit unexpectedly". Somebody who hung up is no error anyway."""
        if not isinstance(sys.exc_info()[1], OSError):
            os.write(2, traceback.format_exc().encode())


def main():
    args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    args.add_argument("--port", type=int, default=0, help="0 takes a free one")
    args.add_argument("--web", type=pathlib.Path, default=REPO / "out" / "web")
    args.add_argument("--fresh", action="store_true")
    args.add_argument("--cut", action="store_true")
    want = args.parse_args()
    Handler.web = want.web.resolve()
    made = Handler.web / "files.json"
    listing = json.loads(made.read_text())
    Handler.scripts = listing["scripts"]
    Handler.files = {item["name"] for item in listing["files"]}
    Handler.pages = [re.compile("/".join("[^/]+" if part.startswith("{") else re.escape(part)
                                       for part in path.split("/"))) for path in listing["pages"]]
    Handler.mock = MockServer(want.fresh)
    Handler.cut = want.cut
    server = Server(("127.0.0.1", want.port), Handler)
    print(f"http://127.0.0.1:{server.server_address[1]}/", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    os._exit(0)  # threads that still answer somebody are not waited for, and Python must not trip over them


main()
