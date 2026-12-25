#!/usr/bin/env python3
"""The world and the server, side by side, until Ctrl-C. `./dev run` builds the server first and then comes here.

    --fresh   forget everything from last time (.dev/)

ARRTERY_PORT and ARRTERY_WORLD_PORT choose other ports, ARRTERY_DEV another folder than .dev/. What the server prints is shown, and kept in
out/logs/run-server.log. When it ends by itself it is started again, as launchd or systemd would.
"""
import json
import os
import pathlib
import shutil
import signal
import socket
import subprocess
import sys
import threading
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEV, LOGS = pathlib.Path(os.environ.get("ARRTERY_DEV", ROOT / ".dev")), ROOT / "out" / "logs"
BIN = pathlib.Path(os.environ.get("ARRTERY_BIN", ROOT / "out" / "arrtery"))
PORT, WORLD_PORT = int(os.environ.get("ARRTERY_PORT", 4747)), int(os.environ.get("ARRTERY_WORLD_PORT", 4748))
stopping = threading.Event()


def say(text):
    print(text, flush=True)


def taken(port):
    with socket.socket() as s:
        s.settimeout(1)
        return s.connect_ex(("127.0.0.1", port)) == 0


def start(name, argv, env, show):
    """Its output goes to a log, and to the screen when `show`."""
    p = subprocess.Popen(argv, env=env, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, start_new_session=True)

    def copy():
        with open(LOGS / "run-{}.log".format(name), "ab") as log:
            for line in p.stdout:
                log.write(line)
                log.flush()
                if show:
                    sys.stdout.buffer.write(line)
                    sys.stdout.flush()
    p.copying = threading.Thread(target=copy, daemon=True)
    p.copying.start()
    return p


def end(p):
    if p and p.poll() is None:
        os.killpg(p.pid, signal.SIGTERM)
        try:
            p.wait(10)
        except subprocess.TimeoutExpired:
            say("it does not stop. Killing it.")
            os.killpg(p.pid, signal.SIGKILL)
            p.wait()


def what_setup_asks(base):
    """For somebody who opens it for the first time: what to type, and that none of it is real."""
    with urllib.request.urlopen(base + "/world/", timeout=10) as r:
        s = json.load(r)["services"]
    say("""
Open that and set it up, as you would at home. Nothing in it is real. When it asks for
  the folders    choosing begins in {media}: tv, and films. They hold an old and untidy collection.
  Plex           sign in, and say yes on the page that opens
  a Newznab site {newznab[address]}   key {newznab[key]}
  a news server  {news[address]}   name {news[name]}   password {news[password]}
                 and under More choices: port {news[port]}, without encryption
  or SABnzbd     {sabnzbd[address]}   key {sabnzbd[key]}
  or torrents    a Torznab site {torznab[address]}   key {torznab[key]}
                 qBittorrent {qbittorrent[address]}   name {qbittorrent[name]}   password {qbittorrent[password]}
  OpenSubtitles  {opensubtitles[name]}   password {opensubtitles[password]}
More of this world: ./dev world, and docs/world.md. ./dev run --fresh begins again.
""".format(media=DEV / "world" / "media", **s))


def main():
    for port, name in ((PORT, "ARRTERY_PORT"), (WORLD_PORT, "ARRTERY_WORLD_PORT")):
        if taken(port):
            sys.exit("port {} is taken, perhaps by another ./dev run. Stop that, or set {}.".format(port, name))
    if "--fresh" in sys.argv:
        shutil.rmtree(DEV, ignore_errors=True)
    LOGS.mkdir(parents=True, exist_ok=True)
    (DEV / "home").mkdir(parents=True, exist_ok=True)
    for s in (signal.SIGINT, signal.SIGTERM):
        signal.signal(s, lambda *_: stopping.set())
    world = start("world", [sys.executable, str(ROOT / "tools" / "world"), "--port", str(WORLD_PORT), "--home", str(DEV / "world"), "--lively", "--with", str(os.getpid())], os.environ, False)
    server = None
    try:
        while not taken(WORLD_PORT):
            if world.poll() is not None:
                return "the world did not start. See out/logs/run-world.log"
            if stopping.wait(0.05):
                return 0
        base = "http://127.0.0.1:{}".format(WORLD_PORT)
        env = dict(os.environ, ARRTERY_HOME=str(DEV / "home"), ARRTERY_PORT=str(PORT), ARRTERY_WORLD=base, ARRTERY_CLOCK_FILE=str(DEV / "world" / "clock"), ARRTERY_MEDIA=str(DEV / "world" / "media"))
        env.pop("ARRTERY_ALLOW_REAL", None)
        say("the world   {}/world".format(base))
        if not BIN.exists():
            say("arrtery     is not built. Only the world is running.")
        else:
            say("arrtery     http://localhost:{}".format(PORT))
            what_setup_asks(base)
        say("Ctrl-C stops everything.")
        wait, began = 1, 0.0
        while not stopping.is_set():
            if world.poll() is not None:
                return "the world ended by itself. See out/logs/run-world.log"
            if BIN.exists() and (server is None or server.poll() is not None):
                if server is not None:
                    server.copying.join(2)
                    wait = 1 if time.monotonic() - began > 10 else min(wait * 2, 30)
                    say("arrtery ended ({}). Starting it again in {} s.".format(server.returncode, wait))
                    if stopping.wait(wait):
                        break
                began, server = time.monotonic(), start("server", [str(BIN)], env, True)
            stopping.wait(0.2)
    finally:
        for p in (server, world):
            end(p)
            if p:
                p.copying.join(5)   # Python aborts when it ends while a thread is still writing to the screen
        say("stopped")


if __name__ == "__main__":
    sys.exit(main())
