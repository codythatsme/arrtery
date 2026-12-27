"""A mock server, a real server, and ways to hurt it.

    class Fetching(E2E):
        def test_a_film(self):
            self.owner()                                    # a signed-in owner
            self.api("POST", "/api/titles", {...})
            self.eventually(lambda: ...)                    # waits, then fails with what it last saw
            self.mock("clock", advance="6h")               # docs/mock-server.md has the rest
            self.server.die_when("sabnzbd", "addfile", "after")
            self.server.inject("die after download.held 2")      # server/app/fault_injection.blood has the rest

Every test has its own mock server, server and folder, on free ports. They are always stopped and removed. When a test
fails, the server's log and database, the mock server's log and every request between them are kept in out/e2e/<test>/.
"""
import atexit
import http.client
import json
import os
import pathlib
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import time
import unittest
import urllib.parse

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
BIN = os.environ.get("ARRTERY_BIN") or str(ROOT / "out" / "arrtery")
KEPT = ROOT / "out" / ("e2e-own" if os.environ.get("ARRTERY_USENET") == "own" else "e2e")
WEB = ROOT / "out" / "web"


def with_real(text, real):
    """An example from contract/ with what is there in place of what it invents. All at once: what was put in is long and
    random now and then, and one of the short numbers of the examples may well be in it."""
    return re.sub("|".join(re.escape(k) for k in sorted(real, key=len, reverse=True)), lambda m: real[m.group()], text)


def free_port():
    """One that was free a moment ago. The kernel does not hand it out again soon."""
    import socket
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class Answer:
    def __init__(self, status, headers, body):
        self.status, self.headers, self.body = status, headers, body

    @property
    def json(self):
        try:
            return json.loads(self.body)
        except ValueError:
            raise AssertionError("not JSON ({}): {!r}".format(self.status, self.body[:300]))

    def __repr__(self):
        return "{} {}".format(self.status, self.body[:500].decode("utf-8", "replace"))


# Each connection keeps one of this machine's 16,000 ports for half a minute after it is closed. A test that asks in a
# loop without a pause takes them all, and then nothing on the machine can connect to anything.
MOST_CALLS = 1500
# A shared machine without a GPU, with fewer processors than parts of ./dev verify, needs longer for everything.
SLOW = 3 if os.environ.get("CI") else 1
calls = 0


def call(port, method, path, data=None, headers=None, wait=30):
    """One request. Each is its own connection, as an impatient browser's might be."""
    global calls
    calls += 1
    if calls > MOST_CALLS:
        raise RuntimeError("This test opened {} connections. Pause between questions, or ask fewer.".format(MOST_CALLS))
    headers = dict(headers or {})
    if data is not None and not isinstance(data, bytes):
        data = json.dumps(data).encode()
        headers.setdefault("Content-Type", "application/json")
    c = http.client.HTTPConnection("127.0.0.1", port, timeout=wait)
    try:
        c.request(method, path, data, headers)
        r = c.getresponse()
        return Answer(r.status, r.headers, r.read())
    finally:
        c.close()


class Process:
    """Something we started, in a group of its own so that all of it can be ended."""
    running, folders = set(), set()

    def __init__(self, name, argv, env, log):
        self.name, self.log = name, open(log, "ab")
        self.process = subprocess.Popen(argv, env=env, stdin=subprocess.DEVNULL, stdout=self.log, stderr=subprocess.STDOUT, start_new_session=True)
        self.pid = self.process.pid
        self.running.add(self)

    @classmethod
    def sweep(cls):
        """After Ctrl-C the tests' own cleaning does not run. This does."""
        for p in list(cls.running):
            p.close()
        for f in cls.folders:
            shutil.rmtree(f, ignore_errors=True)

    def alive(self):
        return self.process.poll() is None

    def end(self, how=signal.SIGTERM, wait=10):
        """How it ended: 0 when it went willingly."""
        if self.alive():
            os.killpg(self.pid, how)
            try:
                self.process.wait(wait)
            except subprocess.TimeoutExpired:
                os.killpg(self.pid, signal.SIGKILL)
                self.process.wait()
                self.close()
                raise AssertionError("{} did not stop within {} seconds of being asked".format(self.name, wait))
        self.close()
        if self.process.returncode == -signal.SIGABRT:
            raise AssertionError("{} aborted while it was ending. What it said is in {}".format(self.name, self.log.name))
        return self.process.returncode

    def close(self):
        # Whatever it started itself goes too.
        try:
            os.killpg(self.pid, signal.SIGKILL)
        except (ProcessLookupError, PermissionError):
            pass
        self.running.discard(self)
        if not self.log.closed:
            self.log.close()


