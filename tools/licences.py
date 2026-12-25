#!/usr/bin/env python3
"""The licences and notices of everything that is inside an arrtery, as one text.

    tools/licences.py            print it
    tools/licences.py --list     only the names, versions and terms

The crates come from Cargo's own word on what the browser app is made of, so nobody has to keep a list. It fails when one
of them has no text, or terms that nobody here has looked at yet. ui/build.py puts the text beside the app, where the page
about arrtery leads to it, and tools/pack.py puts it into what people download.
"""
import json
import os
import pathlib
import re
import subprocess
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pins     # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
UNPACK = ROOT / "server" / "shared" / "unpack"
WASM = "wasm32-unknown-unknown"
# What may be passed on in a program under MIT, with its text beside it.
FINE = {"MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "Zlib", "Unlicense", "Unicode-3.0", "OFL-1.1", "ISC", "0BSD", "CC0-1.0"}
TEXTS = re.compile(r"(?i)^(licen[cs]e|copying|notice|unlicense|copyright|third.party)")


class Unclear(Exception):
    """Somebody has to look at this before it is passed on."""


def terms(expression):
    """The licences in an expression such as "(MIT OR Apache-2.0) AND Unicode-3.0"."""
    return set(re.findall(r"[A-Za-z0-9.+-]+", expression or "")) - {"AND", "OR", "WITH"}


def texts_of(folder, top):
    """The texts in a crate's folder, and those of the repository it is a part of."""
    return [p for f in dict.fromkeys((folder, top)) for p in sorted(f.iterdir()) if p.is_file() and TEXTS.match(p.name)]


def used(meta, root="arrtery-app"):
    """Every package that ends up in `root`, but not those that only build it."""
    packages = {p["id"]: p for p in meta["packages"]}
    nodes = {n["id"]: n for n in meta["resolve"]["nodes"]}
    start = next(i for i, p in packages.items() if p["name"] == root)
    todo, seen = [start], set()
    while todo:
        at = todo.pop()
        if at in seen:
            continue
        seen.add(at)
        for d in nodes[at]["deps"]:
            # A macro runs while the app is built and leaves nothing of itself in it.
            macro = any("proc-macro" in t["kind"] for t in packages[d["pkg"]]["targets"])
            if not macro and any(k["kind"] is None for k in d["dep_kinds"]):
                todo.append(d["pkg"])
    return sorted((packages[i] for i in seen - {start}), key=lambda p: (p["name"], p["version"]))


def metadata():
    env = dict(os.environ, PATH="{}{}{}".format(pathlib.Path.home() / ".cargo" / "bin", os.pathsep, os.environ["PATH"]))
    return json.loads(subprocess.run(["cargo", "metadata", "--locked", "--format-version", "1", "--filter-platform", WASM], cwd=ROOT / "ui", env=env, capture_output=True, check=True).stdout)


def crates(meta):
    """[(name and version, terms, [text])]"""
    out = []
    for p in used(meta):
        what = "{} {}".format(p["name"], p["version"])
        said = terms(p["license"])
        if not said or said - FINE:
            raise Unclear("{} is under {!r}. Look at it, and add it to FINE in tools/licences.py if arrtery may pass it on".format(what, p["license"]))
        folder = pathlib.Path(p["manifest_path"]).parent
        # Crates from a repository have their text at its top: Cargo keeps those in git/checkouts/<name>/<revision>.
        top = folder
        if (p["source"] or "").startswith("git+"):
            bits = folder.parts
            top = pathlib.Path(*bits[:bits.index("checkouts") + 3]) if "checkouts" in bits else folder
        found = texts_of(folder, top)
        if not found:
            raise Unclear("{} brings no text of its licence, {}".format(what, p["license"]))
        out.append((what, p["license"], [f.read_text(encoding="utf-8", errors="replace").strip() for f in found]))
    return out


def gathered(rows):
    """The same text once, with everybody it belongs to in front of it."""
    by = {}
    for what, said, texts in rows:
        for t in dict.fromkeys(texts):
            by.setdefault(t, []).append("{} ({})".format(what, said))
    return by.items()


def blood():
    """What is in the server besides our own: the language's runtime and library."""
    there = pathlib.Path.home() / ".blood" / "toolchains" / ("v" + pins.BLOOD)
    files = [there / n for n in ("LICENSE", "THIRD-PARTY-NOTICES.md", "UNICODE-LICENSE.txt")]
    missing = [f.name for f in files if not f.is_file()]
    if missing:
        raise Unclear("Blood {} brings no {}".format(pins.BLOOD, ", ".join(missing)))
    return "\n\n".join(f.read_text(encoding="utf-8").strip() for f in files)


def text():
    line = "=" * 100
    sqlite = re.search(r"\| Version \| ([\d.]+)", (ROOT / "server" / "native" / "vendor" / "README.md").read_text()).group(1)
    parts = [("arrtery", (ROOT / "LICENSE").read_text().strip()),
             ("SQLite " + sqlite, "The author disclaims copyright to this source code. SQLite is in the public domain: https://www.sqlite.org/copyright.html"),
             ("curl", "arrtery uses the libcurl of the system it runs on and brings none of its own. That is Copyright (c) Daniel Stenberg and many contributors, under\n"
                      "the curl licence: https://curl.se/docs/copyright.html"),
             ("Blood {}, the language of the server".format(pins.BLOOD), blood()),
             ("libarchive, after whose readers of RAR ours are written", (UNPACK / "LICENSE.libarchive").read_text().strip()),
             ("rarfile, after which one of RAR's keys is made", (UNPACK / "LICENSE.rarfile").read_text().strip()),
             ("Bricolage Grotesque, the letters of the app", (ROOT / "ui" / "app" / "fonts" / "OFL.txt").read_text().strip())]
    parts += [("In the app: " + "\n            ".join(names), body) for body, names in gathered(crates(metadata()))]
    head = "arrtery is free software under the MIT licence. These are the terms of everything that is in it."
    return head + "\n\n" + "\n\n".join("{}\n{}\n{}\n\n{}".format(line, name, line, body) for name, body in parts) + "\n"


def main():
    try:
        if "--list" in sys.argv:
            for what, said, _ in crates(metadata()):
                print("{:40}{}".format(what, said))
        else:
            sys.stdout.write(text())
    except Unclear as e:
        sys.exit(str(e))


if __name__ == "__main__":
    main()
