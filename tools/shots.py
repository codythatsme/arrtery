#!/usr/bin/env python3
"""Pictures and element trees of the app, on a phone and a desk, light and dark, into out/ui/.

    tools/shots.py [--url http://localhost:4747] [--out out/ui] [page …]

A page is a path such as "/#/titles", or "name=/path". Without any: those in ui/pages.json, {"name": "/path"}, or "/".
Without --url it starts a lively world and a server of its own, and signs in as the owner first.
It fails when a page logs an error, throws, or shows nothing.
"""
import argparse
import json
import os
import pathlib
import re
import shutil
import sys
import tempfile
import time

ROOT = pathlib.Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT / "tools"), str(ROOT / "tests" / "e2e")]
from browser import Browser     # noqa: E402

SIZES = {"phone": dict(width=390, height=844, scale=2, phone=True), "desk": dict(width=1280, height=800)}
# Rune draws on a canvas and keeps a tree beside it for screen readers. A plain page is ready when it says so.
READY = "document.readyState === 'complete' && (!document.querySelector('canvas') || !!document.querySelector('[data-rune-a11y] *'))"


def shoot(base, pages, out, cookies=None):
    wrong = []
    out.mkdir(parents=True, exist_ok=True)
    with Browser() as b:
        for size, how in SIZES.items():
            for dark in (False, True):
                blank = b.page(dark=dark, **how)
                nothing = len(blank.shot())
                blank.close()
                for name, path in pages.items():
                    p = b.page(dark=dark, **how)
                    for k, v in (cookies or {}).items():
                        p.send("Network.setCookie", name=k, value=v, url=base)
                    label = "{}-{}-{}".format(name, size, "dark" if dark else "light")
                    try:
                        p.go(base + path)
                        p.until(READY)
                        time.sleep(0.4)         # fonts and the first fade
                        shot, tree = p.shot(str(out / (label + ".png"))), p.tree()
                        (out / (label + ".txt")).write_text(tree)
                        if len(shot) <= nothing * 1.05 or not re.search(r"'[^']+'", tree.split("\n", 1)[1]):
                            wrong.append("{}: there is nothing on the page".format(label))
                    except (RuntimeError, TimeoutError) as e:
                        wrong.append("{}: {}".format(label, e))
                    wrong += ["{}: {}: {}".format(label, kind, text[:300]) for kind, text in p.console() if kind in ("error", "exception")]
                    p.close()
                    print(label, flush=True)
    return wrong


def main():
    ask = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ask.add_argument("--url")
    ask.add_argument("--out", type=pathlib.Path, default=ROOT / "out" / "ui")
    ask.add_argument("pages", nargs="*")
    want = ask.parse_args()
    listed = ROOT / "ui" / "pages.json"
    pages = {}
    for p in want.pages:
        name, eq, path = p.partition("=")
        pages[name if eq else re.sub(r"\W+", "-", p).strip("-") or "home"] = path if eq else p
    pages = pages or (json.loads(listed.read_text()) if listed.exists() else {"home": "/"})
    if want.url:
        wrong = shoot(want.url.rstrip("/"), pages, want.out)
    else:
        import harness
        if not os.path.exists(harness.BIN):
            print("skip pictures: the server is not built, and nobody gave a --url")
            return 0
        folder = os.path.realpath(tempfile.mkdtemp(prefix="arrtery-e2e-"))
        try:
            world = harness.World(folder, "--lively")
            server = harness.Server(folder, world).start()
            me = harness.Client(server)
            me("POST", "/api/setup/owner", {"name": "rowan", "password": "correct horse battery"})
            wrong = shoot(server.address, pages, want.out, me.cookies)
        finally:
            harness.Process.sweep()
            shutil.rmtree(folder, ignore_errors=True)
    for w in wrong:
        print(w)
    print("= {} pictures in {}".format(len(pages) * 4, os.path.relpath(want.out, ROOT)))
    return 1 if wrong else 0


if __name__ == "__main__":
    sys.exit(main())