atexit.register(Process.sweep)


def to_the_end(argv, wait):
    """Runs a program that starts others, such as a browser. When it takes too long all of them are stopped: ending only
    the first would leave the browser running for good."""
    log = tempfile.NamedTemporaryFile(prefix="arrtery-log-", delete=False).name
    p = Process(os.path.basename(argv[0]), argv, dict(os.environ), log)
    try:
        code = p.process.wait(wait)
    except subprocess.TimeoutExpired:
        code = "nothing within {} seconds".format(wait)
    finally:
        p.close()
        with open(log, errors="replace") as f:
            said = f.read()
        os.remove(log)
    if code != 0:
        raise AssertionError("{} ended with {}:\n{}".format(" ".join(argv[:2]), code, said))


def play(server, mock, *names, wait=600 if os.environ.get("CI") else 240, out=ROOT / "out" / "ui"):
    """Somebody with a browser: the plays in ui/browser.mjs. They fail on any error the page reports, too, and on anything
    the page's own security policy forbids. Pictures go to `out`."""
    to_the_end(["node", str(ROOT / "ui" / "browser.mjs"), "--server", server + "/", "--out", str(out)] + (["--mock", mock] if mock else []) + list(names), wait=wait)


class MockServer:
    """The mock server as its own process. Calling it talks to /mock/…"""
    def __init__(self, folder, *flags):
        self.home, self.log = os.path.join(folder, "mock"), os.path.join(folder, "mock.log")
        self.clock_file = os.path.join(self.home, "clock")
        self.running = Process("the mock server", [sys.executable, str(ROOT / "tools" / "mock"), "--port", "0", "--home", self.home, "--with", str(os.getpid())] + list(flags), dict(os.environ), self.log)
        end = time.monotonic() + 20
        while time.monotonic() < end:
            with open(self.log) as f:
                said = f.read()
            if said.startswith("mock ") and "\n" in said:
                self.address = said.split()[1][:-len("/mock")]
                self.port = int(self.address.rsplit(":", 1)[1])
                return
            if not self.running.alive():
                break
            time.sleep(0.02)
        self.running.end(signal.SIGKILL)
        raise AssertionError("the mock server did not start:\n" + said)

    def __call__(self, path, method=None, **ask):
        a = call(self.port, method or ("POST" if ask else "GET"), "/mock/" + path, ask or None)
        if a.status != 200:
            raise AssertionError("/mock/{}: {}".format(path, a.json.get("error", a)))
        return a.json

    def key(self, service):
        """{"address": …, "key": …} and whatever else that service needs."""
        return self("")["services"][service]

    def asked(self, service=None, path="", since=0):
        """What the server asked, oldest first."""
        q = {"path": path, "since": since}
        if service:
            q["service"] = service
        return self("requests?" + urllib.parse.urlencode(q))

    def stop(self):
        self.running.end()


