#!/usr/bin/env python3
"""The licences and notices of everything that is inside an arrtery, as one text.

    tools/licences.py            print it
    tools/licences.py --list     only the names, versions and terms

Vite lists the packages that reached the browser. Include their notices with the server and font licences.
"""
import json
import os
import pathlib
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import pins     # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
UNPACK = ROOT / "server" / "shared" / "unpack"
# What may be passed on in a program under MIT, with its text beside it.
FINE = {"MIT", "Apache-2.0", "BSD-2-Clause", "BSD-3-Clause", "Zlib", "Unlicense", "Unicode-3.0", "OFL-1.1", "ISC", "0BSD", "CC0-1.0"}
TEXTS = re.compile(r"(?i)^(licen[cs]e|copying|notice|unlicense|copyright|third.party)")


class Unclear(Exception):
    """Somebody has to look at this before it is passed on."""


def terms(expression):
    """The licences in an expression such as "(MIT OR Apache-2.0) AND Unicode-3.0"."""
    return set(re.findall(r"[A-Za-z0-9.+-]+", expression or "")) - {"AND", "OR", "WITH"}


def packages():
    source = ROOT / "ui" / "dist" / "client" / ".vite" / "licenses.json"
    if not source.is_file():
        raise Unclear("Build the app with ui/build.py before collecting its licences.")
    return bundled(json.loads(source.read_text()))


def bundled(entries):
    if not entries:
        raise Unclear("No browser packages in the bundle report")
    for entry in entries:
        what = "{} {}".format(entry["name"], entry["version"])
        license = entry.get("identifier")
        if not terms(license) or terms(license) - FINE:
            raise Unclear("{} is under {!r}. Review its terms before packaging.".format(what, license))
        if not entry.get("text"):
            raise Unclear("{} brings no text of its licence".format(what))
        yield what, license, [entry["text"].strip()]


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
             ("Inter, the typeface of the app", (ROOT / "ui" / "node_modules" / "@fontsource-variable" / "inter" / "LICENSE").read_text().strip())]
    parts += [("In the app: " + "\n            ".join(names), body) for body, names in gathered(packages())]
    head = "arrtery is free software under the MIT licence. These are the terms of everything that is in it."
    return head + "\n\n" + "\n\n".join("{}\n{}\n{}\n\n{}".format(line, name, line, body) for name, body in parts) + "\n"


def main():
    try:
        if "--list" in sys.argv:
            for what, said, _ in packages():
                print("{:40}{}".format(what, said))
        else:
            sys.stdout.write(text())
    except Unclear as e:
        sys.exit(str(e))


if __name__ == "__main__":
    main()
