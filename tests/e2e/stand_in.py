#!/usr/bin/env python3
"""Not arrtery: the few answers of docs/api.md that the harness itself needs, to prove the harness works.

It asks the world for the queue twice a second, and writes what it is told to a file before it acts.
"""
import http.server
import json
import os
import signal
import socketserver
import threading
import time
import urllib.request

HOME, WORLD = os.environ["ARRTERY_HOME"], os.environ.get("ARRTERY_WORLD")
os.makedirs(HOME, exist_ok=True)
FILE = os.path.join(HOME, "state.json")
state = json.load(open(FILE)) if os.path.exists(FILE) else {"owner": None, "sessions": [], "count": 0}


one_at_a_time = threading.Lock()


def save():
    with one_at_a_time:
        with open(FILE + ".new", "w") as f:
            json.dump(state, f)
        os.replace(FILE + ".new", FILE)


def now():
    text = open(os.environ["ARRTERY_CLOCK_FILE"]).read().strip()
    return float(text[1:]) if text[0] == "=" else time.time() + float(text)


class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, how, *a):
        print(how % a, flush=True)

    def give(self, status, data, *headers):
        body = json.dumps(data).encode()
        self.send_response(status)
        for k, v in headers:
            self.send_header(k, v)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def refuse(self, status, code, said):
        self.give(status, {"error": {"code": code, "said": said}})

    def do(self):
        body = json.loads(self.rfile.read(int(self.headers.get("Content-Length") or 0)) or b"{}")
        mine = (self.headers.get("Cookie") or "").partition("session=")[2]
        signed_in = mine in state["sessions"]
        if self.command != "GET" and self.headers.get("X-Arrtery") != "1":
            return self.refuse(403, "no_header", "That did not come from the app.")
        if self.path == "/api/state":
            return self.give(200, {"version": "0", "setup": "folders" if state["owner"] else "owner", "signed_in": signed_in})
        if self.path == "/api/setup/owner" and self.command == "POST":
            if state["owner"]:
                return self.refuse(409, "taken", "There is an owner already.")
            state["owner"] = body
        elif self.path == "/api/session" and self.command == "POST":
            if body != state["owner"]:
                return self.refuse(401, "wrong", "That name and password do not go together.")
        elif not signed_in:
            return self.refuse(401, "sign_in", "Please sign in.")
        elif self.path == "/api/session" and self.command == "DELETE":
            state["sessions"].remove(mine)
            save()
            return self.give(200, {}, ("Set-Cookie", "session=; Max-Age=0"))
        elif self.path == "/api/clock":
            return self.give(200, {"now": now()})
        elif self.path == "/api/crash":
            os._exit(3)
        elif self.path == "/api/events":
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            for n in range(3):
                self.wfile.write('event: changed\ndata: {{"what": ["orders", "title:{}"]}}\n\n'.format(n).encode())
            return
        else:
            return self.refuse(404, "nothing", "There is nothing here.")
        session = os.urandom(8).hex()
        state["sessions"].append(session)
        save()
        self.give(200, {}, ("Set-Cookie", "session={}; HttpOnly; SameSite=Strict; Path=/".format(session)))

    do_GET = do_POST = do_DELETE = do


def ask():
    while WORLD:
        state["count"] += 1
        save()
        urllib.request.urlopen(WORLD + "/sabnzbd/api?mode=queue&apikey=pretend-sabnzbd-key&asking={}".format(state["count"]), timeout=5).read()
        time.sleep(0.5)


class S(socketserver.ThreadingTCPServer):     # not HTTPServer, which can take half a minute to find its own name
    allow_reuse_address = True
    daemon_threads = True


# At once: Python sometimes crashes when it tidies up around threads that are still busy.
signal.signal(signal.SIGTERM, lambda *_: os._exit(0))
threading.Thread(target=ask, daemon=True).start()
S(("127.0.0.1", int(os.environ["ARRTERY_PORT"])), H).serve_forever()