class Server:
    """The real arrtery. It keeps its folder and its port when it is started again."""
    def __init__(self, folder, mock=None, **env):
        self.home, self.log, self.mock = os.path.join(folder, "home"), os.path.join(folder, "server.log"), mock
        self.port, self.running = free_port(), None
        self.env = dict(os.environ, ARRTERY_HOME=self.home, ARRTERY_PORT=str(self.port), **env)
        self.env.pop("ARRTERY_ALLOW_REAL", None)
        self.faults = os.path.join(folder, "faults")
        self.env["ARRTERY_FAULTS"] = self.faults
        if mock:
            self.env.update(ARRTERY_MOCK=mock.address, ARRTERY_CLOCK_FILE=mock.clock_file)
        self.address = "http://127.0.0.1:{}".format(self.port)

    def on_a_sick_host(self):
        """From the next start on: see sick_host.c."""
        self.between("sick_host")

    def stays_home(self):
        """From the next start on nothing leaves this machine, whatever it is told: see stay_home.c. For the build that
        people run, which does not know the mock server. Whom it wanted to reach is what `wanted` says."""
        self.env["STAY_HOME_LOG"] = os.path.join(os.path.dirname(self.home), "stay_home.log")
        self.between("stay_home")

    def wanted(self):
        try:
            with open(self.env["STAY_HOME_LOG"]) as f:
                return f.read().split()
        except FileNotFoundError:
            return []

    def on_a_share(self, folder):
        """From the next start on this folder is on another machine: see share.c."""
        self.env.update(SHARE=folder, SHARE_LINE=os.path.join(os.path.dirname(self.home), "share.line"))
        self.hung_up = 0
        self.between("share")

    def hang_up(self, seconds=1):
        """The other machine ends the connection, and is there again after so long."""
        for wait in (seconds, 0):
            self.hung_up += 1
            with open(self.env["SHARE_LINE"] + ".new", "w") as f:
                f.write(str(self.hung_up))
            os.replace(self.env["SHARE_LINE"] + ".new", self.env["SHARE_LINE"])
            time.sleep(wait)

    def somebody_has(self, *names):
        """Somebody else has these files on the share open, each by a part of its path, and nobody can delete them. What was
        said before is over."""
        with open(self.env["SHARE_LINE"] + ".held.new", "w") as f:
            f.write("\n".join(names))
        os.replace(self.env["SHARE_LINE"] + ".held.new", self.env["SHARE_LINE"] + ".held")

    def refused(self, why=""):
        """The files on the share that it tried to delete in vain: those it had open itself ("ours"), those it had closed only
        a moment ago ("just"), and those that somebody else has open ("theirs")."""
        try:
            with open(self.env["SHARE_LINE"] + ".busy", errors="replace") as f:
                return [line.split(" ", 1)[1] for line in f.read().splitlines() if line.startswith(why)]
        except FileNotFoundError:
            return []

    def is_watched(self):
        """From the next start on everything it changes on a disk outside its own folder, or tries to, is remembered: see see_all.c."""
        self.env.update(SEE_HOME=self.home, SEE_LOG=os.path.join(os.path.dirname(self.home), "see_all.log"))
        self.between("see_all")

    def changed(self):
        """What that was, such as "open /…/film.mkv". The injected faults of a test are not arrtery's doing."""
        try:
            with open(self.env["SEE_LOG"], errors="replace") as f:
                return [line for line in f.read().splitlines() if "/faults" not in line]
        except FileNotFoundError:
            return []

    def between(self, name):
        """Puts tests/e2e/<name>.c between the server and its libc. The server is built with clang, so there is one."""
        lib = os.path.join(os.path.dirname(self.home), name + ".so")
        mac = sys.platform == "darwin"
        subprocess.run(["clang", "-shared", "-fPIC", "-D_GNU_SOURCE", "-o", lib, str(pathlib.Path(__file__).with_name(name + ".c"))] + ([] if mac else ["-ldl"]), check=True)
        which = "DYLD_INSERT_LIBRARIES" if mac else "LD_PRELOAD"
        self.env[which] = ":".join([lib] + [x for x in self.env.get(which, "").split(":") if x and x != lib])

    def start(self, wait=20):
        self.running = Process("arrtery", [BIN], self.env, self.log)
        if self.mock:
            try:
                self.mock("guard", pid=self.running.pid, folder=os.path.dirname(self.home))
            except AssertionError as why:
                try:
                    self.running.process.wait(1)        # it ends at once, or is about to, which is said better below
                except subprocess.TimeoutExpired:
                    raise why from None
        end = time.monotonic() + wait
        while time.monotonic() < end:
            if not self.running.alive():
                self.running.close()
                raise AssertionError("arrtery ended while starting ({}):\n{}".format(self.running.process.returncode, self.tail()))
            try:
                if call(self.port, "GET", "/api/state", wait=5).status == 200:
                    return self
            except OSError:
                pass
            time.sleep(0.03)
        self.kill()
        raise AssertionError("arrtery did not answer /api/state within {} seconds:\n{}".format(wait, self.tail()))

    def stop(self):
        """Ask nicely. It has to end by itself, and well."""
        code = self.running.end(signal.SIGTERM)
        if code not in (0, -signal.SIGTERM):
            raise AssertionError("arrtery ended with {}:\n{}".format(code, self.tail()))

    def kill(self):
        """As a power cut would."""
        if self.running:
            self.running.end(signal.SIGKILL)

    def restart(self, gently=False):
        if self.alive():
            self.stop() if gently else self.kill()
        else:
            self.running.close()
        return self.start()

    def alive(self):
        return bool(self.running) and self.running.alive()

    def die_when(self, service, contains="", when="before", skip=0):
        """Kill it at the very moment it asks `service` for something with `contains` in it: before the service has
        heard, after it has acted but before the answer, or once the answer is sent. Then `wait_dead`."""
        self.mock("snare", pid=self.running.pid, service=service, contains=contains, when=when, skip=skip)

    def inject(self, *lines):
        """Strings inside arrtery: "die after download.held 2", "apart", "drag 30". What was pulled before is let go."""
        with open(self.faults + ".new", "w") as f:
            f.write("\n".join(lines))
        os.replace(self.faults + ".new", self.faults)

    def passed(self):
        """Every place with a name that it came by, in order, since the beginning."""
        try:
            with open(self.faults + ".passed") as f:
                return f.read().splitlines()
        except FileNotFoundError:
            return []

    def wait_dead(self, wait=30):
        try:
            self.running.process.wait(wait)
        except subprocess.TimeoutExpired:
            raise AssertionError("arrtery was meant to die within {} seconds. Snares: {}".format(wait, self.mock("snare")))
        self.running.close()

    def tail(self, lines=40):
        with open(self.log, errors="replace") as f:
            return "".join(f.readlines()[-lines:])


