#!/usr/bin/env python3
"""Serve the browser app with a pretend server behind it that answers from contract/.

    ui/serve.py [--port N] [--web DIR] [--fresh] [--cut]        ./dev look builds the app and runs this

For looking at the app without the real server. It remembers just enough to walk through setup: --fresh
starts before there is an owner. A password or key that says "wrong" is refused. --cut breaks the line in
the middle of the app the first time, as a busy machine or a bad network does. It only answers this machine. `POST /dev/changed` with a list of names sends that event; `POST /dev/drop` cuts every event line.
"""
import argparse
import http.server
import json
import mimetypes
import pathlib
import queue
import socketserver
import threading
import urllib.parse

REPO = pathlib.Path(__file__).resolve().parent.parent
CONTRACT = REPO / "contract"
LOCK = threading.Lock()


def example(name):
    return json.loads((CONTRACT / name).read_text())


class World:
    """What the pretend server knows."""

    def __init__(self, fresh):
        self.setup = "owner" if fresh else "done"
        self.signed_in = not fresh
        self.connected = [] if fresh else example("connections.json")["connections"]
        self.folders = example("folders.empty.json" if fresh else "folders.json")
        self.wants = example("wants.json")["wants"]
        self.quality = example("quality.json")
        self.languages = {"subtitles": ["en"], "sound": None} if fresh else example("languages.json")
        self.knocks = 0
        self.sure = False
        self.asked = []
        self.ears = []

    def tell(self, *what):
        for ear in list(self.ears):
            ear.put(json.dumps({"what": what}))


