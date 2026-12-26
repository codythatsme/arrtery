"""Run the mock server, or talk to one that is running.

    python3 tools/mock [--port 4748] [--home DIR] [--at 2026-12-24T18:00:00Z] [--stopped] [--lively]
    python3 tools/mock ask clock advance=6h
    python3 tools/mock ask posts title=copperwing trouble=dead
    python3 tools/mock ask watching/plex-1 -X DELETE
"""
import argparse
import glob
import json
import os
import shutil
import signal
import sys
import tempfile
import threading
import urllib.error
import urllib.parse
import urllib.request

if __package__ in (None, ""):
    # Started as a folder. Its own files must not stand in for the standard library's.
    here = os.path.dirname(os.path.abspath(__file__))
    sys.path[:] = [p for p in sys.path if os.path.abspath(p or ".") != here]
    sys.path.insert(0, os.path.dirname(here))

from mock import control, serve            # noqa: E402
from mock.clock import left_at, moment     # noqa: E402
from mock.services import MockServer               # noqa: E402


def ask(argv):
    """`ask PATH [key=value …] [-X METHOD]`. With values it is a POST; key:=value takes JSON."""
    method = None
    if "-X" in argv:
        i = argv.index("-X")
        method = argv[i + 1]
        del argv[i:i + 2]
    path, values = (argv[0] if argv else ""), {}
    for a in argv[1:]:
        k, _, v = a.partition("=")
        values[k.rstrip(":")] = json.loads(v) if k.endswith(":") else v
    # Where ./dev run has put it. ARRTERY_MOCK is for a mock server that somebody started another way.
    base = os.environ.get("ARRTERY_MOCK") or "http://127.0.0.1:{}".format(os.environ.get("ARRTERY_MOCK_PORT") or 4748)
    method = method or ("POST" if values else "GET")
    data = json.dumps(values).encode() if method != "GET" else None
    if values and method == "GET":
        path += "?" + urllib.parse.urlencode(values)
    try:
        with urllib.request.urlopen(urllib.request.Request(base + "/mock/" + path.lstrip("/"), data, method=method), timeout=20) as r:
            print(r.read().decode(), end="")
    except urllib.error.HTTPError as e:
        sys.exit(e.read().decode())
    except urllib.error.URLError as e:
        sys.exit("no mock server at {}: {}".format(base, e.reason))


def alive(pid):
    try:
        os.kill(pid, 0)
    except ProcessLookupError:
        return False
    except PermissionError:
        pass
    return True


def sweep():
    """Mock servers are mostly killed, and then their folders stay behind: a few hundred of them fill a disk. The next mock
    removes those whose number no process has any more."""
    for folder in glob.glob(os.path.join(tempfile.gettempdir(), "arrtery-mock-*-*")):
        number = os.path.basename(folder).split("-")[2]
        if number.isdigit() and not alive(int(number)):
            shutil.rmtree(folder, ignore_errors=True)


def main():
    if sys.argv[1:2] == ["ask"]:
        return ask(sys.argv[2:])
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--port", type=int, default=4748, help="0 takes a free one")
    p.add_argument("--home", help="where its files go. Without it: a temporary folder, removed at the end")
    p.add_argument("--at", help="the moment the mock server begins (default: now)")
    p.add_argument("--clock-file", help="where to write the clock for the server to read (default: <home>/clock)")
    p.add_argument("--with", dest="friend", type=int, help="end when the process with this number does")
    p.add_argument("--stopped", action="store_true", help="the clock stands still until it is told to move")
    p.add_argument("--lively", action="store_true", help="begin with a collection, people watching, watchlists, and a few bad posts")
    a = p.parse_args()
    sweep()
    scratch = None if a.home else tempfile.TemporaryDirectory(prefix="arrtery-mock-{}-".format(os.getpid()))
    home = os.path.realpath(a.home or scratch.name)
    os.makedirs(home, exist_ok=True)
    clock, born = a.clock_file or os.path.join(home, "clock"), os.path.join(home, "born")
    at, birth = moment(a.at) if a.at else None, None
    # The same folder again is the same mock server, a little later: every episode keeps its day.
    if at is None and os.path.exists(born):
        with open(born) as f:
            birth = float(f.read())
        at = left_at(clock)
    mock = MockServer(home, at, clock, a.stopped, birth)
    with open(born, "w") as f:
        f.write("{:.3f}\n".format(mock.birth))
    if a.lively:
        control.liven(mock, os.path.join(home, "media", "films"), os.path.join(home, "media", "tv"))
    server = serve.start(mock, a.port)
    done = threading.Event()
    for s in (signal.SIGINT, signal.SIGTERM):
        signal.signal(s, lambda *_: done.set())
    print("mock {}/mock".format(mock.base), flush=True)      # whoever started us waits for this line
    while not done.wait(0.5):
        if a.friend and not alive(a.friend):
            mock.stop()
            mock.tidy()
            break
    mock.stop()
    server.shutdown()
    server.server_close()
    if scratch:
        scratch.cleanup()
    sys.stdout.flush()
    os._exit(0)     # threads that still answer somebody are not waited for, and Python must not trip over them


main()