class Client:
    """Somebody with a browser: remembers the cookie, and sends X-Arrtery with every change."""
    def __init__(self, server):
        self.server, self.cookies, self.key = server, {}, None

    def cookie(self):
        return "; ".join("{}={}".format(*c) for c in self.cookies.items())

    def ask(self, method, path, data=None, headers=None, wait=30 * SLOW):
        """Whatever the answer is."""
        h = dict(headers or {})
        if method not in ("GET", "HEAD"):
            h.setdefault("X-Arrtery", "1")
        if self.cookies:
            h.setdefault("Cookie", self.cookie())
        if self.key:
            h.setdefault("Authorization", "Bearer " + self.key)
        a = call(self.server.port, method, path, data, {k: v for k, v in h.items() if v is not None}, wait)
        for c in a.headers.get_all("Set-Cookie") or []:
            k, _, v = c.split(";")[0].partition("=")
            if v:
                self.cookies[k] = v
            else:
                self.cookies.pop(k, None)
        return a

    def __call__(self, method, path, data=None, status=None, **more):
        """The answer's JSON. Anything but the status you name (or any 2xx) fails the test, in the server's own words."""
        a = self.ask(method, path, data, **more)
        if a.status != status if status else not 200 <= a.status < 300:
            raise AssertionError("{} {} answered {}, not {}".format(method, path, a, status or "2xx"))
        return a.json if a.body else None

    def events(self, wait=30):
        """(name, data) of each server-sent event as it comes."""
        c = http.client.HTTPConnection("127.0.0.1", self.server.port, timeout=wait)
        try:
            c.request("GET", "/api/events", headers={"Cookie": self.cookie(), "Accept": "text/event-stream"})
            r = c.getresponse()
            if r.status != 200:
                raise AssertionError("/api/events answered {}".format(r.status))
            name, data = "message", []
            for line in r:
                line = line.decode().rstrip("\r\n")
                if line.startswith("event:"):
                    name = line[6:].strip()
                elif line.startswith("data:"):
                    data.append(line[5:].strip())
                elif not line and data:
                    yield name, json.loads("\n".join(data))
                    name, data = "message", []
        finally:
            c.close()


