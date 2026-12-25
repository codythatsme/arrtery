"""The one HTTP server behind every pretend service, and the record of what was asked."""
import json
import os
import socket
import struct
import sys
import threading
import time
import traceback
import urllib.parse
from http.server import BaseHTTPRequestHandler
from socketserver import ThreadingTCPServer
from xml.sax.saxutils import escape


class Request:
    def __init__(self, method, path, query, headers, body, host="", base=""):
        self.method, self.path, self.headers, self.body = method, path, headers, body
        self.query = query              # [(name, value)], in order
        self.raw_query = ""             # as it was sent, for whom the spelling matters
        self.host = host                # the real host this was meant for, when it came by /at/<host>/
        self.base = base                # the world's own address, "http://127.0.0.1:4748"
        self._form = None

    def arg(self, name, default=None):
        """From the address, then from a form in the body."""
        for k, v in self.query + self.form()[0]:
            if k == name:
                return v
        return default

    def number(self, name, default=0):
        try:
            return int(self.arg(name, default))
        except (TypeError, ValueError):
            return default

    def header(self, name, default=""):
        for k, v in self.headers:
            if k.lower() == name.lower():
                return v
        return default

    def json(self):
        try:
            return json.loads(self.body or b"{}")
        except ValueError:
            return None

    def form(self):
        """([(name, value)], {name: (file name, bytes)})"""
        if self._form is None:
            fields, files, kind = [], {}, self.header("Content-Type")
            if kind.startswith("application/x-www-form-urlencoded"):
                fields = urllib.parse.parse_qsl(self.body.decode("utf-8", "replace"), keep_blank_values=True)
            elif kind.startswith("multipart/form-data"):
                fields, files = _multipart(kind, self.body)
            self._form = fields, files
        return self._form


def _multipart(kind, body):
    fields, files, mark = [], {}, None
    for bit in kind.split(";")[1:]:
        k, _, v = bit.strip().partition("=")
        if k.lower() == "boundary":
            mark = b"--" + v.strip('"').encode()
    if not mark:
        return fields, files
    for part in (b"\r\n" + body).split(b"\r\n" + mark)[1:]:
        if part.startswith(b"--"):
            break
        head, _, data = part.partition(b"\r\n\r\n")
        for line in head.decode("utf-8", "replace").split("\r\n"):
            if line.lower().startswith("content-disposition:"):
                said = {}
                for bit in line.split(";")[1:]:
                    k, _, v = bit.strip().partition("=")
                    said[k.lower()] = v.strip('"')
                if "filename" in said:
                    files[said.get("name", "")] = (said["filename"], data)
                else:
                    fields.append((said.get("name", ""), data.decode("utf-8", "replace")))
    return fields, files


class Reply:
    def __init__(self, status=200, body=b"", kind="text/plain; charset=utf-8", headers=()):
        self.status, self.kind, self.headers = status, kind, list(headers)
        self.body = body.encode() if isinstance(body, str) else body


def as_json(data, status=200, headers=()):
    return Reply(status, json.dumps(data, ensure_ascii=False), "application/json; charset=utf-8", headers)


def as_xml(text, status=200, headers=(), kind="text/xml; charset=utf-8"):
    return Reply(status, '<?xml version="1.0" encoding="UTF-8"?>\n' + text, kind, headers)


def element(tag, data):
    """A dict as XML the way Plex does it: plain values are attributes, dicts and lists of dicts are children."""
    attributes, children = "", ""
    for k, v in data.items():
        if isinstance(v, dict):
            children += element(k, v)
        elif isinstance(v, list):
            for x in v:
                if isinstance(x, dict):
                    # Plex calls these Metadata in JSON only.
                    children += element({"Metadata": "Directory" if x.get("type") in ("show", "season") else "Video"}.get(k, k), x)
        elif v is not None:
            v = ("1" if v else "0") if isinstance(v, bool) else str(v)
            attributes += ' {}="{}"'.format(k, escape(v, {'"': "&quot;", "\n": "&#10;"}))
    return "<{0}{1}>{2}</{0}>".format(tag, attributes, children) if children else "<{}{}/>".format(tag, attributes)


class Trouble:
    """What is wrong with one service. `times` counts down; None means until told otherwise. `after` lets some go well
    first, and `only` leaves everything alone that has not got this in its address."""
    HOWS = ("slow", "error", "refuse", "away", "busy", "hang")

    def __init__(self, how, seconds=5.0, times=None, after=0, only=""):
        self.how, self.seconds, self.times, self.after, self.only = how, seconds, times, after, only