class Handler(http.server.BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    world = None
    web = None
    scripts = []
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
        self.send(status, json.dumps(value).encode(), Cache_Control="no-store")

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
                self.world.tell(*ask)
            elif bits[1] == "drop":
                for ear in list(self.world.ears):
                    ear.put(None)
            return self.json(self.world.asked)
        if bits[1] == "events":
            return self.events()
        if self.command != "GET" and self.headers.get("X-Arrtery") != "1":
            return self.refuse(403, "no_header", "This request did not come from the app.")
        with LOCK:
            self.world.asked.append(f"{self.command} {self.path}")
            self.api(bits[1:], dict(urllib.parse.parse_qsl(url.query)), ask)

    do_GET = do_POST = do_PUT = do_DELETE = any

    def file(self, path):
        name = urllib.parse.unquote(path).lstrip("/") or "index.html"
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
                f"default-src 'self'; script-src 'self' 'wasm-unsafe-eval' {allowed}; style-src 'self' 'unsafe-inline'; "
                "img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
            )
        else:
            headers["Cache_Control"] = "public, max-age=31536000, immutable"
        if self.cut and name.endswith(".wasm"):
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
        self.world.ears.append(ear)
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
            self.world.ears.remove(ear)

    def api(self, bits, query, ask):
        w, way = self.world, self.command
        if bits == ["state"]:
            return self.json({"version": "0.1.0", "setup": w.setup, "signed_in": w.signed_in})
        if bits == ["setup", "owner"]:
            if w.setup != "owner":
                return self.refuse(409, "owned", "Somebody has set this up already.")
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
            return self.refuse(401, "signed_out", "Sign in first.")
        if bits == ["setup", "step"]:
            w.setup = ask["at"]
            return self.json({})
        if bits == ["folders"]:
            if way == "PUT":
                found = example("folders.json")
                w.folders = {k: dict(found[k], path=ask[k]) if ask.get(k) else None for k in ("tv", "films")}
            return self.json(w.folders)
        if bits == ["browse"]:
            path = query.get("path", "/")
            if path == "/":
                return self.json({"path": "/", "up": None, "folders": [{"name": "media", "path": "/media"}]})
            if path == "/media":
                return self.json(example("browse.json"))
            return self.json({"path": path, "up": str(pathlib.PurePosixPath(path).parent), "folders": []})
        if bits[0] == "connections":
            return self.connections(bits[1:], ask)
        if bits == ["quality"]:
            if way == "PUT":
                w.quality.update(tv=ask["tv"], films=ask["films"])
            return self.json(w.quality)
        if bits == ["languages"]:
            if way == "PUT":
                w.languages = ask
            return self.json(w.languages)
        if bits == ["titles"]:
            page = example("titles.json")
            words = query.get("words", "").lower()
            page["titles"] = [t for t in page["titles"] if query.get("kind") in (None, t["kind"]) and words in t["title"].lower()]
            if "after" in query:
                page["titles"] = []
            if words or "kind" in query or "after" in query:
                page.update(total=len(page["titles"]), next=None)
            return self.json(page)
        if bits[0] == "titles" and way == "POST":
            w.sure = True
            return self.json({})
        if bits[0] == "titles":
            page = example("title.film.json" if bits[1] == "14" else "title.json")
            for card in example("titles.json")["titles"]:
                if str(card["id"]) == bits[1]:
                    page.update({k: card[k] for k in ("id", "title", "year", "poster")})
            if w.sure:
                page["unsure"] = []
            return self.json(page)
        if bits[0] == "posters":
            picture = CONTRACT / "posters" / f"{int(bits[1])}.webp"
            if not picture.exists():
                return self.refuse(404, "no_poster", "There is no poster.")
            return self.send(200, picture.read_bytes(), "image/webp", Cache_Control="private, max-age=86400")
        if bits == ["wants"]:
            return self.json({"wants": w.wants})
        if bits[0] == "wants":
            w.wants = [x for x in w.wants if str(x["id"]) != bits[1]]
            return self.json({})
        for row in example("index.json"):
            if "when" not in row and row["ask"].split("?")[0] == f"{way} /api/{'/'.join(bits)}":
                return self.json(example(row["answer"]))
        self.refuse(404, "nothing", "There is nothing here.")

    def connections(self, bits, ask):
        w = self.world
        if not bits and self.command == "GET":
            return self.json({"connections": w.connected})
        if bits == ["try"]:
            given = ask["settings"]
            if any("wrong" in str(v) for v in given.values()):
                return self.json(example("try.failed.json"))
            part = next(p for p in example("parts.json")["parts"] if p["id"] == ask["part"])
            return self.json({"ok": True, "said": f"arrtery can talk to {part['name']}.", "hints": [], "field": None})
        if bits == ["door"]:
            w.knocks = 0
            return self.json(example("door.json"))
        if bits[:1] == ["door"]:
            w.knocks += 1
            return self.json(example("door.passed.json" if w.knocks > 1 else "door.waiting.json"))
        if self.command == "DELETE":
            w.connected = [c for c in w.connected if str(c["id"]) != bits[0]]
            return self.json({})
        part = next(p for p in example("parts.json")["parts"] if p["id"] == ask["part"])
        secret = {s["key"] for s in part["settings"] if s["input"] == "secret"}
        settings = {k: {"set": True} if k in secret else v for k, v in ask["settings"].items()}
        if ask.get("ticket"):
            settings["token"] = {"set": True}
        w.connected = [c for c in w.connected if c["part"] != ask["part"]]
        new = {"id": len(w.connected) + 1, "part": part["id"], "name": part["name"], "role": part["role"], "settings": settings, "snag": None}
        w.connected.append(new)
        return self.json(new)


class Server(socketserver.ThreadingTCPServer):
    """Not Python's own HTTPServer: it asks for the full name of this machine, which can take half a minute on a Mac."""
    allow_reuse_address = daemon_threads = True


def main():
    args = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    args.add_argument("--port", type=int, default=0, help="0 takes a free one")
    args.add_argument("--web", type=pathlib.Path, default=REPO / "out" / "web")
    args.add_argument("--fresh", action="store_true")
    args.add_argument("--cut", action="store_true")
    want = args.parse_args()
    Handler.web = want.web.resolve()
    made = Handler.web / "files.json"  # without it only the API answers, which is all the Mac app needs
    Handler.scripts = json.loads(made.read_text())["scripts"] if made.exists() else []
    Handler.world = World(want.fresh)
    Handler.cut = want.cut
    server = Server(("127.0.0.1", want.port), Handler)
    print(f"http://127.0.0.1:{server.server_address[1]}/", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


main()