class E2E(unittest.TestCase):
    mock_flags = ()        # e.g. ("--lively",) or ("--at", "2026-12-24T18:00:00Z")
    starts = True           # False: the test starts the server itself
    needs_server = True

    def setUp(self):
        global calls
        calls = 0
        if self.needs_server and not os.path.exists(BIN):
            self.skipTest("the server is not built")
        self.folder = os.path.realpath(tempfile.mkdtemp(prefix="arrtery-e2e-"))
        Process.folders.add(self.folder)
        # In reverse: keep the evidence, stop everything, then remove the folder.
        self.addCleanup(shutil.rmtree, self.folder, ignore_errors=True)
        self.mock = MockServer(self.folder, *self.mock_flags)
        self.addCleanup(self.mock.stop)
        self.films, self.tv = (os.path.join(self.mock.home, "media", k) for k in ("films", "tv"))
        for f in (self.films, self.tv):
            os.makedirs(f, exist_ok=True)
        self.server = Server(self.folder, self.mock)
        self.addCleanup(self.server.kill)
        self.addCleanup(self._keep)
        self.api = Client(self.server)
        if self.needs_server and self.starts:
            self.server.start()

    def _failed(self):
        out = getattr(self, "_outcome", None)
        result = getattr(out, "result", None)
        if hasattr(out, "errors"):      # before 3.11
            return any(e for _, e in out.errors)
        return bool(result) and any(t is self for t, _ in result.failures + result.errors)

    def _keep(self):
        global calls
        if not self._failed():
            return
        calls = 0           # one that asked too often wants its evidence kept as well
        there = KEPT / self.id().split(".", 1)[-1]
        shutil.rmtree(there, ignore_errors=True)
        there.mkdir(parents=True)
        try:
            (there / "requests.json").write_text(json.dumps(self.mock("requests"), indent=1, ensure_ascii=False))
        except (OSError, AssertionError):
            pass
        # The server may still be writing: what is in its database now is in both files.
        db = os.path.join(self.server.home, "arrtery.db")
        for f in (self.server.log, self.server.faults + ".passed", self.mock.log, db, db + "-wal"):
            if os.path.exists(f):
                shutil.copy(f, there)
        # Past unittest's own buffering, which differs between versions of Python.
        said = "\n{}: kept in {}\n".format(self.id(), there.relative_to(ROOT))
        if os.path.exists(self.server.log):
            said += "the server's last words:\n" + self.server.tail(15)
        print(said, file=sys.__stdout__, flush=True)

    # Helpers -----------------------------------------------------------------------------------------------------

    def play(self, *names):
        play(self.server.address, self.mock.address, *names)

    def owner(self, name="rowan", password="correct horse battery"):
        """Set up the owner, which also signs in. Afterwards the server thinks setup has just begun."""
        return self.api("POST", "/api/setup/owner", {"name": name, "password": password})

    def eventually(self, look, wait=20, every=0.1, what=""):
        """Wait until `look()` gives something true, and return it. An error on the way counts as not yet."""
        end, last = time.monotonic() + wait * SLOW, None
        while True:
            try:
                last = look()
                if last:
                    return last
            except (AssertionError, OSError, http.client.HTTPException, LookupError, TypeError, StopIteration) as e:
                last = e
            if time.monotonic() > end:
                self.fail("not within {} seconds{}. Last seen: {!r}".format(wait, ": " + what if what else "", last))
            time.sleep(every)

    def settles(self, look, still=2, wait=40, every=0.2, what=""):
        """Wait until `look()` has answered the same for so many seconds, for what comes to its end by itself: a slow machine
        takes longer for that than any number somebody could write down."""
        end, last, since = time.monotonic() + wait * SLOW, look(), time.monotonic()
        while time.monotonic() - since < still:
            time.sleep(every)
            now = look()
            if now != last:
                last, since = now, time.monotonic()
            if time.monotonic() > end:
                self.fail("it goes on after {} seconds{}. Last seen: {!r}".format(wait, ": " + what if what else "", last))
        return last

    def never(self, look, wait=2, every=0.1, what=""):
        """`look()` must stay false all that time."""
        end = time.monotonic() + wait
        while time.monotonic() < end:
            seen = look()
            if seen:
                self.fail("that should not have happened{}: {!r}".format(": " + what if what else "", seen))
            time.sleep(every)

    def no_strangers(self):
        """The server asked only for things the mock server has. Something else means a wrong address, or a gap in the mock server."""
        odd = self.mock("requests?unknown=1")
        self.assertEqual([], ["{} {}{}".format(o["method"], o["host"] or o["service"], o["path"]) for o in odd])