class Server(ThreadingTCPServer):
    """Not Python's own HTTPServer: it asks for the full name of this machine, which can take half a minute on a Mac."""
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 128

    def handle_error(self, request, client_address):
        """Python's own prints through sys.stderr from a thread that nobody waits for. When the program ends in the middle of
        that, Python aborts, and a Mac says "Python quit unexpectedly". Somebody who hung up is no error anyway."""
        if not isinstance(sys.exc_info()[1], OSError):
            os.write(2, traceback.format_exc().encode())

    def __init__(self, address, world):
        super().__init__(address, Handler)
        self.world = world


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "pretend-world"
    sys_version = ""
    disable_nagle_algorithm = True
    timeout = 60

    def log_message(self, *a):
        pass

    def _body(self):
        if self.headers.get("Transfer-Encoding", "").lower() == "chunked":
            out = b""
            while True:
                n = int(self.rfile.readline().split(b";")[0] or b"0", 16)
                if n == 0:
                    while self.rfile.readline().strip():
                        pass
                    return out
                out += self.rfile.read(n)
                self.rfile.readline()
        return self.rfile.read(int(self.headers.get("Content-Length") or 0))

    def _any(self):
        world = self.server.world
        body = self._body()
        raw, _, query = self.path.partition("?")
        headers = [(k, v) for k, v in self.headers.items()]
        pairs = urllib.parse.parse_qsl(query, keep_blank_values=True)
        name, rest, host = world.route(urllib.parse.unquote(raw))
        request = Request(self.command, rest, pairs, headers, body, host, world.base)
        request.raw_query = query
        entry = {"service": name, "host": host, "method": self.command, "path": rest, "query": dict(pairs), "headers": dict(headers),
                 "body": _text(body), "known": True}
        world.remember(entry)
        reply = None
        if name in world.far:
            time.sleep(world.far[name])
        trouble = world.take_trouble(name, rest)
        if trouble:
            entry["trouble"] = trouble.how
            if trouble.how == "slow":
                time.sleep(trouble.seconds)
            elif trouble.how == "error":
                reply = Reply(500, "<html><body><h1>500 Internal Server Error</h1></body></html>", "text/html")
            elif trouble.how == "hang":
                # It takes the question and says nothing, for as long as that is so.
                while name in world.troubles and not world.closed.wait(0.1):
                    pass
                self.close_connection, entry["status"] = True, 0
                return
            elif trouble.how == "busy":
                reply = Reply(429, "Too Many Requests", headers=[("Retry-After", str(int(trouble.seconds)))])
            elif trouble.how == "away":
                # Hang up without a word: the client sees a reset connection.
                self.connection.setsockopt(socket.SOL_SOCKET, socket.SO_LINGER, struct.pack("ii", 1, 0))
                self.close_connection = True
                self.connection.close()
                entry["status"] = 0
                return
        snare = world.caught(name, "{} {}\n".format(self.command, self.path) + entry["body"])
        if snare and snare["when"] == "before":     # it died asking: nobody ever heard the question
            entry["status"], self.close_connection = 0, True
            return world.spring(snare)
        if reply is None:
            try:
                reply = world.answer(name, request, refuse=bool(trouble and trouble.how == "refuse"))
            except Exception:
                traceback.print_exc()
                reply = Reply(500, "the pretend world itself broke:\n" + traceback.format_exc())
                entry["broke"] = True
        if reply is None:
            entry["known"] = False
            reply = Reply(404, "the pretend world has no {} {} for {}\n".format(self.command, rest, name or "anybody"))
        entry["status"] = reply.status
        if snare and snare["when"] == "after":      # it was done, but the answer never arrived
            self.close_connection = True
            return world.spring(snare)
        try:
            self.send_response(reply.status)
            self.send_header("Content-Type", reply.kind)
            self.send_header("Content-Length", str(len(reply.body)))
            for k, v in reply.headers:
                self.send_header(k, v)
            self._headers_buffer.append(b"\r\n")
            out = b"".join(self._headers_buffer)
            self._headers_buffer = []
            self.wfile.write(out + (b"" if self.command == "HEAD" else reply.body))
        except OSError:
            self.close_connection = True
        if snare:
            world.spring(snare)

    do_GET = do_POST = do_PUT = do_DELETE = do_PATCH = do_HEAD = do_OPTIONS = _any


def _text(body):
    if len(body) > 65536:
        return "<{} bytes>".format(len(body))
    try:
        return body.decode()
    except UnicodeDecodeError:
        return "<{} bytes>".format(len(body))


def start(world, port, address="127.0.0.1"):
    server = Server((address, port), world)
    world.base = "http://127.0.0.1:{}".format(server.server_address[1])
    world.newsroom.open(address)
    threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.1}, daemon=True).start()
    return server
